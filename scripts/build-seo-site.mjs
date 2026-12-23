import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { INDUSTRY_PAGES } from './industry-pages.mjs';
import { renderIndustryMotion } from './industry-motion.mjs';
import { renderVisualMotion, VISUAL_MOTION_CSS } from './visual-motion.mjs';

const ROOT = path.resolve('d:/Antigravity projects/Premium-Quasar');
const BASE_URL = 'https://solutionsquasar.ca';
const TODAY = new Date().toISOString().slice(0, 10);
const IMG = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/image-manifest.json'), 'utf8'));

// Minify styles.css once at build time so every page inlines it with ZERO render-blocking CSS requests (~6.5 KiB gzipped)
// Keep spaces around + and - so CSS calc(...) expressions stay 100% valid
const INLINE_CSS = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ')
  .replace(/\s*([{}:;,>~])\s*/g, '$1')
  .replace(/;}/g, '}')
  .trim();

// Load existing CONFIG & ICONS from script.js so we stay 100% faithful to real company data
function loadScriptData() {
  const src = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
  const start = src.indexOf('const ICONS = {');
  const end = src.indexOf('document.addEventListener(\'DOMContentLoaded\'');
  if (start === -1 || end === -1) throw new Error('Could not extract CONFIG from script.js');
  const snippet = src.slice(start, end) + '\n;({ ICONS, CONFIG });';
  const sandbox = {
    localStorage: { getItem: () => 'en', setItem: () => {} },
    document: { documentElement: { lang: 'en', dataset: {} }, querySelectorAll: () => [] },
    window: { location: { pathname: '/' } },
  };
  return vm.runInNewContext(snippet, sandbox);
}

// Load OFFER & PRICES from offer.js so pricing & service pages pre-render real offer cards
function loadOfferData() {
  const src = fs.readFileSync(path.join(ROOT, 'offer.js'), 'utf8');
  const mPrices = src.match(/var PRICES = (\{[\s\S]*?\});/);
  const mFixed = src.match(/var FIXED = (\{[\s\S]*?\});/);
  const mOffer = src.match(/var OFFER = (\{[\s\S]*?\});\s*var T =/);
  const mT = src.match(/var T = (\{[\s\S]*?\});\s*var lang =/);
  if (!mPrices || !mOffer || !mT) throw new Error('Could not extract OFFER from offer.js');
  return vm.runInNewContext(`var FIXED = ${mFixed[1]}; var PRICES = ${mPrices[1]}; var OFFER = ${mOffer[1]}; var T = ${mT[1]}; ({ PRICES, OFFER, T });`, {});
}

const { ICONS, CONFIG } = loadScriptData();
const { PRICES, OFFER, T: OFFER_T } = loadOfferData();

const esc = (s = '') => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const tr = (obj, lang) => (typeof obj === 'string' ? obj : (obj?.[lang] || obj?.en || ''));

// Route map: every public page has an EN canonical path and an independent FR canonical path
const ROUTES = {
  home:      { en: '/',               fr: '/fr/',                    enFile: 'index.html',       frFile: 'fr/index.html',           priority: '1.0', changefreq: 'weekly' },
  websites:  { en: '/websites.html',  fr: '/fr/sites-web.html',      enFile: 'websites.html',    frFile: 'fr/sites-web.html',       priority: '0.9', changefreq: 'monthly' },
  apps:      { en: '/apps.html',      fr: '/fr/applications.html',   enFile: 'apps.html',        frFile: 'fr/applications.html',    priority: '0.9', changefreq: 'monthly' },
  ai:        { en: '/ai.html',        fr: '/fr/ia.html',             enFile: 'ai.html',          frFile: 'fr/ia.html',              priority: '0.9', changefreq: 'monthly' },
  saveTime:     { en: '/save-time.html',        fr: '/fr/gagner-du-temps.html',    enFile: 'save-time.html',        frFile: 'fr/gagner-du-temps.html',    priority: '0.9', changefreq: 'monthly' },
  quebecAgency: { en: '/web-agency-quebec.html', fr: '/fr/agence-web-quebec.html', enFile: 'web-agency-quebec.html', frFile: 'fr/agence-web-quebec.html', priority: '0.9', changefreq: 'monthly' },
  marketing: { en: '/marketing.html', fr: '/fr/marketing.html',      enFile: 'marketing.html',   frFile: 'fr/marketing.html',       priority: '0.9', changefreq: 'monthly' },
  seoGrowth: { en: '/seo-growth.html',fr: '/fr/refonte-seo.html',    enFile: 'seo-growth.html',  frFile: 'fr/refonte-seo.html',     priority: '0.9', changefreq: 'monthly' },
  mobile:    { en: '/mobile.html',    fr: '/fr/mobile.html',         enFile: 'mobile.html',      frFile: 'fr/mobile.html',          priority: '0.8', changefreq: 'monthly' },
  pricing:   { en: '/pricing',        fr: '/fr/tarifs.html',         enFile: 'pricing.html',     frFile: 'fr/tarifs.html',          priority: '0.9', changefreq: 'monthly' },
  about:     { en: '/about.html',     fr: '/fr/a-propos.html',       enFile: 'about.html',       frFile: 'fr/a-propos.html',        priority: '0.7', changefreq: 'monthly' },
  clients:   { en: '/clients.html',   fr: '/fr/realisations.html',   enFile: 'clients.html',     frFile: 'fr/realisations.html',    priority: '0.8', changefreq: 'monthly' },
  privacy:   { en: '/privacy.html',   fr: '/fr/confidentialite.html',enFile: 'privacy.html',     frFile: 'fr/confidentialite.html', priority: '0.2', changefreq: 'yearly' },
  terms:     { en: '/terms.html',     fr: '/fr/conditions.html',     enFile: 'terms.html',       frFile: 'fr/conditions.html',      priority: '0.2', changefreq: 'yearly' },
};

// Industry landing pages: /websites/<trade>.html and /fr/sites-web/<métier>.html (data in industry-pages.mjs)
for (const ind of INDUSTRY_PAGES) {
  ROUTES[`ind_${ind.key}`] = {
    en: `/websites/${ind.slug.en}.html`, fr: `/fr/sites-web/${ind.slug.fr}.html`,
    enFile: `websites/${ind.slug.en}.html`, frFile: `fr/sites-web/${ind.slug.fr}.html`,
    priority: '0.8', changefreq: 'monthly'
  };
}

function imgTag(pngName, { alt, className = '', loading = 'lazy', fetchpriority = '', sizes = '(max-width:768px) 100vw, 600px' } = {}) {
  const info = IMG[pngName];
  if (!info) {
    return `<img src="/${pngName}" alt="${esc(alt)}"${className ? ` class="${className}"` : ''} loading="${loading}" decoding="async">`;
  }
  const srcset = info.webpSmall ? ` srcset="${info.webpSmall} ${info.smallWidth}w, ${info.webp} ${info.width}w" sizes="${sizes}"` : '';
  const fp = fetchpriority ? ` fetchpriority="${fetchpriority}"` : '';
  const ld = loading ? ` loading="${loading}"` : '';
  return `<img src="${info.webp}"${srcset} alt="${esc(alt)}" width="${info.width}" height="${info.height}"${className ? ` class="${className}"` : ''}${ld}${fp} decoding="async">`;
}

function webpUrl(pngName) {
  return IMG[pngName]?.webp || `/${pngName}`;
}

function moneyFmt(n, l) {
  const v = Number(n).toLocaleString(l === 'fr' ? 'fr-CA' : 'en-CA', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return l === 'fr' ? `${v}\u00a0$ CAD` : `$${v} CAD`;
}

function renderOfferCards(keys, l, { compact = false, images = false } = {}) {
  const amount = (k) => { const p = PRICES[k]; return moneyFmt(p.monthly != null ? p.monthly : p.price, l); };
  const rest = (o, list, more) =>
    (list ? `<h4>${OFFER_T[l].included}</h4>${list}` : '') +
    (o.blocks || []).map(b => `<p class="of-soft"><strong>${b[0]}</strong> — ${b[1]}</p>`).join('') +
    more.map(m => `<p class="of-soft">${m}</p>`).join('') +
    (o.note ? `<p class="of-soft">${o.note}</p>` : '');
  const fold = (html) => (html ? `<details><summary>${OFFER_T[l].details}</summary>${html}</details>` : '');

  const cards = keys.map((k, n) => {
    const o = OFFER[k]?.[l];
    const p = PRICES[k];
    if (!o || !p) return '';
    const wide = !compact && (o.list || k === 'site_service_page');
    const price = p.monthly != null
      ? (p.setup ? `${moneyFmt(p.setup, l)}${OFFER_T[l].setup}<br>+ ` : '') + (o.from ? OFFER_T[l].from.toLowerCase() : '') + moneyFmt(p.monthly, l) + OFFER_T[l].month
      : (o.from ? OFFER_T[l].from : '') + moneyFmt(p.price, l) + (o.per || '');
    const list = o.list ? `<ul>${o.list.map(x => `<li>${x}</li>`).join('')}</ul>` : '';
    const more = (o.more || []).filter(m => PRICES[m[1]]).map(m => m[0].replace(`{${m[1]}}`, amount(m[1])));
    const hosting = o.more && PRICES[o.more[0][1]] && /^(host_site|erp_hosting)$/.test(o.more[0][1]);
    const coverHtml = images
      ? `<div class="of-cover${OFFER[k].noImg ? ' of-noimg' : ''}">${OFFER[k].noImg ? '<div class="of-img"></div>' : `<img class="of-img" src="/offer-img/${k}-800.webp" srcset="/offer-img/${k}-800.webp 800w, /offer-img/${k}.webp 1600w" sizes="(max-width:700px) 100vw, (max-width:1050px) 50vw, 480px" width="1600" height="628" alt="${esc(o.title)}"${n ? ' loading="lazy"' : ' fetchpriority="high"'} decoding="async">`}<div class="of-cover-text">${o.tag ? `<span class="of-tag">${o.tag}</span>` : ''}<h3>${o.title}</h3></div></div>`
      : `${o.tag ? `<span class="of-tag">${o.tag}</span>` : ''}<h3>${o.title}</h3>`;
    const extraHead = compact && (hosting || o.plans) ? more.splice(0, o.plans ? more.length : 1).map(m => `<p class="of-soft">${m}</p>`).join('') : '';
    return `<article class="of-card${wide ? ` of-wide${o.list ? '' : ' of-opt'}` : ''}" id="${k}">${coverHtml}<div class="of-price">${price}${o.unit ? `<small>${o.unit}</small>` : ''}</div>${o.intro ? `<p>${o.intro}</p>` : ''}${o.text ? `<p class="of-soft">${o.text}</p>` : ''}${extraHead}${compact ? fold(rest(o, list, more)) : rest(o, list, more)}</article>`;
  }).join('');

  const access = keys.includes('chat_internal')
    ? `<div class="of-access"><strong>${OFFER_T[l].access[0]}</strong><p>${OFFER_T[l].access[1]}</p></div>`
    : '';
  return `<div class="of-grid">${cards}</div>${access}`;
}

function organizationSchema(lang) {
  return {
    '@type': 'Organization',
    '@id': `${BASE_URL}/#organization`,
    name: 'Solutions Quasar Inc.',
    url: `${BASE_URL}/`,
    logo: {
      '@type': 'ImageObject',
      url: `${BASE_URL}/img/logo.webp`,
      width: IMG['logo.png']?.width || 240,
      height: IMG['logo.png']?.height || 236,
    },
    image: `${BASE_URL}/img/hero-desktop.webp`,
    telephone: '+1-506-233-7006',
    email: 'info@solutionsquasar.ca',
    description: lang === 'fr'
      ? 'Solutions Quasar Inc. conçoit des sites web professionnels bilingues, des applications web et ERP sur mesure, des réceptionnistes et agents vocaux IA et des stratégies SEO/Google Ads au Canada et aux États-Unis.'
      : 'Solutions Quasar Inc. engineers professional bilingual websites, custom web applications and ERP systems, AI receptionists and voice agents, and SEO & Google Ads strategies across Canada and the United States.',
    areaServed: [
      { '@type': 'Country', name: 'Canada' },
      { '@type': 'Country', name: 'United States' }
    ],
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: '+1-506-233-7006',
      email: 'info@solutionsquasar.ca',
      contactType: 'sales',
      areaServed: ['CA', 'US'],
      availableLanguage: ['English', 'French']
    }
  };
}

function breadcrumbSchema(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: it.name,
      item: it.url ? `${BASE_URL}${it.url}` : undefined,
    }))
  };
}

function renderBreadcrumbs() {
  return '';
}

const SERVICE_NAV_ITEMS = [
  { key: 'websites',  icon: 'monitor',    title: { en: 'Professional Website Design', fr: 'Conception de site web' }, desc: { en: 'Fast, modern websites built to bring clients.', fr: 'Sites web professionnels rapides conçus pour convertir.' } },
  { key: 'seoGrowth', icon: 'zap',        title: { en: 'Website Redesign & SEO', fr: 'Refonte de site web & SEO' }, desc: { en: 'Modernize an outdated site without losing momentum.', fr: 'Modernisez votre site web pour attirer plus de clients.' } },
  { key: 'apps',      icon: 'layout',     title: { en: 'Custom Software & ERP', fr: 'Logiciels sur mesure & ERP' }, desc: { en: 'Tailored web apps, client portals and internal tools.', fr: 'Applications web, portails clients et outils internes.' } },
  { key: 'ai',        icon: 'database',   title: { en: 'AI Automation & Assistants', fr: 'Automatisation IA & Assistants' }, desc: { en: '24/7 AI receptionists, voice agents and workflows.', fr: 'Réceptionnistes IA 24/7, agents vocaux et automatisations.' } },
  { key: 'marketing', icon: 'search',     title: { en: 'SEO & Google Ads', fr: 'SEO & Google Ads' }, desc: { en: 'Rank on Google and capture high-intent leads.', fr: 'Référencement naturel et campagnes Google Ads ciblées.' } },
  { key: 'mobile',    icon: 'smartphone', title: { en: 'Mobile App Development', fr: 'Applications mobiles' }, desc: { en: 'Custom iOS and Android apps for businesses.', fr: 'Applications iOS et Android sur mesure.' } },
];

function renderHeader(routeKey, lang) {
  const r = ROUTES[routeKey];
  const homeHref = ROUTES.home[lang];
  const pricingHref = ROUTES.pricing[lang];
  const aboutHref = ROUTES.about[lang];
  const clientsHref = ROUTES.clients[lang];
  const contactHref = routeKey === 'home' ? '#contact' : `${homeHref}#contact`;
  const servicesHref = routeKey === 'home' ? '#services' : `${homeHref}#services`;
  const logoInfo = IMG['logo.png'] || { width: 240, height: 236, webp: '/img/logo.webp' };

  const serviceDropdown = SERVICE_NAV_ITEMS.map(s => `
    <a href="${ROUTES[s.key][lang]}" class="dropdown-item">
      <span class="dropdown-icon" aria-hidden="true">${ICONS[s.icon]}</span>
      <div class="dropdown-text">
        <span class="dropdown-title">${esc(s.title[lang])}</span>
        <span class="dropdown-desc">${esc(s.desc[lang])}</span>
      </div>
    </a>`).join('');

  const aboutDropdown = `
    <a href="${aboutHref}" class="dropdown-item">
      <span class="dropdown-icon" aria-hidden="true">${ICONS.info}</span>
      <div class="dropdown-text">
        <span class="dropdown-title">${lang === 'fr' ? 'Qui nous sommes' : 'About Us'}</span>
        <span class="dropdown-desc">${lang === 'fr' ? 'L’équipe et notre façon de travailler.' : 'The team and how we work.'}</span>
      </div>
    </a>
    <a href="${clientsHref}" class="dropdown-item">
      <span class="dropdown-icon" aria-hidden="true">${ICONS.star}</span>
      <div class="dropdown-text">
        <span class="dropdown-title">${lang === 'fr' ? 'Nos Réalisations' : 'Our Work'}</span>
        <span class="dropdown-desc">${lang === 'fr' ? 'Des projets réalisés pour nos clients.' : 'Projects built for our clients.'}</span>
      </div>
    </a>`;

  const logoHtml = `<a href="${homeHref}" style="text-decoration:none; display:flex; align-items:center; color:inherit; gap:0.5rem;"><img src="${logoInfo.webp}" alt="Solutions Quasar Inc." width="${logoInfo.width}" height="${logoInfo.height}" class="nav-logo" decoding="async"><span class="brand-text">SOLUTIONS QUASAR</span></a>`;

  return `
    <header id="top-bar">
      <div class="nav-content">
        <div class="brand">${logoHtml}</div>
        <nav class="desktop-nav" aria-label="${lang === 'fr' ? 'Navigation principale' : 'Primary navigation'}">
          <a href="${homeHref}">${lang === 'fr' ? 'Accueil' : 'Home'}</a>
          <div class="dropdown-container">
            <a href="${servicesHref}">Services <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" style="margin-left:4px; opacity:0.7" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg></a>
            <div class="dropdown-menu">${serviceDropdown}</div>
          </div>
          <a href="${pricingHref}">${lang === 'fr' ? 'Tarifs' : 'Pricing'}</a>
          <div class="dropdown-container">
            <a href="${aboutHref}">${lang === 'fr' ? 'À Propos' : 'About'} <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" style="margin-left:4px; opacity:0.7" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg></a>
            <div class="dropdown-menu">${aboutDropdown}</div>
          </div>
          <a href="${contactHref}">Contact</a>
        </nav>
        <div class="contact-actions">
          <a href="tel:15062337006" class="contact-phone">+1 506 233 7006</a>
          <a href="${contactHref}" class="contact-email" aria-label="${lang === 'fr' ? 'Nous écrire' : 'Email Us'}" title="${lang === 'fr' ? 'Nous écrire' : 'Email Us'}" style="display:flex;align-items:center;">${ICONS.message}</a>
          <a href="/portal.html" class="contact-portal" aria-label="${lang === 'fr' ? 'Portail Client' : 'Client Portal'}" title="${lang === 'fr' ? 'Portail Client' : 'Client Portal'}">${ICONS.user}</a>
          <div class="lang-toggle" aria-label="${lang === 'fr' ? 'Choix de la langue' : 'Language switcher'}">
            <a href="${r.en}" hreflang="en" class="lang-opt ${lang === 'en' ? 'active' : ''}"${lang === 'en' ? ' aria-current="page"' : ''}>EN</a>
            <a href="${r.fr}" hreflang="fr" class="lang-opt ${lang === 'fr' ? 'active' : ''}"${lang === 'fr' ? ' aria-current="page"' : ''}>FR</a>
          </div>
        </div>
      </div>
    </header>
    <header class="mobile-top-bar">
      <div class="mobile-logo brand">${logoHtml}</div>
      <a href="tel:15062337006" class="mobile-call-btn" aria-label="${lang === 'fr' ? 'Appeler Solutions Quasar' : 'Call Solutions Quasar'}">${ICONS.phone}</a>
    </header>`;
}

function renderFooter(routeKey, lang) {
  const r = ROUTES[routeKey];
  const homeHref = ROUTES.home[lang];
  const logoInfo = IMG['logo.png'] || { width: 240, height: 236, webp: '/img/logo.webp' };

  const mobileLinks = `
    <a href="${homeHref}" class="menu-link">${ICONS.home} ${lang === 'fr' ? 'Accueil' : 'Home'}</a>
    <div style="width:100%">
      <button type="button" class="mobile-dropdown-trigger">
        <div style="display:flex;align-items:center;gap:1rem;"><div style="display:flex;align-items:center;justify-content:center;min-width:24px;">${ICONS.layers}</div>Services</div>
        <span class="trigger-icon"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg></span>
      </button>
      <div class="mobile-dropdown-content">
        ${SERVICE_NAV_ITEMS.map(s => `<a href="${ROUTES[s.key][lang]}" class="mobile-dropdown-item"><span class="mobile-dropdown-icon">${ICONS[s.icon]}</span>${esc(s.title[lang])}</a>`).join('')}
      </div>
    </div>
    <a href="${ROUTES.pricing[lang]}" class="menu-link">${ICONS.star} ${lang === 'fr' ? 'Tarifs' : 'Pricing'}</a>
    <a href="${ROUTES.about[lang]}" class="menu-link">${ICONS.info} ${lang === 'fr' ? 'À Propos' : 'About'}</a>
    <a href="${ROUTES.clients[lang]}" class="menu-link">${ICONS.award} ${lang === 'fr' ? 'Nos Réalisations' : 'Our Work'}</a>
    <a href="${routeKey === 'home' ? '#contact' : `${homeHref}#contact`}" class="menu-link">${ICONS.message} Contact</a>
    <a href="/portal.html" class="menu-link">${ICONS.user} ${lang === 'fr' ? 'Portail Client' : 'Client Portal'}</a>
    <div class="mobile-menu-contact mobile-contact-info">
      <p style="margin-bottom:0.5rem;color:var(--gold);">${esc(CONFIG.business.tagline[lang])}</p>
      <a href="tel:15062337006">${ICONS.phone} +1 506 233 7006</a>
      <a href="mailto:info@solutionsquasar.ca">${ICONS.message} info@solutionsquasar.ca</a>
    </div>`;

  return `
    <footer>
      <div class="container">
        <div class="footer-grid">
          <div class="footer-col footer-brand">
            <div class="brand" style="display:flex;align-items:center;gap:10px;">
              <img src="${logoInfo.webp}" alt="Solutions Quasar Inc." width="${logoInfo.width}" height="${logoInfo.height}" style="height:32px;width:auto;" loading="lazy" decoding="async">
              <span class="brand-text" style="font-size:1.1rem;">SOLUTIONS QUASAR</span>
            </div>
            <p>${esc(CONFIG.footer.desc[lang])}</p>
          </div>
          <div class="footer-col">
            <p class="footer-heading">Services</p>
            <ul>
              ${SERVICE_NAV_ITEMS.map(s => `<li><a href="${ROUTES[s.key][lang]}">${esc(s.title[lang])}</a></li>`).join('')}
              <li><a href="${ROUTES.pricing[lang]}">${lang === 'fr' ? 'Tarifs' : 'Pricing'}</a></li>
            </ul>
          </div>
          <div class="footer-col footer-industries">
            <p class="footer-heading">${lang === 'fr' ? 'Secteurs' : 'Industries'}</p>
            <ul>
              ${INDUSTRY_PAGES.map(ind => `<li><a href="${ROUTES[`ind_${ind.key}`][lang]}">${esc(tr(ind.name, lang))}</a></li>`).join('')}
            </ul>
          </div>
          <div class="footer-col">
            <p class="footer-heading">${lang === 'fr' ? 'Entreprise' : 'Company'}</p>
            <ul>
              <li><a href="${ROUTES.about[lang]}">${lang === 'fr' ? 'À Propos' : 'About Us'}</a></li>
              <li><a href="${ROUTES.clients[lang]}">${lang === 'fr' ? 'Nos Réalisations' : 'Our Work'}</a></li>
              <li><a href="${ROUTES.saveTime[lang]}">${lang === 'fr' ? 'Gagner du temps' : 'Save Time'}</a></li>
              <li><a href="${ROUTES.quebecAgency[lang]}">${lang === 'fr' ? 'Agence web Québec' : 'Quebec City Agency'}</a></li>
              <li><a href="/rdv?lang=${lang}">${lang === 'fr' ? 'Réserver un appel' : 'Book a Discovery Call'}</a></li>
              <li><a href="${ROUTES.privacy[lang]}">${esc(CONFIG.footer.privacy[lang])}</a></li>
              <li><a href="${ROUTES.terms[lang]}">${esc(CONFIG.footer.terms[lang])}</a></li>
            </ul>
          </div>
          <div class="footer-col">
            <p class="footer-heading">Contact</p>
            <ul>
              <li class="text-gold" style="font-size:1.1rem;font-weight:600;"><a href="tel:15062337006">+1 506 233 7006</a></li>
              <li><a href="mailto:info@solutionsquasar.ca">info@solutionsquasar.ca</a></li>
              <li style="color:var(--text-muted);margin-top:0.75rem;">${esc(CONFIG.business.address[lang])}</li>
              <li style="color:var(--text-muted);font-size:0.85rem;">${lang === 'fr' ? '100 % en ligne — Canada & États-Unis' : '100% Online — Canada & United States'}</li>
            </ul>
          </div>
        </div>
        <div class="footer-bottom">
          <div class="footer-cred">&copy; ${new Date().getFullYear()} Solutions Quasar Inc. &bull; ${esc(CONFIG.footer.rights[lang])}</div>
          <div class="footer-links">
            <a href="${ROUTES.privacy[lang]}">${esc(CONFIG.footer.privacy[lang])}</a> &nbsp;&bull;&nbsp;
            <a href="${ROUTES.terms[lang]}">${esc(CONFIG.footer.terms[lang])}</a> &nbsp;&bull;&nbsp;
            <button type="button" class="cookie-manage-btn" data-open-cookie-settings>${lang === 'fr' ? 'Gérer les cookies' : 'Cookie Settings'}</button> &nbsp;&bull;&nbsp;
            <a href="/erp/" style="text-decoration:none;font-size:0.85rem;" rel="nofollow">ERP Login</a> &nbsp;&bull;&nbsp;
            <span>${esc(CONFIG.footer.designedBy[lang])}</span>
          </div>
        </div>
      </div>
    </footer>
    <div id="mobile-bar">
      <button type="button" class="bar-item" id="btn-menu" aria-label="Menu">
        <div class="menu-icon-wrapper"><div class="burger-icon"><span></span><span></span><span></span></div></div>
      </button>
      <a href="tel:15062337006" class="bar-item" id="btn-call" aria-label="${lang === 'fr' ? 'Appeler' : 'Call Us'}"><div>${ICONS.phone}</div></a>
      <button type="button" class="bar-item" id="btn-msg" aria-label="${lang === 'fr' ? 'Nous écrire' : 'Message Us'}"><div>${ICONS.message}</div></button>
      <div class="bar-item">
        <div class="lang-toggle-mobile">
          <a href="${r.en}" hreflang="en" class="lang-opt ${lang === 'en' ? 'active' : ''}">EN</a>
          <a href="${r.fr}" hreflang="fr" class="lang-opt ${lang === 'fr' ? 'active' : ''}">FR</a>
        </div>
      </div>
    </div>
    <div id="menu-overlay" aria-label="${lang === 'fr' ? 'Menu mobile' : 'Mobile menu'}">
      <button type="button" class="menu-close" id="btn-close-menu" aria-label="${lang === 'fr' ? 'Fermer le menu' : 'Close menu'}">${ICONS.close}</button>
      <nav class="menu-nav">${mobileLinks}</nav>
      <div style="margin-top:3rem;text-align:left;opacity:0.6;font-size:0.9rem;padding-left:2rem;"><p>Solutions Quasar Inc.</p></div>
    </div>`;
}

function renderCallbackForm(lang, topic, smsConsent) {
  const isFr = lang === 'fr';
  return `
            <h2>${isFr ? 'On vous rappelle' : 'We’ll call you back'}</h2>
            <p class="text-muted" style="margin-bottom:1.5rem;">${isFr ? 'Laissez votre numéro : on vous appelle pour parler de votre site. Sans engagement.' : 'Leave your number: we call you to talk about your website. No commitment.'}</p>
            <form id="contact-form" class="premium-form cb-form">
              <input type="text" name="_gotcha" style="display:none !important;" tabindex="-1" autocomplete="off" aria-hidden="true">
              <input type="hidden" name="interest" value="${esc(topic)}">
              <input type="hidden" name="message" value="${isFr ? 'Demande de rappel' : 'Callback request'}">
              <div class="cb-fields">
                <div class="form-group">
                  <label class="form-label" for="contact-phone">${isFr ? 'Téléphone' : 'Phone'}</label>
                  <input type="tel" id="contact-phone" name="phone" class="form-input" required inputmode="tel" autocomplete="tel" placeholder="${isFr ? '418 555-0123' : '(555) 555-0123'}" minlength="10" maxlength="20">
                </div>
                <div class="form-group">
                  <label class="form-label" for="contact-name">${isFr ? 'Prénom' : 'First name'}</label>
                  <input type="text" id="contact-name" name="name" class="form-input" required autocomplete="given-name" placeholder="${isFr ? 'Jean' : 'John'}">
                </div>
              </div>
              <button type="submit" class="btn-primary cb-submit">${ICONS.phone} ${isFr ? 'Rappelez-moi' : 'Call me back'}</button>
              <label class="cb-consent">
                <input type="checkbox" id="sms-consent" name="sms_consent">
                <span>${smsConsent}</span>
              </label>
            </form>`;
}

// opts.callback: the short "We'll call you back" form (phone, then name) used on the industry landing pages,
// with the topic sent to /api/contact as the interest
function renderContactSection(lang, opts = {}) {
  const cf = CONFIG.contact.form;
  const privacyUrl = ROUTES.privacy[lang];
  const termsUrl = ROUTES.terms[lang];
  const smsConsent = lang === 'fr'
    ? `J'accepte de recevoir des messages texte (SMS) de la part de Solutions Quasar Inc. au numéro fourni ci-dessus concernant ma demande, confirmations de rendez-vous et suivis de projet. La fréquence des messages varie. Des frais standard de messagerie et de données peuvent s'appliquer. Répondez STOP pour annuler à tout moment, ou HELP pour obtenir de l'aide. Consultez notre <a href="${privacyUrl}" target="_blank" rel="noopener" style="color:var(--gold);text-decoration:underline;">Politique de Confidentialité</a> et nos <a href="${termsUrl}" target="_blank" rel="noopener" style="color:var(--gold);text-decoration:underline;">Conditions d'Utilisation</a>.`
    : `I consent to receive text messages (SMS) from Solutions Quasar Inc. at the phone number provided above regarding my inquiry, appointment confirmations, and project follow-ups. Message frequency varies. Standard message and data rates may apply. Reply STOP to cancel at any time, reply HELP for customer assistance. View our <a href="${privacyUrl}" target="_blank" rel="noopener" style="color:var(--gold);text-decoration:underline;">Privacy Policy</a> and <a href="${termsUrl}" target="_blank" rel="noopener" style="color:var(--gold);text-decoration:underline;">Terms of Service</a>.`;

  return `
    <section id="contact">
      <div class="container">
        <div class="contact-layout">
          <div class="form-wrapper">
${opts.callback ? renderCallbackForm(lang, opts.callback, smsConsent) : `
            <h2>${esc(CONFIG.contact.title[lang])}</h2>
            <p class="text-muted" style="margin-bottom:1.5rem;">${esc(CONFIG.contact.subtitle[lang])}</p>
            <form id="contact-form" class="premium-form">
              <input type="text" name="_gotcha" style="display:none !important;" tabindex="-1" autocomplete="off" aria-hidden="true">
              <div class="form-group">
                <label class="form-label" for="contact-name">${esc(cf.name[lang])}</label>
                <input type="text" id="contact-name" name="name" class="form-input" required placeholder="${esc(cf.namePlaceholder[lang])}" autocomplete="name">
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;">
                <div class="form-group">
                  <label class="form-label" for="contact-email">${esc(cf.email[lang])}</label>
                  <input type="email" id="contact-email" name="email" class="form-input" required placeholder="${esc(cf.emailPlaceholder[lang])}" autocomplete="email">
                </div>
                <div class="form-group">
                  <label class="form-label" for="contact-phone">${esc(cf.phone[lang])}</label>
                  <input type="tel" id="contact-phone" name="phone" class="form-input" placeholder="${esc(cf.phonePlaceholder[lang])}" autocomplete="tel">
                </div>
              </div>
              <div class="form-group">
                <label class="form-label" for="contact-company">${esc(cf.company[lang])}</label>
                <input type="text" id="contact-company" name="company" class="form-input" placeholder="${esc(cf.companyPlaceholder[lang])}" autocomplete="organization">
              </div>
              <div class="form-group">
                <label class="form-label" for="contact-message">${esc(cf.message[lang])}</label>
                <textarea id="contact-message" name="message" class="form-textarea" rows="3" placeholder="${esc(cf.messagePlaceholder[lang])}"></textarea>
              </div>
              <div class="form-group" style="margin-top:1rem;margin-bottom:1.5rem;background:rgba(255,255,255,0.02);border:1px solid var(--border-subtle);border-radius:6px;padding:12px 14px;">
                <label style="display:flex;align-items:flex-start;gap:10px;cursor:pointer;font-size:0.8rem;line-height:1.5;color:var(--text-muted);">
                  <input type="checkbox" id="sms-consent" name="sms_consent" style="margin-top:3px;accent-color:var(--gold);width:16px;height:16px;flex-shrink:0;">
                  <span>${smsConsent}</span>
                </label>
              </div>
              <button type="submit" class="btn-primary" style="width:100%;padding:14px;font-size:1rem;font-weight:700;cursor:pointer;">${esc(cf.submit[lang])}</button>
            </form>
            `}
          </div>
          <div>
            <div class="contact-card">
              <h3 style="margin-bottom:1.5rem">Contact</h3>
              <div class="contact-details-grid">
                <a href="tel:15062337006" class="contact-detail-item">
                  <div class="detail-icon">${ICONS.phone}</div>
                  <div class="detail-content">
                    <span class="detail-label">${lang === 'fr' ? 'Téléphone' : 'Phone'}</span>
                    <span class="detail-value">+1 506 233 7006</span>
                  </div>
                </a>
                <a href="mailto:info@solutionsquasar.ca" class="contact-detail-item">
                  <div class="detail-icon">${ICONS.message}</div>
                  <div class="detail-content">
                    <span class="detail-label">${lang === 'fr' ? 'Courriel' : 'Email'}</span>
                    <span class="detail-value">info@solutionsquasar.ca</span>
                  </div>
                </a>
                <div class="contact-detail-item full-width">
                  <div class="detail-icon">${ICONS.home}</div>
                  <div class="detail-content">
                    ${CONFIG.business.offices.map(office => `
                      <div class="office-block" style="margin-bottom:0.5rem">
                        <strong style="color:var(--gold)">${esc(office.name[lang])}</strong>
                        <div style="font-size:0.9rem;color:var(--text-muted)">${esc(tr(office.address, lang))}</div>
                      </div>`).join('')}
                  </div>
                </div>
              </div>
              <div style="margin-top:1.5rem;">
                <a href="/rdv?lang=${lang}" class="btn-primary" style="width:100%;justify-content:center;">${ICONS.calendar} ${lang === 'fr' ? 'Réserver un créneau directement' : 'Book a Discovery Call Directly'}</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>`;
}

function renderRelatedServices(currentKey, lang) {
  const others = SERVICE_NAV_ITEMS.filter(s => s.key !== currentKey).slice(0, 3);
  return `
    <section class="related-services-section">
      <div class="container">
        <span class="uppercase text-gold">${lang === 'fr' ? 'Services complémentaires' : 'Related Services'}</span>
        <h2 style="margin-top:0.5rem;">${lang === 'fr' ? 'Complétez votre écosystème numérique' : 'Complete Your Digital Ecosystem'}</h2>
        <div class="related-services-grid">
          ${others.map(s => `
            <a href="${ROUTES[s.key][lang]}" class="related-service-link">
              <strong>${esc(s.title[lang])}</strong>
              <span>${esc(s.desc[lang])}</span>
              <em>${lang === 'fr' ? 'Découvrir →' : 'Explore →'}</em>
            </a>`).join('')}
          <a href="${ROUTES.pricing[lang]}" class="related-service-link">
            <strong>${lang === 'fr' ? 'Tarifs transparents' : 'Transparent Pricing'}</strong>
            <span>${lang === 'fr' ? 'Consultez les prix fixes pour nos sites web, ERP, assistants IA et campagnes Google.' : 'View fixed prices for bilingual websites, custom ERP, AI assistants and Google Ads.'}</span>
            <em>${lang === 'fr' ? 'Voir les tarifs →' : 'View Pricing →'}</em>
          </a>
        </div>
      </div>
    </section>`;
}

function renderVisualSection({ eyebrow, h2, intro = '', items = [], imagePng, alt = '', altBg = false, reverse = false, ctaText = '', ctaHref = '/rdv', extraHtml = '', motion = '', video = '' }) {
  return `
    <section class="ind-section${altBg ? ' ind-alt' : ''}">
      <div class="container">
        <div class="ind-head ind-visual-head">
          <span class="uppercase text-gold">${esc(eyebrow)}</span>
          <h2>${esc(h2)}</h2>
          ${intro ? `<p>${intro}</p>` : ''}
        </div>
        <div class="ind-visual-split${reverse ? ' is-rev' : ''}">
          <div class="ind-visual-copy">
            ${items.length ? `<div class="ind-grid">${items.map(it => `<article class="ind-item"><h3>${esc(it.h3)}</h3><p>${it.rawP ? it.p : esc(it.p)}</p></article>`).join('')}</div>` : ''}
          </div>
          <div class="ind-visual-media${video ? ' st-host' : motion ? ' mo-host' : ''}">
            ${video || motion || imgTag(imagePng, { alt: alt || h2, sizes: '(max-width:960px) 100vw, 600px' })}
          </div>
        </div>
        ${extraHtml ? `<div class="ind-visual-extra">${extraHtml}</div>` : ''}
        ${ctaText ? `<div class="ind-visual-cta"><a href="${ctaHref}" class="btn-primary" style="margin-top:0;">${esc(ctaText)} ${ICONS.arrow}</a></div>` : ''}
      </div>
    </section>`;
}

function renderLayout({ routeKey, lang, title, description, ogImagePng = 'hero-desktop.png', preloadImg = null, extraHead = '', needsOfferJs = false, schemas = [], mainHtml }) {
  const r = ROUTES[routeKey];
  const canonicalUrl = `${BASE_URL}${r[lang]}`;
  const enUrl = `${BASE_URL}${r.en}`;
  const frUrl = `${BASE_URL}${r.fr}`;
  const ogImgAbs = `${BASE_URL}${webpUrl(ogImagePng)}`;
  const graph = [organizationSchema(lang), ...schemas];

  return `<!DOCTYPE html>
<html lang="${lang}" data-ssr="1">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <meta name="color-scheme" content="dark">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <link rel="canonical" href="${canonicalUrl}">
    <link rel="alternate" hreflang="en-CA" href="${enUrl}">
    <link rel="alternate" hreflang="fr-CA" href="${frUrl}">
    <link rel="alternate" hreflang="en" href="${enUrl}">
    <link rel="alternate" hreflang="fr" href="${frUrl}">
    <link rel="alternate" hreflang="x-default" href="${enUrl}">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    ${preloadImg ? `<link rel="preload" as="image" href="${preloadImg}" fetchpriority="high">` : ''}
    <style>${INLINE_CSS}</style>

    <!-- Open Graph -->
    <meta property="og:site_name" content="Solutions Quasar Inc.">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:url" content="${canonicalUrl}">
    <meta property="og:type" content="website">
    <meta property="og:locale" content="${lang === 'fr' ? 'fr_CA' : 'en_CA'}">
    <meta property="og:locale:alternate" content="${lang === 'fr' ? 'en_CA' : 'fr_CA'}">
    <meta property="og:image" content="${ogImgAbs}">

    <!-- Twitter Card -->
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${esc(title)}">
    <meta name="twitter:description" content="${esc(description)}">
    <meta name="twitter:image" content="${ogImgAbs}">

    <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph })}</script>
    ${extraHead}
    <script src="/site-runtime.min.js?v=6" defer></script>
    ${needsOfferJs ? '<script src="/offer.js?v=11" defer></script>' : ''}
</head>

<body id="top">
${renderHeader(routeKey, lang)}
    <main>
${mainHtml}
    </main>
${renderFooter(routeKey, lang)}
</body>

</html>
`;
}

// Commercial Service Overview blocks (distinct search intent, real value prop / problems / benefits)
const SERVICE_OVERVIEWS = {
  websites: {
    en: {
      value: { tag: 'Value Proposition', title: 'Bilingual Websites Built for Speed & Conversion', text: 'Custom-coded, mobile-first websites for professional firms and small businesses across Canada and the United States — engineered for fast load times, clear positioning and qualified inquiries.' },
      problems: { tag: 'Common Problems Solved', title: 'Why Generic Websites Lose Clients', items: ['Slow templates that drop mobile visitors before the page loads', 'Single-language sites missing French or English markets', 'Unclear offers with no obvious call-to-action or booking path'] },
      benefits: { tag: 'Business Outcomes', title: 'What You Gain at Launch', items: ['Independent English and French pages built for local search visibility', 'Sub-second static architecture with clean technical SEO foundations', 'Direct quote forms, click-to-call and optional appointment booking'] }
    },
    fr: {
      value: { tag: 'Proposition de valeur', title: 'Sites web bilingues conçus pour la vitesse et la conversion', text: 'Des sites web sur mesure, pensés d’abord pour le mobile, destinés aux PME et cabinets professionnels au Canada et aux États-Unis — rapides, crédibles et orientés prise de contact.' },
      problems: { tag: 'Problèmes résolus', title: 'Pourquoi un site générique fait perdre des clients', items: ['Modèles lourds qui ralentissent le chargement sur mobile', 'Sites unilingues qui laissent passer la clientèle francophone ou anglophone', 'Offre floue sans parcours clair vers le devis ou le rendez-vous'] },
      benefits: { tag: 'Bénéfices concrets', title: 'Ce que vous obtenez dès la mise en ligne', items: ['Pages indépendantes en français et en anglais prêtes pour Google', 'Architecture légère avec fondations SEO techniques propres', 'Formulaires de devis, appel en un clic et prise de rendez-vous'] }
    }
  },
  apps: {
    en: {
      value: { tag: 'Value Proposition', title: 'Custom Web Apps & ERP Built Around Your Operations', text: 'We engineer custom web applications, secure client portals and modular ERP systems tailored to how your team actually manages leads, quotes, scheduling, projects and invoices.' },
      problems: { tag: 'Common Problems Solved', title: 'Outgrowing Spreadsheets & Disconnected Tools', items: ['Manual copy-pasting between spreadsheets, email and invoicing tools', 'Rigid SaaS subscriptions that charge per seat without fitting your workflow', 'No central view of open requests, quotes sent and unpaid invoices'] },
      benefits: { tag: 'Business Outcomes', title: 'One Connected Operational Hub', items: ['Centralized CRM pipeline, calendar, quotes, invoices and client history', 'Role-based permissions and encrypted client portals under your brand', 'Automated follow-ups and business process automation that save hours weekly'] }
    },
    fr: {
      value: { tag: 'Proposition de valeur', title: 'Applications web et ERP sur mesure adaptés à vos opérations', text: 'Nous concevons des applications web métier, des portails clients sécurisés et des ERP modulaires alignés sur votre façon réelle de gérer vos prospects, soumissions, rendez-vous et factures.' },
      problems: { tag: 'Problèmes résolus', title: 'Sortir des tableurs et des outils éparpillés', items: ['Ressaisie manuelle constante entre Excel, courriels et facturation', 'Logiciels génériques coûteux par utilisateur mais mal adaptés à votre métier', 'Manque de visibilité sur les demandes en cours, devis envoyés et paiements dus'] },
      benefits: { tag: 'Bénéfices concrets', title: 'Un centre opérationnel unifié', items: ['Pipeline prospects, calendrier, devis, factures et dossiers clients au même endroit', 'Contrôle d’accès par rôle et portail client sécurisé à votre image', 'Automatisation des processus d’affaires pour réduire les tâches répétitives'] }
    }
  },
  ai: {
    en: {
      value: { tag: 'Value Proposition', title: '24/7 Bilingual AI Receptionists & Voice Agents', text: 'Deploy practical AI receptionists, website chatbots and AI voice agents that answer questions in English and French, qualify inquiries and book appointments directly into your calendar.' },
      problems: { tag: 'Common Problems Solved', title: 'Never Miss an After-Hours Lead Again', items: ['Prospects calling or messaging on evenings and weekends with no answer', 'Staff interrupted repeatedly by routine questions on hours, pricing or services', 'Manual intake notes that never make it into your CRM or follow-up pipeline'] },
      benefits: { tag: 'Business Outcomes', title: 'Practical Automation With Human Control', items: ['Instant bilingual answers grounded strictly in your approved business info', 'Automatic appointment booking with confirmation links and CRM logging', 'Internal ERP chat and voice assistants with strict permission boundaries'] }
    },
    fr: {
      value: { tag: 'Proposition de valeur', title: 'Réceptionnistes IA et agents vocaux bilingues 24/7', text: 'Déployez des assistants IA pratiques — clavardage et agents vocaux — qui répondent en français et en anglais, qualifient vos prospects et planifient vos rendez-vous automatiquement.' },
      problems: { tag: 'Problèmes résolus', title: 'Ne laissez plus filer les demandes hors heures d’ouverture', items: ['Appels et messages reçus le soir ou la fin de semaine sans réponse immédiate', 'Équipe interrompue sans cesse par les mêmes questions sur les services et disponibilités', 'Informations clients éparpillées jamais consignées dans votre suivi commercial'] },
      benefits: { tag: 'Bénéfices concrets', title: 'Automatisation fiable sous votre contrôle', items: ['Réponses bilingues basées uniquement sur les informations validées par votre entreprise', 'Prise de rendez-vous automatisée avec lien de confirmation et ajout au pipeline', 'Assistants internes ERP par écrit ou à la voix respectant les autorisations de l’équipe'] }
    }
  },
  marketing: {
    en: {
      value: { tag: 'Value Proposition', title: 'Local SEO, Google Search Ads & Managed Outreach', text: 'Attract high-intent clients across Canada and the United States with technical SEO, dedicated service pages, focused Google Search campaigns and managed B2B email outreach.' },
      problems: { tag: 'Common Problems Solved', title: 'Invisible on Google When Buyers Search', items: ['Competitors capturing local searches for your most profitable services', 'Ad spend wasted on broad keywords and unoptimized landing pages', 'No clear measurement connecting clicks and ads to real phone calls or quotes'] },
      benefits: { tag: 'Business Outcomes', title: 'Measurable Client Acquisition', items: ['Search-ready service pages structured for commercial intent in EN and FR', 'Targeted Google Search campaigns with weekly search-term optimization', 'GA4 and Search Console conversion tracking on forms, calls and bookings'] }
    },
    fr: {
      value: { tag: 'Proposition de valeur', title: 'SEO local, campagnes Google Ads et prospection gérée', text: 'Attirez des clients à forte intention d’achat au Canada et aux États-Unis grâce au référencement technique, aux pages de services dédiées, aux annonces Google Search et à la prospection ciblée.' },
      problems: { tag: 'Problèmes résolus', title: 'Invisible sur Google au moment où vos clients cherchent', items: ['Vos concurrents captent les recherches locales sur vos services les plus rentables', 'Budget publicitaire gaspillé sur des mots-clés trop larges ou des pages non optimisées', 'Absence de suivi clair entre vos dépenses marketing et vos vraies demandes clients'] },
      benefits: { tag: 'Bénéfices concrets', title: 'Acquisition mesurable et durable', items: ['Pages de services structurées pour les recherches commerciales en français et en anglais', 'Campagnes Google Search ciblées avec ajustements hebdomadaires', 'Suivi GA4 et Search Console des formulaires, appels et réservations'] }
    }
  },
  seoGrowth: {
    en: {
      value: { tag: 'Value Proposition', title: 'Turn an Existing Website Into a Lead Engine', text: 'Already have a website that looks dated or fails to rank? We handle the bilingual redesign, preserve existing URLs with 301 redirects, build launch SEO and optionally add Google Search ads.' },
      problems: { tag: 'Common Problems Solved', title: 'When Your Current Site Holds Your Business Back', items: ['Outdated design that undermines trust with high-value prospects', 'Poor mobile speed and missing SEO structure blocking organic rankings', 'Fear of losing existing Google traffic during a poorly managed redesign'] },
      benefits: { tag: 'Business Outcomes', title: 'Safe Redesign With Launch SEO Included', items: ['Up to 20 permanent 301 redirects mapped to protect existing rankings', 'Google Business Profile, Search Console and GA4 configured from day one', '30-day post-launch snapshot tracking priority searches and conversions'] }
    },
    fr: {
      value: { tag: 'Proposition de valeur', title: 'Transformez votre site actuel en machine à demandes clients', text: 'Vous avez déjà un site lent, vieillissant ou invisible sur Google ? Nous réalisons une refonte bilingue complète, sécurisons vos anciennes URLs par redirections 301 et posons des fondations SEO solides.' },
      problems: { tag: 'Problèmes résolus', title: 'Quand votre site actuel freine votre croissance', items: ['Image datée qui nuit à votre crédibilité auprès des clients exigeants', 'Lenteur sur mobile et structure technique absente empêchant le classement Google', 'Crainte de perdre votre référencement existant lors d’une refonte'] },
      benefits: { tag: 'Bénéfices concrets', title: 'Refonte sécurisée et SEO de lancement inclus', items: ['Jusqu’à 20 redirections permanentes 301 pour préserver vos positions acquises', 'Fiche Google Business Profile, Search Console et GA4 configurés dès le lancement', 'Premier bilan à 30 jours sur vos recherches prioritaires et vos conversions'] }
    }
  },
  mobile: {
    en: {
      value: { tag: 'Value Proposition', title: 'Custom iOS & Android Mobile Apps for Growing Businesses', text: 'Extend your customer experience or field operations to mobile with fast native or cross-platform apps connected directly to your web platform and ERP.' },
      problems: { tag: 'Common Problems Solved', title: 'Clunky Mobile Workflows Slow Teams & Clients Down', items: ['Field teams struggling with desktop-only web tools on phones', 'Clients needing quick access to schedules, portals or notifications', 'Complex App Store and Google Play review requirements delaying releases'] },
      benefits: { tag: 'Business Outcomes', title: 'Reliable Mobile Delivery End-to-End', items: ['Clean thumb-friendly UX built for everyday speed on iOS and Android', 'Single backend shared with your website, portal and Quasar ERP', 'Complete App Store and Google Play packaging, submission and updates'] }
    },
    fr: {
      value: { tag: 'Proposition de valeur', title: 'Applications mobiles iOS et Android sur mesure', text: 'Prolongez votre expérience client ou vos opérations terrain sur mobile grâce à des applications natives ou multiplateformes reliées directement à votre plateforme web et à votre ERP.' },
      problems: { tag: 'Problèmes résolus', title: 'Des outils inadaptés au mobile qui ralentissent le terrain', items: ['Équipes mobiles freinées par des interfaces conçues uniquement pour ordinateur', 'Clients ayant besoin d’un accès rapide aux horaires, dossiers et notifications', 'Exigences complexes de publication sur l’App Store et Google Play'] },
      benefits: { tag: 'Bénéfices concrets', title: 'Un déploiement mobile clé en main', items: ['Interfaces fluides et ergonomiques pensées pour l’usage quotidien iOS et Android', 'Synchronisation directe avec votre site web, portail client et ERP Quasar', 'Gestion complète de la publication, des métadonnées et des mises à jour'] }
    }
  }
};

function renderServiceOverview(key, lang) {
  const ov = SERVICE_OVERVIEWS[key]?.[lang];
  if (!ov) return '';
  return `
    <section class="service-overview-section">
      <div class="container">
        <div class="service-overview-grid">
          <div class="service-overview-card">
            <span class="uppercase text-gold">${esc(ov.value.tag)}</span>
            <h2>${esc(ov.value.title)}</h2>
            <p>${esc(ov.value.text)}</p>
          </div>
          <div class="service-overview-card">
            <span class="uppercase text-gold">${esc(ov.problems.tag)}</span>
            <h2>${esc(ov.problems.title)}</h2>
            <ul>${ov.problems.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
          </div>
          <div class="service-overview-card">
            <span class="uppercase text-gold">${esc(ov.benefits.tag)}</span>
            <h2>${esc(ov.benefits.title)}</h2>
            <ul>${ov.benefits.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
          </div>
        </div>
      </div>
    </section>`;
}

// =========================================================================
// PAGE BUILDERS (EN & FR)
// =========================================================================

function buildHomePage(lang) {
  const isFr = lang === 'fr';
  const title = isFr
    ? 'Agence Web & Développement Logiciel | Solutions Quasar'
    : 'Professional Web Design & Custom Software | Solutions Quasar';
  const description = isFr
    ? 'Conception de sites web professionnels, développement logiciel sur mesure et automatisation IA pour accélérer la croissance de votre entreprise.'
    : 'Professional website design, custom software development and AI automation. Helping businesses attract more customers and save valuable time.';

  const heroSubhead = isFr
    ? "Nous concevons des sites web professionnels, développons des logiciels sur mesure et automatisons vos tâches répétitives grâce à l'IA."
    : 'We design professional websites, develop custom business software and automate repetitive tasks with AI.';

  const HOME_SERVICES = [
    {
      rKey: 'websites',
      icon: 'monitor',
      image: 'hero_bg_websites.png',
      title: { en: 'Professional Website Design', fr: 'Conception de site web professionnel' },
      desc: {
        en: 'As a web design agency focused on results, we deliver fast, mobile-first small business web design built to rank on Google and bring qualified leads.',
        fr: "Notre agence web réalise la création de site web professionnel rapide et optimisé sur mobile pour attirer des clients qualifiés et renforcer votre crédibilité."
      },
      detail: {
        en: 'Custom-coded websites with clean technical SEO and clear conversion paths.',
        fr: 'Sites codés sur mesure, architecture SEO propre et parcours orientés conversion.'
      },
      cta: { en: 'Explore Website Design Services', fr: 'Découvrir la conception de sites web' }
    },
    {
      rKey: 'apps',
      icon: 'layout',
      image: 'hero_bg_apps.png',
      title: { en: 'Custom Software & ERP Development', fr: 'Développement logiciel sur mesure & ERP' },
      desc: {
        en: 'Tailored custom software development, client portals, and internal ERP dashboards engineered to replace spreadsheets and save hours every week.',
        fr: 'Développement logiciel sur mesure, portails clients et tableaux de bord ERP conçus pour remplacer vos tableurs et faire gagner des heures à votre équipe.'
      },
      detail: {
        en: 'Role-based portals, automated billing workflows, and centralized operations.',
        fr: 'Portails sécurisés, facturation automatisée et opérations centralisées.'
      },
      cta: { en: 'Explore Custom Software & ERP', fr: 'Découvrir le développement logiciel' }
    },
    {
      rKey: 'ai',
      icon: 'database',
      image: 'hero_bg_ai.png',
      title: { en: 'AI Automation & 24/7 AI Assistants', fr: 'Automatisation IA & assistants 24/7' },
      desc: {
        en: 'Practical AI automation and business process automation: bilingual AI receptionists, voice agents, and automated booking workflows that never miss a lead.',
        fr: "Automatisation IA concrète pour votre entreprise : réceptionnistes IA, agents vocaux bilingues et prise de rendez-vous automatisée 24/7."
      },
      detail: {
        en: 'Instant call & chat handling, lead qualification, and live calendar sync.',
        fr: "Réponses instantanées, qualification des demandes et synchronisation d'agenda."
      },
      cta: { en: 'Explore AI Automation Solutions', fr: "Découvrir l'automatisation IA" }
    },
    {
      rKey: 'marketing',
      icon: 'search',
      image: 'hero_bg_marketing.png',
      title: { en: 'SEO & Google Ads Management', fr: 'Référencement SEO & gestion Google Ads' },
      desc: {
        en: 'Search engine optimization and targeted Google Ads campaigns engineered to capture high-intent searches and generate tracked commercial inquiries.',
        fr: 'Référencement naturel et campagnes Google Ads ciblées pour capter les recherches à forte intention et générer des demandes clients mesurables.'
      },
      detail: {
        en: 'Technical SEO, high-intent search ads, and conversion attribution.',
        fr: 'SEO technique, annonces Google Search et suivi précis des conversions.'
      },
      cta: { en: 'Explore SEO & Google Ads', fr: 'Découvrir nos services SEO & Ads' }
    },
    {
      rKey: 'seoGrowth',
      icon: 'zap',
      image: 'feat_marketing_seo.png',
      title: { en: 'Website Redesign & Search Growth', fr: 'Refonte de site web & croissance SEO' },
      desc: {
        en: 'Turn an outdated website into a steady client acquisition channel with a high-speed redesign, launch SEO, and protected search rankings.',
        fr: "Transformez un site existant en levier d'acquisition durable grâce à une refonte rapide, un SEO de lancement propre et la préservation de votre classement."
      },
      detail: {
        en: '301 redirect preservation, faster load times, and dedicated service pages.',
        fr: 'Redirections 301 incluses, chargement rapide et pages de services ciblées.'
      },
      cta: { en: 'Explore Website Redesign & SEO', fr: 'Découvrir la refonte de site web' }
    },
    {
      rKey: 'mobile',
      icon: 'smartphone',
      image: 'hero_bg_mobile.png',
      title: { en: 'iOS & Android Mobile App Development', fr: "Développement d'applications mobiles" },
      desc: {
        en: 'Custom mobile applications for field teams, bookings, and customer portals—connected directly to your website and business software.',
        fr: 'Applications mobiles iOS et Android sur mesure pour vos équipes terrain, réservations et portails clients, reliées directement à vos outils internes.'
      },
      detail: {
        en: 'Native and cross-platform builds with App Store and Play Store launch.',
        fr: 'Développement natif ou multiplateforme et publication sur les boutiques.'
      },
      cta: { en: 'Explore Mobile App Development', fr: 'Découvrir les applications mobiles' }
    }
  ];

  const HOME_WHY = [
    {
      icon: 'zap',
      image: 'feat_web_speed.png',
      title: { en: 'Built for Speed & Search Visibility', fr: 'Conçu pour la vitesse et Google' },
      desc: {
        en: 'As a custom website design company, we write clean, lightweight code with zero template bloat so your pages load fast and rank higher.',
        fr: 'Notre agence web code des architectures légères sans modèles lourds pour offrir un chargement instantané et de solides fondations SEO.'
      }
    },
    {
      icon: 'check',
      image: 'feat_conversion.png',
      title: { en: 'Designed to Bring Qualified Clients', fr: 'Pensé pour générer des clients' },
      desc: {
        en: 'Clear messaging, strong calls-to-action, and frictionless contact paths engineered to turn visitors into calls, quotes, and booked consultations.',
        fr: 'Message clair, appels à l’action directs et parcours sans friction conçus pour convertir vos visiteurs en appels, devis et rendez-vous.'
      }
    },
    {
      icon: 'database',
      image: 'feat_communication_new.png',
      title: { en: 'Software & AI That Save Hours Weekly', fr: 'Logiciels et IA qui libèrent votre temps' },
      desc: {
        en: 'From custom software development to business process automation, we eliminate repetitive admin tasks so your team focuses on billable work.',
        fr: "Du développement logiciel sur mesure à l'automatisation IA, nous éliminons les tâches répétitives pour que votre équipe se concentre sur ses clients."
      }
    },
    {
      icon: 'smartphone',
      image: 'feat_mobile.png',
      title: { en: 'Direct Team, Clear Execution', fr: 'Équipe directe, exécution claire' },
      desc: {
        en: 'Work directly with the engineers building your website, software, and AI workflows—transparent timelines, responsive support, and reliable delivery.',
        fr: 'Travaillez directement avec les développeurs qui bâtissent votre site web, vos logiciels et vos automatisations — suivi clair et livraison fiable.'
      }
    }
  ];

  const serviceCards = HOME_SERVICES.map(s => {
    const href = ROUTES[s.rKey][lang];
    return `
      <article class="service-card">
        <a href="${href}" class="service-image-header" tabindex="-1" aria-hidden="true">
          ${imgTag(s.image, { alt: tr(s.title, lang), sizes: '(max-width:768px) 100vw, 420px' })}
        </a>
        <div class="service-content">
          <div class="service-icon" aria-hidden="true">${ICONS[s.icon] || ICONS.monitor}</div>
          <h3><a href="${href}">${esc(tr(s.title, lang))}</a></h3>
          <p>${esc(tr(s.desc, lang))}</p>
          <div class="service-details">${esc(tr(s.detail, lang))}</div>
          <a href="${href}" class="text-gold uppercase" style="display:inline-block;margin-top:1.5rem;font-size:0.8rem;">${esc(tr(s.cta, lang))} &rarr;</a>
        </div>
      </article>`;
  }).join('');

  const reviewCards = CONFIG.reviews.items.map(r => `
    <blockquote class="review-card">
      <div class="stars" aria-hidden="true">★★★★★</div>
      <p class="review-text">"${esc(tr(r.text, lang))}"</p>
      <footer class="review-author">— ${esc(tr(r.author, lang))}</footer>
    </blockquote>`).join('');

  const whyCards = HOME_WHY.map(item => `
    <article class="why-card">
      <div class="why-image-header">
        ${imgTag(item.image, { alt: tr(item.title, lang), sizes: '(max-width:768px) 100vw, 340px' })}
      </div>
      <div class="why-content">
        <div class="why-icon text-gold" aria-hidden="true">${ICONS[item.icon] || ICONS.check}</div>
        <h3 style="margin:1rem 0;font-size:1.1rem;">${esc(tr(item.title, lang))}</h3>
        <p class="text-muted" style="font-size:0.95rem;">${esc(tr(item.desc, lang))}</p>
      </div>
    </article>`).join('');

  const mainHtml = `
    <section id="hero" class="hero-full">
      <video class="hero-video-bg" src="/videos/hero-bg.mp4" autoplay muted loop playsinline preload="auto" poster="/img/hero-video-poster.webp" aria-hidden="true">
        <source src="/videos/hero-bg.mp4" type="video/mp4">
      </video>
      <div class="hero-video-scrim" aria-hidden="true"></div>
      <div class="container">
        <div class="hero-full-content">
          <h1>${esc(tr(CONFIG.hero.h1, lang))}</h1>
          <p>${esc(heroSubhead)}</p>
          <a href="/rdv?lang=${lang}" class="btn-primary">${ICONS.calendar} ${esc(tr(CONFIG.hero.cta, lang))}</a>
        </div>
      </div>
    </section>

    <section id="explainer">
      <div class="container">
        <div class="explainer-head">
          <span class="uppercase text-gold">${esc(tr(CONFIG.explainer.label, lang))}</span>
          <h2>${esc(tr(CONFIG.explainer.heading, lang))}</h2>
          <p class="explainer-sub">${esc(tr(CONFIG.explainer.sub, lang))}</p>
        </div>
        <div class="explainer-frame">
          <video controls playsinline preload="none" poster="/img/quasar-explainer-poster.webp" width="1920" height="1080">
            <source src="/videos/quasar-explainer.mp4" type="video/mp4">
            <track kind="captions" src="/videos/quasar-explainer.en.vtt" srclang="en" label="English">
          </video>
        </div>
      </div>
    </section>

    <section id="services">
      <div class="container">
        <span class="uppercase text-gold">${isFr ? 'Agence web & développement logiciel' : 'Web Design Agency & Software Development'}</span>
        <h2>${isFr ? 'Conception de sites web, logiciels sur mesure et automatisation IA' : 'Web Design, Custom Software & AI Automation Services'}</h2>
        <div class="services-grid">${serviceCards}</div>
      </div>
    </section>

    <section id="reviews">
      <div class="container">
        <span class="uppercase text-gold">${esc(tr(CONFIG.reviews.label, lang))}</span>
        <h2>${esc(tr(CONFIG.reviews.heading, lang))}</h2>
        <div class="review-container">${reviewCards}</div>
      </div>
    </section>

    <section id="why-us">
      <div class="container">
        <span class="uppercase text-gold">${isFr ? 'Pourquoi Solutions Quasar' : 'Why Solutions Quasar'}</span>
        <h2>${isFr ? 'Un partenaire technique axé sur vos résultats' : 'A Technical Partner Built Around Business Outcomes'}</h2>
        <div class="why-grid">${whyCards}</div>
      </div>
    </section>

    ${renderContactSection(lang)}`;

  const schemas = [
    {
      '@type': 'WebSite',
      '@id': `${BASE_URL}/#website`,
      url: `${BASE_URL}/`,
      name: 'Solutions Quasar Inc.',
      inLanguage: [lang === 'fr' ? 'fr-CA' : 'en-CA'],
      publisher: { '@id': `${BASE_URL}/#organization` }
    }
  ];

  return renderLayout({
    routeKey: 'home',
    lang,
    title,
    description,
    ogImagePng: 'hero-desktop.png',
    preloadImg: '/img/hero-video-poster.webp',
    schemas,
    mainHtml
  });
}

function buildServicePage({ routeKey, lang, title, description, serviceName, serviceType, heroBgPng, heroData, featuresList, offerKeys = null, offerHead = null }) {
  const isFr = lang === 'fr';
  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: 'Services', url: `${ROUTES.home[lang]}#services` },
    { name: serviceName }
  ];

  const featuresHtml = featuresList && featuresList.length ? `
    <section class="feature-section">
      <div class="container">
        ${featuresList.map(f => `
          <div class="feature-row">
            <div class="feature-text">
              <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(tr(f.data.tag, lang))}</span>
              <h2 style="margin-bottom:1.5rem;">${esc(tr(f.data.title, lang))}</h2>
              <p class="text-muted" style="margin-bottom:1rem;">${esc(tr(f.data.desc, lang))}</p>
              <ul style="list-style:none;margin-top:1.5rem;">
                ${(f.data.list || []).map(item => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(tr(item, lang))}</li>`).join('')}
              </ul>
            </div>
            <div class="feature-image-wrapper">
              ${imgTag(f.image, { alt: tr(f.data.title, lang), sizes: '(max-width:768px) 100vw, 560px' })}
            </div>
          </div>`).join('')}
      </div>
    </section>` : '';

  const offerHtml = offerKeys ? `
    <section class="of-section" id="pricing">
      <div class="container">
        <div class="of-head">
          <span class="uppercase text-gold">${isFr ? 'Notre offre' : 'Our offer'}</span>
          <h2>${esc(offerHead[lang])}</h2>
        </div>
        <div data-offer="${offerKeys.join(' ')}">${renderOfferCards(offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>` : '';

  const mainHtml = `
    <section class="hero-service hero-service-bg" style="background-image:url('${webpUrl(heroBgPng)}');padding-top:calc(var(--header-height) + 4.5rem);padding-bottom:4.5rem;min-height:72vh;display:flex;align-items:center;text-align:left;">
      <div class="container">
        <div style="max-width:820px;">
          ${renderBreadcrumbs(crumbs)}
          <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(tr(heroData.tag, lang))}</span>
          <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;">${esc(tr(heroData.h1, lang))}</h1>
          <p style="font-size:var(--body-lg);color:var(--text-muted);max-width:60ch;margin:0 0 2rem;">${esc(tr(heroData.desc, lang))}</p>
          <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(tr(heroData.cta, lang))}</a>
        </div>
      </div>
    </section>
    ${renderServiceOverview(routeKey, lang)}
    ${featuresHtml}
    ${offerHtml}
    ${routeKey === 'websites' ? renderIndustryLinks(lang) : ''}
    ${renderRelatedServices(routeKey, lang)}
    ${renderContactSection(lang)}`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: serviceName,
      serviceType,
      description,
      provider: { '@id': `${BASE_URL}/#organization` },
      areaServed: [
        { '@type': 'Country', name: 'Canada' },
        { '@type': 'Country', name: 'United States' }
      ],
      url: `${BASE_URL}${ROUTES[routeKey][lang]}`
    }
  ];

  return renderLayout({
    routeKey,
    lang,
    title,
    description,
    ogImagePng: heroBgPng,
    preloadImg: webpUrl(heroBgPng),
    needsOfferJs: Boolean(offerKeys),
    schemas,
    mainHtml
  });
}

// Links from the websites service page to every industry page (internal linking for the industry pages)
function renderIndustryLinks(lang, exceptKey = null) {
  const list = INDUSTRY_PAGES.filter(i => i.key !== exceptKey);
  if (!list.length) return '';
  const isFr = lang === 'fr';
  return `
    <section class="related-services-section">
      <div class="container">
        <span class="uppercase text-gold">${isFr ? 'Par métier' : 'By industry'}</span>
        <h2 style="margin-top:0.5rem;">${isFr ? 'Des sites pensés pour votre métier' : 'Websites built for your trade'}</h2>
        <div class="related-services-grid">
          ${list.map(i => `
            <a href="${ROUTES[`ind_${i.key}`][lang]}" class="related-service-link">
              <strong>${esc(isFr ? `Site web pour ${i.name.fr.toLowerCase()}` : `Websites for ${i.name.en.toLowerCase()}`)}</strong>
              <span>${esc(tr(i.hero.h1, lang))}</span>
              <em>${isFr ? 'Voir la page →' : 'See the page →'}</em>
            </a>`).join('')}
        </div>
      </div>
    </section>`;
}

// "See an example": the trade's public showcase demo (site + ERP), opened in a new tab
function renderIndustryDemo(ind, lang) {
  if (!ind.demo) return '';
  const isFr = lang === 'fr';
  const t = (o) => esc(tr(o, lang));
  const slug = encodeURIComponent(tr(ind.demo.slug, lang));
  const site = `/d/${slug}`, erp = `/d/${slug}/erp`;
  return `
    <section class="ind-section ind-demo" id="demo">
      <div class="container ind-demo-grid">
        <div class="ind-demo-copy">
          <div class="ind-head">
            <span class="uppercase text-gold">${isFr ? 'Exemple' : 'Example'}</span>
            <h2>${t(ind.demo.title)}</h2>
            <p>${t(ind.demo.text)}</p>
          </div>
          <div class="ind-demo-btns">
            <a href="${site}" class="btn-primary" target="_blank" rel="noopener">${isFr ? 'Voir le site' : 'See the website'} ${ICONS.arrow}</a>
            <a href="${erp}" class="ind-demo-alt" target="_blank" rel="noopener">${isFr ? 'Voir l’ERP' : 'See the ERP'} ${ICONS.arrow}</a>
          </div>
          <p class="ind-demo-note">${isFr ? `${t(ind.demo.name)} est une entreprise fictive : avis, clients et rendez-vous sont des exemples.` : `${t(ind.demo.name)} is a fictional company: reviews, customers and appointments are examples.`}</p>
        </div>
        <a class="ind-demo-shot" href="${site}" target="_blank" rel="noopener" aria-label="${isFr ? 'Ouvrir le site exemple' : 'Open the example website'}">
          <span class="ind-demo-bar"><i></i><i></i><i></i><b>solutionsquasar.ca${site}</b></span>
          <img src="${ind.demo.shot}" alt="" loading="lazy" width="1536" height="1024">
          <span class="ind-demo-name">${t(ind.demo.name)}</span>
        </a>
      </div>
    </section>`;
}

function buildRealtorsPage(ind, lang) {
  const isFr = lang === 'fr';
  const routeKey = `ind_${ind.key}`;
  const t = (o) => esc(tr(o, lang));
  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: isFr ? 'Conception de site web' : 'Website Design', url: ROUTES.websites[lang] },
    { name: tr(ind.name, lang) }
  ];
  const links = {
    websites: ROUTES.websites[lang],
    redesign: ROUTES.seoGrowth[lang],
    marketing: ROUTES.marketing[lang],
    ai: ROUTES.ai[lang],
    clients: ROUTES.clients[lang],
    pricing: ROUTES.pricing[lang]
  };

  const c = isFr ? {
    heroCta: 'Réserver un appel découverte',
    whyEyebrow: 'Indépendance & visibilité',
    whyH2: 'Pourquoi un courtier immobilier doit posséder son propre site',
    whyIntro: `La majorité des acheteurs et des vendeurs recherchent votre nom sur Google avant de vous confier une transaction. Un <strong>site web courtier immobilier</strong> rapide et soigné vous distingue immédiatement des profils génériques. Vous avez déjà un site daté ? Consultez aussi notre service de <a href="${links.redesign}" class="ind-link">refonte de site web & SEO</a>.`,
    whyItems: [
      { h3: 'Votre vitrine vous appartient à 100 %', p: "Contrairement à une page profil hébergée chez une bannière ou sur les réseaux sociaux, votre nom de domaine et votre contenu restent les vôtres." },
      { h3: 'Une première impression à la hauteur de vos mandats', p: "Un site web immobilier professionnel met en valeur votre sérieux, votre approche et votre maîtrise du marché dès les premières secondes." },
      { h3: 'Bilinguisme français et anglais inclus', p: "Chaque page existe en français et en anglais pour accueillir aisément les acheteurs et vendeurs dans la langue de leur choix." }
    ],
    brandEyebrow: 'Image de marque',
    brandH2: 'Développer sa marque personnelle indépendamment de son agence',
    brandIntro: "Les clients choisissent d'abord un courtier en qui ils ont confiance, bien avant une bannière. Une <strong>création site web immobilier</strong> sur mesure vous permet de bâtir une marque durable qui vous suit tout au long de votre carrière.",
    brandItems: [
      { h3: 'Se démarquer de tous les autres courtiers', p: "Les pages d'agence utilisent toutes le même gabarit. Votre site raconte votre histoire, votre méthode de mise en marché et vos valeurs." },
      { h3: 'Capitaliser sur votre propre référencement', p: "Chaque article, vidéo et lien partagé renforce votre propre nom de domaine plutôt que celui d'un portail tiers." },
      { h3: 'Continuité totale si vous changez de bannière', p: "Votre site, vos coordonnées et votre positionnement Google restent stables même si votre affiliation d'agence évolue." }
    ],
    leadEyebrow: 'Acquisition clients',
    leadH2: 'Générer des contacts acheteurs et vendeurs',
    leadIntro: `Un <strong>site internet agent immobilier</strong> performant ne sert pas seulement de carte d'affaires : il structure deux parcours clairs pour capter les vendeurs et les acheteurs au bon moment. Découvrez aussi notre approche globale de <a href="${links.websites}" class="ind-link">conception de sites web professionnels</a>.`,
    leadItems: [
      { h3: 'Parcours vendeurs (évaluation & mise en marché)', p: "Expliquez votre stratégie de vente, mettez en avant vos résultats et facilitez les demandes d'évaluation marchande en quelques clics." },
      { h3: 'Parcours acheteurs (accompagnement & visites)', p: "Rassurez les acheteurs sur chaque étape du processus et permettez-leur de planifier un premier appel conseil facilement." },
      { h3: 'Appels en un clic et formulaires anti-pourriel', p: "Sur mobile, vos visiteurs peuvent vous appeler directement, demander un rappel ou réserver un créneau sans friction." }
    ],
    propEyebrow: 'Mise en valeur',
    propH2: 'Présenter ses propriétés et ses services',
    propIntro: "Mettez en lumière vos propriétés vedettes, vos ventes marquantes et vos services d'accompagnement avec des visuels nets et rapides sur mobile — sans alourdir votre site avec des widgets lents.",
    propItems: [
      { h3: 'Propriétés en vedette et ventes récentes', p: "Présentez vos mandats phares avec photos optimisées WebP, points forts clés et lien direct vers la fiche officielle de votre agence ou portail d'inscription." },
      { h3: 'Pages dédiées par service immobilier', p: "Achat résidentiel, vente de propriété, investissement ou accompagnement de premiers acheteurs : chaque service peut avoir sa propre page claire." },
      { h3: 'Transparence sur MLS / IDX', p: "Notre forfait standard n'inclut pas de flux automatique MLS/IDX : nous privilégions une présentation rapide, élégante et orientée vers la prise de contact directe." }
    ],
    credEyebrow: 'Confiance & preuve sociale',
    credH2: 'Renforcer sa crédibilité avec des témoignages et des vidéos',
    credIntro: `En immobilier, la confiance déclenche le rendez-vous. Nous intégrons proprement vos vrais avis et vos capsules vidéo pour humaniser votre approche — dans l'esprit des plateformes présentées dans <a href="${links.clients}" class="ind-link">nos réalisations</a>.`,
    credItems: [
      { h3: 'Affichage de vos avis Google réels', p: "Mettez en avant les témoignages authentiques de vos clients directement sur votre page d'accueil et vos pages services." },
      { h3: 'Intégration fluide de vos vidéos', p: "Vidéo de présentation du courtier, visites guidées ou conseils vendeurs/acheteurs intégrés proprement sans ralentir le chargement mobile." },
      { h3: 'Crédibilité mesurable et authentique', p: "Nous n'inventons jamais de fausses statistiques ni de faux avis : votre site met en valeur votre vraie réputation." }
    ],
    seoEyebrow: 'Visibilité organique',
    seoH2: 'Référencement immobilier et visibilité sur Google',
    seoIntro: `Un beau site invisible sur Google limite votre croissance. Nous posons des fondations techniques SEO propres dès le lancement (titres, balises, vitesse mobile, données structurées, Search Console et GA4). Pour accélérer encore votre visibilité, découvrez nos services <a href="${links.marketing}" class="ind-link">SEO & Google Ads</a>.`,
    seoItems: [
      { h3: 'Structure optimisée pour les recherches immobilières', p: "Pages ciblées sur vos services (vente, achat, évaluation) en français et en anglais pour capter des recherches à forte intention." },
      { h3: 'Vitesse mobile et expérience irréprochable', p: "Code léger sans surcharge de plugins, images WebP et chargement rapide lorsque vos prospects vous cherchent sur leur téléphone." },
      { h3: 'Mesure claire des demandes dans GA4', p: "Suivi des formulaires envoyés, clics sur votre numéro et réservations de rendez-vous pour mesurer concrètement votre retour." }
    ],
    aiEyebrow: 'Option IA 24/7',
    aiH2: 'Qualification des prospects et prise de rendez-vous par IA',
    aiIntro: `Lorsque vous êtes en visite ou en négociation, un prospect attend rarement. Ajoutez en option nos <a href="${links.ai}" class="ind-link">réceptionnistes IA et assistants de réservation</a> pour répondre 24h/24 en français et en anglais et remplir votre calendrier.`,
    costEyebrow: 'Tarifs transparents · CAD',
    costH2: 'Tarifs réels et prestations incluses',
    costIntro: `Des prix fixes en dollars canadiens connus avant le départ, incluant le bilinguisme FR/EN et le SEO de lancement. Consultez les options ci-dessous ou parcourez la <a href="${links.pricing}" class="ind-link">grille complète des tarifs</a>.`,
    ctaBannerTitle: 'Prêt à lancer votre site web immobilier ?',
    ctaBannerText: "Réservez un appel découverte gratuit : nous faisons le point sur votre marque, vos objectifs acheteurs/vendeurs et la structure idéale pour votre site.",
    ctaBannerBtn: 'Réserver un appel découverte'
  } : {
    heroCta: 'Book a Discovery Call',
    whyEyebrow: 'Ownership & Visibility',
    whyH2: 'Why every realtor needs their own website',
    whyIntro: `Most buyers and sellers search your name on Google before trusting you with a major transaction. Clean <strong>real estate agent website design</strong> sets you apart immediately from generic directory listings. Already have an older site? Explore our <a href="${links.redesign}" class="ind-link">website redesign & SEO services</a>.`,
    whyItems: [
      { h3: 'A digital asset you truly own', p: 'Unlike a brokerage profile page or social media account, your domain name, content, and search authority belong to you.' },
      { h3: 'First impressions that match your service', p: 'Professional real estate web design reflects your professionalism, market knowledge, and attention to detail in seconds.' },
      { h3: 'Bilingual English & French included', p: 'Every page is built in both English and French so you can welcome and convert clients in whichever language they prefer.' }
    ],
    brandEyebrow: 'Personal Brand',
    brandH2: 'Build your personal brand independently from your brokerage',
    brandIntro: 'Homeowners and buyers choose an agent they trust first—long before a brokerage logo. <strong>Custom realtor websites</strong> let you build lasting brand recognition that stays with you throughout your career.',
    brandItems: [
      { h3: 'Stand out from look-alike brokerage templates', p: 'Brokerage profile pages make every agent look identical. Your custom site highlights your unique approach, track record, and personality.' },
      { h3: 'Grow your own search authority', p: 'Every guide, video, and shared link strengthens your personal domain instead of sending traffic to a shared third-party portal.' },
      { h3: 'Seamless continuity if you change brokerages', p: 'Your website, web address, and Google presence remain steady even if your brokerage affiliation changes.' }
    ],
    leadEyebrow: 'Realtor Lead Generation',
    leadH2: 'Generate buyer and seller leads consistently',
    leadIntro: `Effective <strong>realtor lead generation</strong> starts with clear paths for both sellers and buyers—turning passive visitors into booked consultations. Learn more about our core <a href="${links.websites}" class="ind-link">small business web design services</a>.`,
    leadItems: [
      { h3: 'Dedicated seller journeys', p: 'Present your marketing strategy clearly and make requesting a home valuation or listing consultation effortless.' },
      { h3: 'Dedicated buyer journeys', p: 'Guide buyers through your process and let them schedule an introductory call in seconds.' },
      { h3: 'One-tap calls & spam-protected forms', p: 'On mobile, prospects can tap to call, request a callback, or book directly without friction.' }
    ],
    propEyebrow: 'Listings & Services',
    propH2: 'Showcase your properties and services',
    propIntro: 'Highlight your featured listings, notable sales, and advisory services with crisp, fast-loading layouts—without slowing your site down with heavy third-party widgets.',
    propItems: [
      { h3: 'Featured listings & recent highlights', p: 'Display priority properties with optimized WebP photography, key highlights, and direct links to your official brokerage listing sheets.' },
      { h3: 'Dedicated service pages', p: 'Residential selling, home buying, investment guidance, or first-time buyers—give each core service its own clear page.' },
      { h3: 'Clear note on MLS / IDX feeds', p: 'Our standard package does not include an automatic MLS/IDX feed; we focus on fast, curated property showcases and direct links to your official listings so the site stays fast and conversion-focused.' }
    ],
    credEyebrow: 'Trust & Social Proof',
    credH2: 'Build credibility with testimonials and videos',
    credIntro: `In real estate, trust wins the consultation. We showcase your real reviews and video content cleanly—matching the quality of the builds in <a href="${links.clients}" class="ind-link">our client work</a>.`,
    credItems: [
      { h3: 'Real Google reviews displayed cleanly', p: 'Showcase authentic past-client reviews right where prospective sellers and buyers make their decision.' },
      { h3: 'Fast, polished video embeds', p: 'Feature agent introductions, property tours, or market insights cleanly without hurting mobile page speed.' },
      { h3: 'Authentic positioning—zero fabricated claims', p: 'We never invent fake statistics or client counts; your site highlights your genuine reputation.' }
    ],
    seoEyebrow: 'Search Visibility',
    seoH2: 'Real estate SEO and Google visibility',
    seoIntro: `Thoughtful <strong>real estate website development</strong> builds clean technical SEO into every page—structured headings, fast mobile speed, JSON-LD markup, Search Console, and GA4. Want to accelerate visibility further? Explore our <a href="${links.marketing}" class="ind-link">SEO & Google Ads services</a>.`,
    seoItems: [
      { h3: 'Structured around buyer & seller searches', p: 'Dedicated English and French pages targeting high-intent selling, buying, and valuation searches.' },
      { h3: 'Fast mobile performance', p: 'Lean custom code and optimized images ensure smooth browsing when prospects look you up on their phone.' },
      { h3: 'Tracked consultations in GA4', p: 'Measure form submissions, phone clicks, and booked consultations clearly without guesswork.' }
    ],
    aiEyebrow: '24/7 AI Option',
    aiH2: 'AI lead qualification and automated appointment booking',
    aiIntro: `When you are in showings or client meetings, prospects rarely wait for a callback. Add our optional <a href="${links.ai}" class="ind-link">AI receptionist & booking assistant</a> to answer bilingual questions 24/7 and book qualified consultations directly onto your calendar.`,
    costEyebrow: 'Transparent CAD Pricing',
    costH2: 'Transparent pricing and included features',
    costIntro: `Fixed prices in Canadian Dollars (CAD) known before we start, with English & French bilingual pages and launch SEO included. Review the options below or visit our full <a href="${links.pricing}" class="ind-link">pricing page</a>.`,
    ctaBannerTitle: 'Ready to launch your real estate website?',
    ctaBannerText: 'Book a free discovery call to review your personal brand, buyer and seller goals, and the best structure for your custom realtor website.',
    ctaBannerBtn: 'Book a Discovery Call'
  };

  const mainHtml = `
    <section class="hero-service ind-hero" style="position:relative;overflow:hidden;padding-top:calc(var(--header-height) + 4.5rem);min-height:78vh;display:flex;align-items:flex-end;padding-bottom:clamp(3rem,8vh,5rem);text-align:left;">
      <video class="hero-video-bg" src="/videos/hero-realtors.mp4" autoplay muted loop playsinline preload="auto" poster="/img/hero-realtors-poster.webp" aria-hidden="true">
        <source src="/videos/hero-realtors.mp4" type="video/mp4">
      </video>
      <div class="hero-video-scrim" aria-hidden="true"></div>
      <div class="container" style="position:relative;z-index:2;flex:0 0 90%;">
        <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${t(ind.hero.tag)}</span>
        <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;max-width:22ch;">${t(ind.hero.h1)}</h1>
        <p style="font-size:var(--body-lg);color:#D4D8E0;max-width:60ch;margin:0 0 2rem;text-shadow:0 2px 14px rgba(0,0,0,0.6);">${t(ind.hero.desc)}</p>
        <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(c.heroCta)}</a>
      </div>
    </section>

    ${renderIndustryMotion(ind, lang, { esc, tr, ICONS, heroSmall: IMG[ind.heroBgPng]?.webpSmall || webpUrl(ind.heroBgPng), without: ['build', 'journey', 'assistant'] })}

    ${renderVisualSection({ eyebrow: c.whyEyebrow, h2: c.whyH2, intro: c.whyIntro, items: [c.whyItems[0], c.brandItems[0], c.whyItems[2]], imagePng: 'feat_web_arch.png', reverse: true, motion: renderVisualMotion('why', lang, 'realtors') })}
    ${renderVisualSection({ eyebrow: c.propEyebrow, h2: c.propH2, intro: c.propIntro, items: [c.propItems[0], c.propItems[1], c.credItems[0]], imagePng: 'feat_service.png', altBg: true, motion: renderVisualMotion('practice', lang, 'realtors') })}
    ${renderVisualSection({ eyebrow: c.leadEyebrow, h2: c.leadH2, intro: c.leadIntro, items: c.leadItems, imagePng: 'feat_conversion.png', reverse: true, motion: renderVisualMotion('booking', lang, 'realtors') })}
    ${renderVisualSection({ eyebrow: c.seoEyebrow, h2: c.seoH2, intro: c.seoIntro, items: c.seoItems, imagePng: 'feat_web_seo.png', altBg: true, motion: renderVisualMotion('seo', lang, 'realtors') })}
    ${renderVisualSection({ eyebrow: c.aiEyebrow, h2: c.aiH2, intro: c.aiIntro, items: [
      { h3: isFr ? 'Qualification 24h/24 acheteurs & vendeurs' : '24/7 buyer & seller qualification', p: isFr ? "Répond instantanément en français et en anglais lorsque vous êtes en visite ou en négociation." : 'Responds immediately in English and French while you are in showings or negotiations.' },
      { h3: isFr ? 'Prise de rendez-vous sur votre agenda' : 'Direct calendar booking', p: isFr ? "Propose uniquement les plages que vous ouvrez pour les appels d'évaluation ou de découverte." : 'Offers only the time slots you open for listing consultations or buyer calls.' },
      { h3: isFr ? 'Transparence sur MLS / IDX' : 'Clear note on MLS / IDX', p: c.propItems[2].p }
    ], imagePng: 'feat_ai_concierge.png', reverse: true, motion: renderVisualMotion('ai', lang, 'realtors') })}

    <section class="of-section ind-alt" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(c.costEyebrow)}</span>
          <h2>${esc(c.costH2)}</h2>
          <p>${c.costIntro}</p>
        </div>
        <div data-offer="${ind.offerKeys.join(' ')}">${renderOfferCards(ind.offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section" id="faq">
      <div class="container ind-faq">
        <div class="ind-head">
          <span class="uppercase text-gold">FAQ</span>
          <h2>${isFr ? 'Questions fréquentes' : 'Frequently Asked Questions'}</h2>
        </div>
        ${ind.faq.map((f, n) => `
        <details${n ? '' : ' open'}>
          <summary>${t(f.q)}</summary>
          <p>${t(f.a)}</p>
        </details>`).join('')}
      </div>
    </section>

    ${renderContactSection(lang, { callback: `${isFr ? 'Rappel' : 'Callback'} – ${tr(ind.name, lang)}` })}
    ${renderRelatedServices('websites', lang)}
    <a href="/rdv?lang=${lang}" class="ind-sticky" data-sticky>${ICONS.calendar} ${esc(c.heroCta)}</a>`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: tr(ind.hero.tag, lang),
      serviceType: isFr
        ? 'Site web courtier immobilier, création site web immobilier, site internet agent immobilier'
        : 'Real estate agent website design, real estate web design, custom realtor websites and realtor lead generation',
      description: tr(ind.description, lang),
      audience: { '@type': 'BusinessAudience', name: tr(ind.name, lang) },
      provider: { '@id': `${BASE_URL}/#organization` },
      url: `${BASE_URL}${ROUTES[routeKey][lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: ind.faq.map(f => ({
        '@type': 'Question',
        name: tr(f.q, lang),
        acceptedAnswer: { '@type': 'Answer', text: tr(f.a, lang) }
      }))
    }
  ];

  return renderLayout({
    routeKey,
    lang,
    title: tr(ind.title, lang),
    description: tr(ind.description, lang),
    ogImagePng: ind.heroBgPng,
    preloadImg: '/img/hero-realtors-poster.webp',
    needsOfferJs: true,
    extraHead: `<style>${VISUAL_MOTION_CSS.replace(/\n/g, '')}</style><script src="/industry-motion.js?v=6" defer></script>`,
    schemas,
    mainHtml
  });
}

function buildLawFirmsPage(ind, lang) {
  const isFr = lang === 'fr';
  const routeKey = `ind_${ind.key}`;
  const t = (o) => esc(tr(o, lang));
  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: isFr ? 'Conception de site web' : 'Website Design', url: ROUTES.websites[lang] },
    { name: tr(ind.name, lang) }
  ];
  const links = {
    websites: ROUTES.websites[lang],
    redesign: ROUTES.seoGrowth[lang],
    marketing: ROUTES.marketing[lang],
    ai: ROUTES.ai[lang],
    clients: ROUTES.clients[lang],
    pricing: ROUTES.pricing[lang]
  };

  const c = isFr ? {
    heroCta: 'Réserver un appel découverte',
    whyEyebrow: 'Crédibilité & autorité',
    whyH2: "Pourquoi un cabinet d'avocats a besoin d'un site professionnel",
    whyIntro: `Avant d'appeler un avocat, un client potentiel vérifie votre sérieux en ligne. Un <strong>site web cabinet d'avocats</strong> sobre, rapide et bilingue reflète immédiatement la rigueur de votre pratique. Vous avez déjà un site vieillissant ? Consultez notre page <a href="${links.redesign}" class="ind-link">refonte de site web & SEO</a>.`,
    whyItems: [
      { h3: 'Une image sobre et rassurante', p: "Un design épuré, lisible et sans surcharge visuelle inspire confiance aux particuliers comme aux dirigeants d'entreprise." },
      { h3: 'Lisibilité irréprochable sur mobile', p: "De nombreuses recherches juridiques commencent sur téléphone : vos spécialisations et vos coordonnées restent accessibles en un geste." },
      { h3: 'Bilinguisme français et anglais inclus', p: "Chaque page dispose de sa version française et anglaise indépendante pour accueillir votre clientèle dans la langue de son choix." }
    ],
    archEyebrow: 'Architecture & équipe',
    archH2: 'Mettre en valeur vos avocats et chaque domaine juridique',
    archIntro: `Regrouper tous vos services sur une seule page dilue votre message. Votre <strong>site web avocat</strong> associe des fiches d'avocats structurées à une page dédiée par domaine de pratique — dans le respect des standards visibles sur <a href="${links.clients}" class="ind-link">nos réalisations</a> et notre offre de <a href="${links.websites}" class="ind-link">conception de sites web</a>.`,
    archItems: [
      { h3: 'Fiches d’avocats claires et homogènes', p: "Parcours, domaines d'intervention, langues parlées et implications professionnelles présentés avec retenue, sans références inventées." },
      { h3: 'Une page dédiée par domaine de pratique', p: "Droit des affaires, litige civil, droit familial, immobilier ou travail : chaque spécialisation dispose de sa propre structure claire et évolutive." },
      { h3: 'Cadre pédagogique sans conseil juridique en ligne', p: "Expliquez les types de dossiers traités et le déroulement d'une première rencontre tout en posant des limites claires." }
    ],
    intakeEyebrow: 'Consultations & rendez-vous',
    intakeH2: 'Transformer les visiteurs en demandes de consultation',
    intakeIntro: "Une <strong>création site internet avocat</strong> efficace guide le visiteur sans agressivité commerciale : elle réduit les allers-retours par courriel et encadre proprement la prise de contact.",
    intakeItems: [
      { h3: 'Parcours sobres vers la prise de contact', p: "Appel direct, formulaire de demande structuré ou prise de rendez-vous connectée à votre Google Agenda selon les plages autorisées." },
      { h3: 'Pré-qualification respectueuse et anti-pourriel', p: "Le visiteur indique ses coordonnées et son domaine général sans transmettre de faits sensibles, avec filtrage anti-bot (honeypot et validation serveur)." },
      { h3: 'Confirmation claire des prochaines étapes', p: "Le prospect reçoit une confirmation immédiate avec les délais habituels de retour du cabinet." }
    ],
    seoEyebrow: 'Visibilité sur Google',
    seoH2: 'Développer le référencement naturel de votre cabinet',
    seoIntro: `Le <strong>référencement avocat</strong> et le <strong>marketing numérique juridique</strong> reposent sur un site rapide, un HTML sémantique propre et des données structurées JSON-LD. Pour accélérer votre acquisition, explorez nos services <a href="${links.marketing}" class="ind-link">SEO & Google Ads</a>.`,
    seoItems: [
      { h3: 'Fondations SEO techniques dès le lancement', p: "Code léger sans thèmes lourds, images WebP, sitemap XML, balises canonical et hreflang réciproques." },
      { h3: 'Aligné sur les recherches réelles des clients', p: "Contenus structurés autour des termes employés par les particuliers et entreprises qui recherchent un avocat." },
      { h3: 'Suivi transparent dans Search Console et GA4', p: "Nous ne promettons jamais un rang garanti sur Google : nous bâtissons des fondations durables dont les demandes et appels sont mesurés clairement." }
    ],
    aiEyebrow: 'Accueil téléphonique IA (option)',
    aiH2: "Automatiser l'accueil téléphonique avec une réceptionniste IA",
    aiIntro: `Pendant vos audiences, rédactions ou rencontres clients, notre option de <a href="${links.ai}" class="ind-link">réceptionniste IA bilingue</a> assure un accueil courtois 24h/24 — <strong>strictement limité à l'administratif et sans jamais fournir de conseil juridique</strong>.`,
    aiItems: [
      { h3: 'Accueil administratif uniquement', p: "L'assistant répond uniquement à partir des informations validées par le cabinet (horaires, domaines traités, modalités de consultation) et ne donne jamais d'avis juridique." },
      { h3: 'Collecte structurée des coordonnées', p: "Nom, numéro, langue préférée et domaine général de la demande sont consignés proprement pour votre équipe." },
      { h3: 'Prise de rendez-vous encadrée', p: "Avec le module de réservation en option, l'assistant propose uniquement les créneaux que vous ouvrez pour les appels initiaux." }
    ],
    privEyebrow: 'Sécurité & discrétion',
    privH2: 'Protéger la confidentialité des informations clients',
    privIntro: "La discrétion et la sécurité technique sont essentielles pour tout cabinet. Nous appliquons des pratiques web rigoureuses, chaque cabinet validant ses textes et pratiques selon les règles de son barreau.",
    privItems: [
      { h3: 'Chiffrement HTTPS et en-têtes de sécurité', p: "Communications chiffrées en transit (TLS/HSTS), politiques CSP et protection anti-clickjacking configurées sur le site public." },
      { h3: 'Mentions de non-relation avocat-client', p: "Avis clair sur les formulaires indiquant au visiteur de ne pas transmettre d'informations confidentielles avant l'ouverture officielle d'un mandat." },
      { h3: 'Consentement et contrôle des données', p: "Pages légales dédiées, bandeau de consentement Loi 25 et aucune revente de données — sans prétendre remplacer la validation déontologique du cabinet." }
    ],
    costEyebrow: 'Tarifs transparents · CAD',
    costH2: 'Tarifs réels et prestations incluses',
    costIntro: `Des prix fixes en dollars canadiens connus avant le lancement. Consultez les options ci-dessous ou visitez notre <a href="${links.pricing}" class="ind-link">page complète des tarifs</a>.`
  } : {
    heroCta: 'Book a Discovery Call',
    whyEyebrow: 'Credibility & Authority',
    whyH2: 'Why a law firm needs a professional website',
    whyIntro: `Before calling an attorney, prospective clients evaluate your firm online. Clean, authoritative <strong>website design for lawyers</strong> immediately signals the rigor of your practice. Already have an outdated site? Explore our <a href="${links.redesign}" class="ind-link">website redesign & SEO services</a>.`,
    whyItems: [
      { h3: 'Sober, reassuring visual authority', p: 'A restrained, polished layout free of clutter builds confidence with both individual and corporate clients.' },
      { h3: 'Flawless mobile readability', p: 'Many legal searches start on a phone—your specializations and contact options stay clear and accessible in one tap.' },
      { h3: 'Bilingual English & French included', p: 'Every page includes independent English and French versions so you can serve clients cleanly in either language.' }
    ],
    archEyebrow: 'Team & Practice Architecture',
    archH2: 'Showcase your attorneys and every practice area cleanly',
    archIntro: `Listing every legal service on one generic page dilutes your expertise. Purpose-built <strong>attorney website design</strong> pairs structured lawyer bios with a dedicated page for each practice area—consistent with <a href="${links.clients}" class="ind-link">our client work</a> and core <a href="${links.websites}" class="ind-link">web design services</a>.`,
    archItems: [
      { h3: 'Structured attorney profiles', p: 'Present education, bar admissions, languages spoken, and areas of focus with restraint and zero fabricated claims.' },
      { h3: 'Dedicated page per practice area', p: 'Corporate law, civil litigation, family law, real estate, or employment—each focus gets its own clear, scalable page.' },
      { h3: 'Clear scope without online legal advice', p: 'Explain how initial consultations work and the types of matters you handle while setting proper professional boundaries.' }
    ],
    intakeEyebrow: 'Consultation Intake & Booking',
    intakeH2: 'Turn visitors into structured consultation requests',
    intakeIntro: 'Thoughtful <strong>lawyer lead generation</strong> never feels pushy—it reduces phone tag and gives prospective clients a clear, controlled way to reach your firm.',
    intakeItems: [
      { h3: 'Clear paths to contact or book', p: 'Direct phone calls, concise intake forms, or optional Google Calendar scheduling limited strictly to slots your firm opens.' },
      { h3: 'Respectful, spam-protected intake', p: 'Captures contact details and general matter type without inviting sensitive case facts, backed by honeypot and server anti-spam filtering.' },
      { h3: 'Immediate next-step clarity', p: 'Visitors immediately see confirmation that their inquiry was received along with your firm’s typical response expectations.' }
    ],
    seoEyebrow: 'Google Visibility',
    seoH2: 'Grow your law firm’s visibility on Google',
    seoIntro: `Effective <strong>law firm SEO</strong> and <strong>law firm website development</strong> start with fast code, clean semantic HTML, and valid JSON-LD markup. Want ongoing search acquisition? Explore our <a href="${links.marketing}" class="ind-link">SEO & Google Ads services</a>.`,
    seoItems: [
      { h3: 'Technical SEO built in from launch', p: 'Lean custom code without heavy templates, WebP media, XML sitemap, and reciprocal canonical/hreflang tags.' },
      { h3: 'Aligned with real legal search intent', p: 'Pages written around the plain-language searches prospective clients actually type into Google.' },
      { h3: 'Transparent measurement—no ranking promises', p: 'We never promise guaranteed Google rankings; we build solid foundations tracked transparently in Search Console and GA4.' }
    ],
    aiEyebrow: 'Optional AI Receptionist',
    aiH2: 'Automate phone reception with an AI receptionist',
    aiIntro: `When attorneys are in court, depositions, or client meetings, our optional <a href="${links.ai}" class="ind-link">bilingual AI receptionist</a> answers incoming calls 24/7—<strong>strictly scoped to administrative intake and never providing legal advice</strong>.`,
    aiItems: [
      { h3: 'Administrative intake only—no legal advice', p: 'Grounded strictly in firm-approved information (hours, practice areas, office details, consultation steps). It never evaluates legal merits or offers legal advice.' },
      { h3: 'Clean intake summaries', p: 'Captures caller name, phone number, preferred language, and general area of inquiry for prompt staff follow-up.' },
      { h3: 'Controlled consultation booking', p: 'With the optional booking module, offers only the initial consultation slots your firm approves.' }
    ],
    privEyebrow: 'Privacy & Discretion',
    privH2: 'Protect client information privacy',
    privIntro: 'Discretion and strong web security matter for every legal practice. We implement rigorous technical safeguards while noting that each firm reviews its own content against applicable professional and bar rules.',
    privItems: [
      { h3: 'HTTPS encryption & security headers', p: 'Encrypted transport (TLS/HSTS), Content Security Policy, and clickjacking protection configured on your public site.' },
      { h3: 'Clear no-attorney-client-relationship notices', p: 'Visible intake disclaimers advising visitors not to send sensitive confidential facts prior to a formal engagement.' },
      { h3: 'Privacy controls & legal pages', p: 'Dedicated privacy/terms pages, cookie consent compliance, and zero data resale—without making false guarantees of regulatory compliance.' }
    ],
    costEyebrow: 'Transparent CAD Pricing',
    costH2: 'Transparent pricing and included features',
    costIntro: `Fixed prices in Canadian Dollars (CAD) known before we begin. Review the options below or visit our full <a href="${links.pricing}" class="ind-link">pricing page</a>.`
  };

  const mainHtml = `
    <section class="hero-service ind-hero" style="position:relative;overflow:hidden;padding-top:calc(var(--header-height) + 4.5rem);min-height:78vh;display:flex;align-items:flex-end;padding-bottom:clamp(3rem,8vh,5rem);text-align:left;">
      <video class="hero-video-bg" src="/videos/hero-law-firms.mp4?v=2" autoplay muted loop playsinline preload="auto" poster="/img/hero-law-firms-poster.webp?v=2" aria-hidden="true">
        <source src="/videos/hero-law-firms.mp4?v=2" type="video/mp4">
      </video>
      <div class="hero-video-scrim" aria-hidden="true"></div>
      <div class="container" style="position:relative;z-index:2;flex:0 0 90%;">
        <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${t(ind.hero.tag)}</span>
        <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;max-width:24ch;">${t(ind.hero.h1)}</h1>
        <p style="font-size:var(--body-lg);color:#D4D8E0;max-width:60ch;margin:0 0 2rem;text-shadow:0 2px 14px rgba(0,0,0,0.6);">${t(ind.hero.desc)}</p>
        <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(c.heroCta)}</a>
      </div>
    </section>

    ${renderIndustryMotion(ind, lang, { esc, tr, ICONS, heroSmall: IMG[ind.heroBgPng]?.webpSmall || webpUrl(ind.heroBgPng), without: ['build', 'journey', 'assistant'] })}

    ${renderVisualSection({ eyebrow: c.whyEyebrow, h2: c.whyH2, intro: c.whyIntro, items: c.whyItems, imagePng: 'law_credibility.png', reverse: true, motion: renderVisualMotion('why', lang) })}

    ${renderVisualSection({ eyebrow: c.archEyebrow, h2: c.archH2, intro: c.archIntro, items: c.archItems, imagePng: 'law_practice_areas.png', altBg: true, motion: renderVisualMotion('practice', lang) })}
    ${renderVisualSection({ eyebrow: c.intakeEyebrow, h2: c.intakeH2, intro: c.intakeIntro, items: c.intakeItems, imagePng: 'law_booking.png', reverse: true, motion: renderVisualMotion('booking', lang) })}
    ${renderVisualSection({ eyebrow: c.seoEyebrow, h2: c.seoH2, intro: c.seoIntro, items: c.seoItems, imagePng: 'law_seo.png', altBg: true, motion: renderVisualMotion('seo', lang) })}
    ${renderVisualSection({ eyebrow: c.aiEyebrow, h2: c.aiH2, intro: c.aiIntro, items: c.aiItems, imagePng: 'law_ai_receptionist.png', reverse: true, motion: renderVisualMotion('ai', lang) })}
    ${renderVisualSection({ eyebrow: c.privEyebrow, h2: c.privH2, intro: c.privIntro, items: c.privItems, imagePng: 'law_confidentiality.png', altBg: true, motion: renderVisualMotion('privacy', lang) })}

    <section class="of-section" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(c.costEyebrow)}</span>
          <h2>${esc(c.costH2)}</h2>
          <p>${c.costIntro}</p>
        </div>
        <div data-offer="${ind.offerKeys.join(' ')}">${renderOfferCards(ind.offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section ind-alt" id="faq">
      <div class="container ind-faq">
        <div class="ind-head">
          <span class="uppercase text-gold">FAQ</span>
          <h2>${isFr ? 'Questions fréquentes' : 'Frequently Asked Questions'}</h2>
        </div>
        ${ind.faq.map((f, n) => `
        <details${n ? '' : ' open'}>
          <summary>${t(f.q)}</summary>
          <p>${t(f.a)}</p>
        </details>`).join('')}
      </div>
    </section>

    ${renderContactSection(lang, { callback: `${isFr ? 'Rappel' : 'Callback'} – ${tr(ind.name, lang)}` })}
    ${renderRelatedServices('websites', lang)}
    <a href="/rdv?lang=${lang}" class="ind-sticky" data-sticky>${ICONS.calendar} ${esc(c.heroCta)}</a>`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: tr(ind.hero.tag, lang),
      serviceType: isFr
        ? "Site web avocat, création site internet avocat, site web cabinet d'avocats et référencement avocat"
        : 'Law firm web design, website design for lawyers, attorney website design, legal website design and law firm SEO',
      description: tr(ind.description, lang),
      audience: { '@type': 'BusinessAudience', name: tr(ind.name, lang) },
      provider: { '@id': `${BASE_URL}/#organization` },
      url: `${BASE_URL}${ROUTES[routeKey][lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: ind.faq.map(f => ({
        '@type': 'Question',
        name: tr(f.q, lang),
        acceptedAnswer: { '@type': 'Answer', text: tr(f.a, lang) }
      }))
    }
  ];

  return renderLayout({
    routeKey,
    lang,
    title: tr(ind.title, lang),
    description: tr(ind.description, lang),
    ogImagePng: ind.heroBgPng,
    preloadImg: '/img/hero-law-firms-poster.webp?v=2',
    needsOfferJs: true,
    extraHead: `<style>${VISUAL_MOTION_CSS.replace(/\n/g, '')}</style><script src="/industry-motion.js?v=6" defer></script>`,
    schemas,
    mainHtml
  });
}

function buildDentistsPage(ind, lang) {
  const isFr = lang === 'fr';
  const routeKey = `ind_${ind.key}`;
  const t = (o) => esc(tr(o, lang));
  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: isFr ? 'Conception de site web' : 'Website Design', url: ROUTES.websites[lang] },
    { name: tr(ind.name, lang) }
  ];
  const links = {
    websites: ROUTES.websites[lang],
    redesign: ROUTES.seoGrowth[lang],
    marketing: ROUTES.marketing[lang],
    ai: ROUTES.ai[lang],
    clients: ROUTES.clients[lang],
    pricing: ROUTES.pricing[lang]
  };

  const c = isFr ? {
    heroCta: 'Réserver un appel découverte',
    whyEyebrow: 'Croissance de votre clinique',
    whyH2: 'Pourquoi une clinique dentaire doit investir dans son site web',
    whyIntro: `La plupart des nouveaux patients comparent deux ou trois cliniques sur leur téléphone avant d'appeler. Une <strong>création site web clinique dentaire</strong> moderne, rapide et bilingue rassure immédiatement et transforme ces recherches en rendez-vous. Votre site actuel date ? Découvrez aussi notre <a href="${links.redesign}" class="ind-link">refonte de site web & SEO</a>.`,
    whyItems: [
      { h3: 'Une première impression rassurante et humaine', p: "Un design clair, lumineux et apaisant met en confiance dès les premières secondes — y compris les patients anxieux." },
      { h3: 'Confort de lecture sur mobile', p: "Horaires, numéro de téléphone, adresse et demande de rendez-vous restent accessibles en un toucher sur téléphone." },
      { h3: 'Bilinguisme français et anglais inclus', p: "Chaque page dispose de sa version française et anglaise indépendante pour accueillir toute votre patientèle sans friction." }
    ],
    teamEyebrow: 'Approche humaine',
    teamH2: "Présentation des dentistes, de l'équipe et de la clinique",
    teamIntro: "Les patients choisissent une équipe avec laquelle ils se sentent à l'aise. Votre <strong>site internet cabinet dentaire</strong> met en lumière les personnes derrière les soins.",
    teamItems: [
      { h3: 'Portraits de vos dentistes et hygiénistes', p: "Présentez le parcours, les domaines d'intérêt, les langues parlées et la philosophie de soins de chaque membre de l'équipe." },
      { h3: 'Visite visuelle de votre clinique', p: "Photos optimisées de vos salles et de votre accueil pour démystifier la première visite et instaurer un climat de confiance." },
      { h3: 'Accueil clair pour les nouveaux patients', p: "Expliquez simplement comment se déroule le premier examen et ce qu'il faut prévoir avant la visite." }
    ],
    treatEyebrow: 'Pages de soins dédiées',
    treatH2: 'Pages dédiées aux traitements : implants, orthodontie, blanchiment, urgences dentaires',
    treatIntro: `Un <strong>site web dentiste</strong> structuré par traitement aide vos patients à comprendre leurs options et permet à Google d'associer votre clinique aux recherches précises. Voir aussi notre approche de <a href="${links.websites}" class="ind-link">conception de sites web professionnels</a>.`,
    treatItems: [
      { h3: 'Implants dentaires, couronnes et prothèses', p: "Expliquez les étapes du traitement en langage simple et orientez vers une consultation d'évaluation." },
      { h3: 'Orthodontie, aligneurs et esthétique', p: "Blanchiment, facettes ou aligneurs transparents : chaque soin dispose de sa propre page claire et rassurante." },
      { h3: 'Urgences dentaires et soins préventifs', p: "Rendez la prise en charge des urgences et les examens de routine faciles à trouver en quelques secondes." }
    ],
    seoEyebrow: 'Google & Google Maps',
    seoH2: 'Référencement naturel et visibilité sur Google Maps',
    seoIntro: `Un bon <strong>référencement dentiste</strong> et un <strong>marketing numérique dentaire</strong> solide reposent sur un site rapide, des pages de soins bien structurées et une fiche Google Business Profile complète. Pour aller plus loin, explorez nos services <a href="${links.marketing}" class="ind-link">SEO & Google Ads</a>.`,
    seoItems: [
      { h3: 'Visibilité sur Google Maps et recherche locale', p: "Configuration ou optimisation de votre fiche Google Business Profile reliée au site et à votre prise de rendez-vous." },
      { h3: 'SEO technique intégré dès le lancement', p: "Hiérarchie H1–H3 propre, données structurées JSON-LD, sitemap XML, Search Console et suivi GA4." },
      { h3: 'Aucun classement garanti, des bases durables', p: "Nous ne faisons aucune promesse irréaliste sur l'algorithme Google : nous bâtissons une présence propre et mesurable." }
    ],
    revEyebrow: 'Preuve sociale authentique',
    revH2: 'Présentation des avis patients authentiques',
    revIntro: `Les avis réels d'autres patients jouent un rôle décisif dans le choix d'une clinique. Nous mettons en valeur vos témoignages authentiques sans jamais inventer de références — dans le respect visible sur <a href="${links.clients}" class="ind-link">nos réalisations clients</a>.`,
    revItems: [
      { h3: 'Affichage de vos vrais avis Google', p: "Intégration propre et lisible de vos avis patients sur l'accueil et près des boutons de rendez-vous." },
      { h3: 'Crédibilité transparente', p: "Aucune statistique inventée ni faux témoignage : seule votre véritable réputation est mise de l'avant." },
      { h3: 'Parcours fluide entre avis et rendez-vous', p: "Un visiteur rassuré peut immédiatement réserver sa visite ou appeler votre réception." }
    ],
    bookEyebrow: 'Rendez-vous simplifié',
    bookH2: 'Prise de rendez-vous en ligne',
    bookIntro: "Permettez aux nouveaux patients et aux patients existants de demander un rendez-vous le soir ou la fin de semaine, sans attendre l'ouverture des lignes téléphoniques.",
    bookItems: [
      { h3: 'Connexion à votre outil ou agenda', p: "Intégration de votre lien de réservation actuel ou synchronisation avec vos disponibilités." },
      { h3: 'Formulaire clair et protégé contre le pourriel', p: "Indiquez le motif général (examen, nettoyage, urgence) et les préférences d'horaire sans saisie complexe." },
      { h3: 'Moins d’appels manqués hors heures d’ouverture', p: "Chaque demande arrive proprement à votre équipe dès son ouverture." }
    ],
    aiEyebrow: 'Réceptionniste IA (option)',
    aiH2: 'Réceptionniste IA pour répondre aux appels et demandes administratives',
    aiIntro: `Aux heures de pointe, le téléphone sonne souvent pendant que votre réception accueille des patients sur place. Notre option de <a href="${links.ai}" class="ind-link">réceptionniste IA bilingue</a> répond 24h/24 aux questions administratives — <strong>sans jamais servir d'outil de diagnostic médical</strong>.`,
    aiItems: [
      { h3: 'Accueil administratif uniquement (aucun diagnostic)', p: "L'assistant répond uniquement selon les informations validées par la clinique (horaires, adresse, stationnement, traitements offerts) et ne donne jamais d'avis médical ou clinique." },
      { h3: 'Bilingue français et anglais 24h/24', p: "Accueille chaque appelant ou visiteur web avec courtoisie dans sa langue." },
      { h3: 'Prise de demande de rendez-vous encadrée', p: "Recueille les coordonnées et propose des créneaux ouverts selon vos règles." }
    ],
    adminEyebrow: 'Efficacité & confidentialité',
    adminH2: 'Réduction des tâches administratives répétitives et confidentialité des données patients',
    adminIntro: "Un site bien pensé répond d'avance aux questions récurrentes (horaires, stationnement, premier rendez-vous) tout en protégeant la confidentialité des visiteurs.",
    adminItems: [
      { h3: 'Moins d’appels répétitifs à la réception', p: "Vos patients trouvent immédiatement les réponses pratiques en ligne, libérant votre personnel pour l'accueil en clinique." },
      { h3: 'Protection technique et confidentialité', p: "Chiffrement HTTPS, en-têtes de sécurité, protection anti-pourriel et mention claire invitant à ne pas transmettre de données médicales sensibles par formulaire public." },
      { h3: 'Transparence réglementaire', p: "Nous fournissons des fondations web sécurisées et une politique de confidentialité dédiée ; votre clinique reste responsable de la validation selon sa réglementation sanitaire applicable." }
    ],
    costEyebrow: 'Tarifs transparents · CAD',
    costH2: 'Tarifs réels et prestations incluses',
    costIntro: `Des prix fixes en dollars canadiens connus avant le départ, avec bilinguisme FR/EN et SEO de lancement inclus. Consultez les options ci-dessous ou visitez notre <a href="${links.pricing}" class="ind-link">page complète des tarifs</a>.`,
    ctaBannerTitle: 'Prêt à attirer de nouveaux patients avec votre site web ?',
    ctaBannerText: "Réservez un appel découverte sans engagement : nous faisons le point sur votre clinique, vos soins prioritaires et le plan idéal pour votre site web dentaire.",
    ctaBannerBtn: 'Réserver un appel découverte'
  } : {
    heroCta: 'Book a Discovery Call',
    whyEyebrow: 'Practice Growth',
    whyH2: 'Why a dental clinic should invest in its website',
    whyIntro: `Most new patients compare two or three dental practices on their phone before ever calling. Modern, reassuring <strong>dental practice website design</strong> builds instant confidence and drives <strong>dental patient acquisition</strong>. Already have an older site? See our <a href="${links.redesign}" class="ind-link">website redesign & SEO services</a>.`,
    whyItems: [
      { h3: 'A warm, reassuring first impression', p: 'Clean, modern visual design helps prospective patients—including nervous ones—feel comfortable choosing your clinic.' },
      { h3: 'Effortless mobile browsing', p: 'Hours, tap-to-call phone number, directions, and appointment booking stay clear and easy to reach on any phone.' },
      { h3: 'Bilingual English & French included', p: 'Every page comes in both English and French so patients can explore treatments and book in their preferred language.' }
    ],
    teamEyebrow: 'Human Connection',
    teamH2: 'Showcase your dentists, team, and clinic',
    teamIntro: 'Patients choose a care team they feel comfortable with. Thoughtful <strong>web design for dentists</strong> puts the real people behind your practice front and center.',
    teamItems: [
      { h3: 'Dentist & hygienist profiles', p: 'Introduce your doctors, credentials, languages spoken, and patient-care philosophy in an approachable format.' },
      { h3: 'Real photos of your clinic', p: 'Fast-loading WebP images of your welcoming reception and treatment rooms help take the uncertainty out of a first visit.' },
      { h3: 'Clear new-patient welcome', p: 'Explain what happens at a first exam and how to prepare so booking feels simple and stress-free.' }
    ],
    treatEyebrow: 'Dedicated Treatment Pages',
    treatH2: 'Dedicated pages for treatments: implants, orthodontics, whitening, dental emergencies & more',
    treatIntro: `Structured <strong>dental website development</strong> gives each key treatment its own page so patients understand their options and Google matches your clinic to specific searches. Learn more about our <a href="${links.websites}" class="ind-link">custom web design services</a>.`,
    treatItems: [
      { h3: 'Dental implants, crowns & restorative care', p: 'Explain procedures in plain, reassuring language and guide interested patients toward a consultation.' },
      { h3: 'Orthodontics, aligners & cosmetic dentistry', p: 'Teeth whitening, veneers, and clear aligners each get dedicated space to answer common questions.' },
      { h3: 'Dental emergencies & preventive exams', p: 'Make urgent dental care and routine cleanings effortless to find in seconds.' }
    ],
    seoEyebrow: 'Google & Google Maps',
    seoH2: 'Dental SEO and Google Maps visibility',
    seoIntro: `Strong <strong>dental SEO</strong> combines fast custom code, focused treatment pages, and a well-configured Google Business Profile. Want to accelerate patient acquisition further? Explore our <a href="${links.marketing}" class="ind-link">SEO & Google Ads services</a>.`,
    seoItems: [
      { h3: 'Google Maps & local search alignment', p: 'Google Business Profile setup or optimization linked cleanly to your website and appointment page.' },
      { h3: 'Technical SEO built in from launch', p: 'Clean H1–H3 hierarchy, JSON-LD structured data, XML sitemap, Search Console, and GA4 conversion tracking.' },
      { h3: 'Solid foundations—no ranking promises', p: 'We never promise guaranteed Google rankings; we build durable search foundations measured transparently.' }
    ],
    revEyebrow: 'Authentic Social Proof',
    revH2: 'Showcase authentic patient reviews',
    revIntro: `Real feedback from existing patients is often what tips the decision toward your practice. We present your authentic reviews cleanly without fabricated claims—consistent with <a href="${links.clients}" class="ind-link">our client work</a>.`,
    revItems: [
      { h3: 'Real Google reviews displayed cleanly', p: 'Highlight genuine patient reviews right alongside your treatments and booking buttons.' },
      { h3: 'Honest, credible presentation', p: 'Zero invented statistics or fake testimonials—just your real clinic reputation presented well.' },
      { h3: 'Smooth path from trust to booking', p: 'Reassured visitors can immediately request an exam or call your front desk.' }
    ],
    bookEyebrow: 'Effortless Scheduling',
    bookH2: 'Dental online appointment booking',
    bookIntro: 'Give new and returning patients a simple way to request an appointment on evenings and weekends without waiting for office hours.',
    bookItems: [
      { h3: 'Works with your booking tool or calendar', p: 'Integrate your existing patient booking link or sync with your open consultation slots.' },
      { h3: 'Simple, spam-protected request forms', p: 'Capture visit type (checkup, cleaning, urgent care) and preferred times without friction.' },
      { h3: 'Fewer missed after-hours inquiries', p: 'Every request arrives cleanly organized for your front desk team.' }
    ],
    aiEyebrow: 'Optional AI Receptionist',
    aiH2: 'AI receptionist for phone calls and administrative inquiries',
    aiIntro: `During peak clinic hours, phones ring while your front desk is helping patients in person. Our optional <a href="${links.ai}" class="ind-link">bilingual AI receptionist</a> answers administrative calls 24/7—<strong>never acting as a medical diagnosis tool</strong>.`,
    aiItems: [
      { h3: 'Administrative intake only—never medical diagnosis', p: 'Grounded strictly in clinic-approved info (hours, location, parking, treatments offered, new-patient intake). It never diagnoses symptoms or gives clinical advice.' },
      { h3: 'Bilingual English & French 24/7', p: 'Greets every caller or web visitor warmly in their preferred language.' },
      { h3: 'Guided appointment requests', p: 'Captures contact details and offers open booking slots according to your clinic’s rules.' }
    ],
    adminEyebrow: 'Front-Desk Efficiency & Privacy',
    adminH2: 'Reduce repetitive administrative tasks while respecting patient privacy',
    adminIntro: 'A well-structured dental website answers everyday logistics upfront while protecting visitor privacy with strong technical safeguards.',
    adminItems: [
      { h3: 'Fewer repetitive front-desk calls', p: 'Patients find hours, directions, and first-visit details immediately online, freeing your staff to focus on patients in the clinic.' },
      { h3: 'Technical security & patient privacy notices', p: 'HTTPS encryption, security headers, anti-spam protection, and clear notices advising visitors not to submit sensitive medical details through a public web form.' },
      { h3: 'Clear regulatory responsibility', p: 'We deliver secure web foundations and dedicated privacy pages; your clinic remains responsible for reviewing content against its applicable healthcare and regulatory rules.' }
    ],
    costEyebrow: 'Transparent CAD Pricing',
    costH2: 'Transparent pricing and included features',
    costIntro: `Fixed prices in Canadian Dollars (CAD) known before we start, with English & French bilingual pages and launch SEO included. Review the options below or visit our full <a href="${links.pricing}" class="ind-link">pricing page</a>.`,
    ctaBannerTitle: 'Ready to attract more patients with your dental website?',
    ctaBannerText: 'Book a no-obligation discovery call to review your clinic’s goals, key treatments, and the ideal structure for your new dental website.',
    ctaBannerBtn: 'Book a Discovery Call'
  };

  const mainHtml = `
    <section class="hero-service ind-hero" style="position:relative;overflow:hidden;padding-top:calc(var(--header-height) + 4.5rem);min-height:78vh;display:flex;align-items:flex-end;padding-bottom:clamp(3rem,8vh,5rem);text-align:left;">
      <video class="hero-video-bg" src="/videos/hero-dentists.mp4" autoplay muted loop playsinline preload="auto" poster="/img/hero-dentists-poster.webp" aria-hidden="true">
        <source src="/videos/hero-dentists.mp4" type="video/mp4">
      </video>
      <div class="hero-video-scrim" aria-hidden="true"></div>
      <div class="container" style="position:relative;z-index:2;flex:0 0 90%;">
        <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${t(ind.hero.tag)}</span>
        <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;max-width:24ch;">${t(ind.hero.h1)}</h1>
        <p style="font-size:var(--body-lg);color:#D4D8E0;max-width:60ch;margin:0 0 2rem;text-shadow:0 2px 14px rgba(0,0,0,0.6);">${t(ind.hero.desc)}</p>
        <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(c.heroCta)}</a>
      </div>
    </section>

    ${renderIndustryMotion(ind, lang, { esc, tr, ICONS, heroSmall: IMG[ind.heroBgPng]?.webpSmall || webpUrl(ind.heroBgPng), without: ['build', 'journey', 'assistant'] })}

    ${renderVisualSection({ eyebrow: c.whyEyebrow, h2: c.whyH2, intro: c.whyIntro, items: [c.whyItems[0], c.teamItems[0], c.whyItems[2]], imagePng: 'feat_web_arch.png', reverse: true, motion: renderVisualMotion('why', lang, 'dentists') })}
    ${renderVisualSection({ eyebrow: c.treatEyebrow, h2: c.treatH2, intro: c.treatIntro, items: c.treatItems, imagePng: 'feat_web_seo.png', altBg: true, motion: renderVisualMotion('practice', lang, 'dentists') })}
    ${renderVisualSection({ eyebrow: c.bookEyebrow, h2: c.bookH2, intro: c.bookIntro, items: [c.bookItems[0], c.bookItems[1], c.revItems[0]], imagePng: 'feat_conversion.png', reverse: true, motion: renderVisualMotion('booking', lang, 'dentists') })}
    ${renderVisualSection({ eyebrow: c.seoEyebrow, h2: c.seoH2, intro: c.seoIntro, items: c.seoItems, imagePng: 'feat_marketing_seo.png', altBg: true, motion: renderVisualMotion('seo', lang, 'dentists') })}
    ${renderVisualSection({ eyebrow: c.aiEyebrow, h2: c.aiH2, intro: c.aiIntro, items: c.aiItems, imagePng: 'feat_ai_concierge.png', reverse: true, motion: renderVisualMotion('ai', lang, 'dentists') })}
    ${renderVisualSection({ eyebrow: c.adminEyebrow, h2: c.adminH2, intro: c.adminIntro, items: c.adminItems, imagePng: 'feat_app_security.png', altBg: true, motion: renderVisualMotion('privacy', lang, 'dentists') })}

    <section class="of-section" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(c.costEyebrow)}</span>
          <h2>${esc(c.costH2)}</h2>
          <p>${c.costIntro}</p>
        </div>
        <div data-offer="${ind.offerKeys.join(' ')}">${renderOfferCards(ind.offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section ind-alt" id="faq">
      <div class="container ind-faq">
        <div class="ind-head">
          <span class="uppercase text-gold">FAQ</span>
          <h2>${isFr ? 'Questions fréquentes' : 'Frequently Asked Questions'}</h2>
        </div>
        ${ind.faq.map((f, n) => `
        <details${n ? '' : ' open'}>
          <summary>${t(f.q)}</summary>
          <p>${t(f.a)}</p>
        </details>`).join('')}
      </div>
    </section>

    ${renderContactSection(lang, { callback: `${isFr ? 'Rappel' : 'Callback'} – ${tr(ind.name, lang)}` })}
    ${renderRelatedServices('websites', lang)}
    <a href="/rdv?lang=${lang}" class="ind-sticky" data-sticky>${ICONS.calendar} ${esc(c.heroCta)}</a>`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: tr(ind.hero.tag, lang),
      serviceType: isFr
        ? 'Site web dentiste, création site web clinique dentaire, site internet cabinet dentaire et référencement dentiste'
        : 'Dental website design services, web design for dentists, dental practice website design, dental SEO and online appointment booking',
      description: tr(ind.description, lang),
      audience: { '@type': 'BusinessAudience', name: tr(ind.name, lang) },
      provider: { '@id': `${BASE_URL}/#organization` },
      url: `${BASE_URL}${ROUTES[routeKey][lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: ind.faq.map(f => ({
        '@type': 'Question',
        name: tr(f.q, lang),
        acceptedAnswer: { '@type': 'Answer', text: tr(f.a, lang) }
      }))
    }
  ];

  return renderLayout({
    routeKey,
    lang,
    title: tr(ind.title, lang),
    description: tr(ind.description, lang),
    ogImagePng: ind.heroBgPng,
    preloadImg: '/img/hero-dentists-poster.webp',
    needsOfferJs: true,
    extraHead: `<style>${VISUAL_MOTION_CSS.replace(/\n/g, '')}</style><script src="/industry-motion.js?v=6" defer></script>`,
    schemas,
    mainHtml
  });
}

function buildModernIndustryPage(ind, lang) {
  const isFr = lang === 'fr';
  const routeKey = `ind_${ind.key}`;
  const t = (o) => esc(tr(o, lang));
  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: isFr ? 'Conception de site web' : 'Website Design', url: ROUTES.websites[lang] },
    { name: tr(ind.name, lang) }
  ];
  const links = {
    websites: ROUTES.websites[lang],
    redesign: ROUTES.seoGrowth[lang],
    marketing: ROUTES.marketing[lang],
    ai: ROUTES.ai[lang],
    clients: ROUTES.clients[lang],
    pricing: ROUTES.pricing[lang]
  };

  const COPY = {
    medspas: isFr ? {
      why: { ey: 'Image & crédibilité', h2: 'Pourquoi votre clinique médico-esthétique mérite un site sur mesure', intro: `Vos clients comparent l'esthétique et le sérieux de votre site avant même de réserver une consultation. Un site rapide et bilingue reflète immédiatement la qualité de vos soins. Vous avez déjà un site daté ? Voyez notre <a href="${links.redesign}" class="ind-link">refonte de site web & SEO</a>.`, items: [
        { h3: 'Positionnement haut de gamme', p: "Design épuré, typographie soignée et visuels nets qui rassurent dès la première seconde." },
        { h3: 'Présentation de votre équipe', p: "Mettez en valeur les qualifications, formations et l'approche humaine de vos praticiens." },
        { h3: 'Bilinguisme français et anglais inclus', p: "Chaque page existe dans les deux langues pour accueillir toute votre clientèle." }
      ] },
      prac: { ey: 'Pages par traitement', h2: 'Une page dédiée pour chaque soin esthétique', intro: `Injections, laser, soins du visage ou rajeunissement : structurer chaque soin sur sa propre page clarifie vos services et renforce votre pertinence sur Google. Voir aussi notre offre <a href="${links.websites}" class="ind-link">conception de sites web</a>.`, items: [
        { h3: 'Explications claires et rassurantes', p: "Présentez le déroulement de la consultation, la préparation et les questions fréquentes." },
        { h3: 'Vrais avis Google intégrés', p: `Mettez en valeur votre réputation authentique sans jamais inventer de références — comme dans <a href="${links.clients}" class="ind-link">nos réalisations</a>.`, rawP: true },
        { h3: 'Évolutif selon vos nouveaux soins', p: "Ajoutez facilement de nouvelles technologies ou prestations au fil de votre croissance." }
      ] },
      book: { ey: 'Réservation & conversion', h2: 'Transformer vos visiteurs en consultations réservées', intro: "Permettez à vos clients de demander un rendez-vous le soir ou la fin de semaine en quelques secondes sur mobile.", items: [
        { h3: 'Connexion à votre outil de réservation', p: "Lien fluide vers votre portail actuel (Jane, Boulevard, Fresha) ou votre agenda." },
        { h3: 'Formulaires rapides et anti-pourriel', p: "Protection anti-bot intégrée pour ne recevoir que de vraies demandes de consultation." },
        { h3: 'Confirmation immédiate', p: "Le client sait immédiatement que sa demande a bien été transmise à votre clinique." }
      ] },
      seo: { ey: 'Visibilité sur Google', h2: 'Référencement local et visibilité Google Maps', intro: `Attirez les clients qui recherchent activement vos soins sur Google grâce à des fondations techniques propres et rapides. Pour accélérer davantage, explorez nos services <a href="${links.marketing}" class="ind-link">SEO & Google Ads</a>.`, items: [
        { h3: 'SEO technique dès le lancement', p: "Code léger, images WebP, balises canonical/hreflang, sitemap XML et données JSON-LD." },
        { h3: 'Aligné sur Google Maps', p: "Optimisation de votre fiche Google Business Profile reliée directement à votre prise de rendez-vous." },
        { h3: 'Suivi transparent dans Search Console et GA4', p: "Aucune promesse irréaliste de classement : des fondations durables mesurées clairement." }
      ] },
      ai: { ey: 'Accueil IA 24/7 (option)', h2: 'Réceptionniste IA pour l’accueil administratif et les rendez-vous', intro: `Pendant que votre équipe est en salle de traitement, notre option de <a href="${links.ai}" class="ind-link">réceptionniste IA bilingue</a> répond 24h/24 — <strong>strictement pour l'administratif et sans jamais donner de conseil médical</strong>.`, items: [
        { h3: 'Administratif uniquement (aucun avis médical)', p: "Répond uniquement selon vos informations approuvées (horaires, adresse, soins offerts) sans diagnostic." },
        { h3: 'Collecte propre des demandes', p: "Enregistre le soin souhaité, les coordonnées et la langue préférée pour votre réception." },
        { h3: 'Prise de rendez-vous encadrée', p: "Propose uniquement les créneaux de consultation que vous ouvrez." }
      ] },
      priv: { ey: 'Confidentialité & sécurité', h2: 'Sécurité technique et respect de la vie privée', intro: "Nous configurons des protections web rigoureuses tout en rappelant que chaque clinique valide ses textes selon ses obligations réglementaires.", items: [
        { h3: 'HTTPS, HSTS et en-têtes de sécurité', p: "Chiffrement complet en transit et protection anti-clickjacking sur tout le site." },
        { h3: 'Formulaires sans données médicales sensibles', p: "Mentions claires invitant le visiteur à ne pas transmettre de dossier médical via un formulaire public." },
        { h3: 'Pages légales et consentement Loi 25', p: "Politique de confidentialité dédiée et bandeau de consentement des témoins." }
      ] }
    } : {
      why: { ey: 'Brand & Credibility', h2: 'Why your medspa deserves a bespoke, high-converting website', intro: `Aesthetic clients judge your clinical standards by the polish of your website before ever booking. A fast, bilingual site elevates trust instantly. Have an older site? See our <a href="${links.redesign}" class="ind-link">website redesign & SEO services</a>.`, items: [
        { h3: 'Refined, luxury presentation', p: 'Clean typography, calm spacing, and sharp visuals that match the caliber of your clinic.' },
        { h3: 'Practitioner & clinic showcase', p: 'Introduce your injectors, clinicians, credentials, and philosophy with warmth and restraint.' },
        { h3: 'Bilingual English & French included', p: 'Independent English and French pages included so every client books comfortably.' }
      ] },
      prac: { ey: 'Dedicated Treatment Pages', h2: 'Create a dedicated page for every aesthetic treatment', intro: `Injectables, laser treatments, medical facials, or skin rejuvenation: giving each service its own page builds clarity and Google visibility. Explore our core <a href="${links.websites}" class="ind-link">web design services</a>.`, items: [
        { h3: 'Clear consultation expectations', p: 'Explain what to expect at a consultation and answer common logistics upfront.' },
        { h3: 'Authentic Google reviews', p: `Highlight genuine client feedback without fabricated claims—matching <a href="${links.clients}" class="ind-link">our client work</a>.`, rawP: true },
        { h3: 'Scales with new treatments', p: 'Easily add new devices, services, or practitioner profiles as your clinic expands.' }
      ] },
      book: { ey: 'Online Booking & Intake', h2: 'Turn mobile visitors into booked consultations', intro: 'Let prospective clients request or schedule a consultation on evenings and weekends without friction.', items: [
        { h3: 'Connects to your booking platform', p: 'Seamless links to Jane App, Boulevard, Fresha, or your preferred scheduling calendar.' },
        { h3: 'Spam-protected intake forms', p: 'Honeypot and server-side anti-spam keep your front desk focused on genuine clients.' },
        { h3: 'Instant confirmation clarity', p: 'Visitors immediately know their request was received and when to expect a reply.' }
      ] },
      seo: { ey: 'Google & Local Visibility', h2: 'MedSpa SEO and Google Maps visibility', intro: `Reach clients actively searching for your treatments with fast code and clean technical SEO. Want ongoing growth? See our <a href="${links.marketing}" class="ind-link">SEO & Google Ads services</a>.`, items: [
        { h3: 'Technical SEO built in from launch', p: 'Lean custom HTML, WebP media, XML sitemap, JSON-LD markup, and reciprocal hreflang tags.' },
        { h3: 'Google Business Profile alignment', p: 'Clean connection between your Google Maps listing, treatment pages, and booking button.' },
        { h3: 'Transparent Search Console & GA4 tracking', p: 'No ranking promises—just measurable foundations tracking bookings and calls.' }
      ] },
      ai: { ey: 'Optional 24/7 AI Receptionist', h2: 'AI receptionist for administrative calls and consultation booking', intro: `When your team is with clients in treatment rooms, our optional <a href="${links.ai}" class="ind-link">bilingual AI receptionist</a> answers 24/7—<strong>strictly administrative and never giving medical advice</strong>.`, items: [
        { h3: 'Administrative intake only—no medical advice', p: 'Answers strictly from clinic-approved info (hours, location, listed treatments) and never diagnoses.' },
        { h3: 'Organized inquiry summaries', p: 'Captures name, phone, preferred language, and treatment of interest for your front desk.' },
        { h3: 'Controlled consultation scheduling', p: 'Offers only the consultation time slots your clinic approves.' }
      ] },
      priv: { ey: 'Privacy & Safeguards', h2: 'Technical security and client privacy', intro: 'We implement strong technical web safeguards while noting that each clinic reviews its content against applicable health and regulatory rules.', items: [
        { h3: 'HTTPS encryption & security headers', p: 'TLS/HSTS encryption, Content Security Policy, and clickjacking protection configured by default.' },
        { h3: 'Clear intake privacy notices', p: 'Visible guidance reminding visitors not to send sensitive medical details via a public form.' },
        { h3: 'Dedicated legal & cookie controls', p: 'Privacy policy pages and opt-in cookie consent without false regulatory guarantees.' }
      ] }
    },
    accountants: isFr ? {
      why: { ey: 'Crédibilité & autorité', h2: 'Pourquoi un cabinet comptable CPA a besoin d’un site professionnel', intro: `Avant de confier sa fiscalité ou sa comptabilité d'entreprise, un dirigeant vérifie votre sérieux en ligne. Un site sobre et bilingue inspire immédiatement confiance. Site actuel vieillissant ? Consultez notre <a href="${links.redesign}" class="ind-link">refonte de site web & SEO</a>.`, items: [
        { h3: 'Image rigoureuse et moderne', p: "Un design clair et sans surcharge qui reflète la précision de votre cabinet CPA." },
        { h3: 'Accès direct au portail client', p: "Vos clients actuels trouvent immédiatement le lien vers leur portail de documents dès le menu." },
        { h3: 'Bilinguisme français et anglais inclus', p: "Des pages indépendantes dans les deux langues pour servir PME et particuliers." }
      ] },
      prac: { ey: 'Services & équipe CPA', h2: 'Structurer vos services comptables et présenter votre équipe', intro: `Fiscalité corporative, tenue de livres, paie, démarrage d'entreprise ou conseil : chaque service mérite sa propre page claire. Voir notre offre <a href="${links.websites}" class="ind-link">conception de sites web</a> et <a href="${links.clients}" class="ind-link">nos réalisations</a>.`, items: [
        { h3: 'Une page par pôle de service', p: "Clarifie votre offre pour les dirigeants de PME et aide Google à associer chaque recherche." },
        { h3: 'Fiches des associés et CPA', p: "Présentez les titres, spécialisations et langues parlées avec sobriété et sans références inventées." },
        { h3: 'Clarté sur les mandats acceptés', p: "Expliquez les types de clients accompagnés pour recevoir des demandes mieux ciblées." }
      ] },
      book: { ey: 'Consultations & période fiscale', h2: 'Encadrer les demandes de consultation et alléger la saison fiscale', intro: "Réduisez les appels répétitifs et les courriels incomplets grâce à un parcours de prise de rendez-vous structuré.", items: [
        { h3: 'Formulaire de pré-qualification PME / particulier', p: "Recueille le type de besoin (société, particulier, paie) sans demander de documents sensibles en public." },
        { h3: 'Intégration de votre agenda', p: "Connexion à votre calendrier selon les plages que vous ouvrez aux nouveaux clients." },
        { h3: 'Protection anti-pourriel intégrée', p: "Honeypot et filtrage serveur pour protéger la boîte de réception du cabinet." }
      ] },
      seo: { ey: 'Visibilité sur Google', h2: 'Référencement naturel pour cabinets comptables', intro: `Un site rapide, structuré en H1–H3 et doté de données JSON-LD propres renforce votre visibilité organique. Pour aller plus loin, voyez nos services <a href="${links.marketing}" class="ind-link">SEO & Google Ads</a>.`, items: [
        { h3: 'Fondations SEO techniques incluses', p: "Code léger sans thèmes lourds, WebP, sitemap XML et balises canonical/hreflang." },
        { h3: 'Ciblage des recherches d’affaires', p: "Pages structurées autour des recherches réelles des entrepreneurs et particuliers." },
        { h3: 'Mesure fiable dans Search Console et GA4', p: "Suivi transparent des demandes et appels, sans jamais promettre un rang garanti." }
      ] },
      ai: { ey: 'Accueil IA 24/7 (option)', h2: 'Réceptionniste IA pour gérer les appels en haute saison fiscale', intro: `Pendant les mois les plus chargés, notre option de <a href="${links.ai}" class="ind-link">réceptionniste IA bilingue</a> répond aux appels administratifs 24h/24 — <strong>sans jamais donner de conseil fiscal ou comptable</strong>.`, items: [
        { h3: 'Accueil administratif uniquement', p: "Répond uniquement selon les informations validées par le cabinet (horaires, services, modalités d'envoi de documents)." },
        { h3: 'Résumés d’appels propres', p: "Consigne nom, téléphone, langue et type de besoin pour un rappel rapide de votre équipe." },
        { h3: 'Prise de rendez-vous encadrée', p: "Propose uniquement les créneaux autorisés pour les rencontres initiales." }
      ] },
      priv: { ey: 'Sécurité & discrétion', h2: 'Protéger la confidentialité des échanges', intro: "La confidentialité financière est primordiale. Nous appliquons des standards web rigoureux tout en laissant chaque cabinet valider ses textes selon les règles de son ordre professionnel.", items: [
        { h3: 'Chiffrement HTTPS et en-têtes de sécurité', p: "TLS/HSTS, CSP et protection anti-clickjacking sur tout le site public." },
        { h3: 'Mentions claires sur les formulaires', p: "Rappel visible de ne pas transmettre de NAS ou états financiers par formulaire public." },
        { h3: 'Consentement Loi 25 et pages légales', p: "Politique de confidentialité dédiée et gestion transparente des cookies." }
      ] }
    } : {
      why: { ey: 'Authority & Trust', h2: 'Why an accounting & CPA firm needs a modern website', intro: `Before entrusting corporate taxes or bookkeeping to a CPA, business owners evaluate your firm online. A crisp, bilingual website signals rigor immediately. Outdated site? See our <a href="${links.redesign}" class="ind-link">website redesign & SEO services</a>.`, items: [
        { h3: 'Sober, authoritative design', p: 'Clean, clutter-free layout that reflects the precision of your accounting practice.' },
        { h3: 'Direct client-portal access', p: 'Existing clients find your secure document portal immediately from the top navigation.' },
        { h3: 'Bilingual English & French included', p: 'Independent English and French pages built to serve both corporate and individual clients.' }
      ] },
      prac: { ey: 'Services & CPA Team', h2: 'Structure your accounting services and showcase your CPAs', intro: `Corporate tax, bookkeeping, payroll, or advisory—dedicated pages help business owners understand your scope right away. Explore our <a href="${links.websites}" class="ind-link">web design services</a> and <a href="${links.clients}" class="ind-link">client work</a>.`, items: [
        { h3: 'One clear page per service', p: 'Helps Google match specific business accounting searches to the right service page.' },
        { h3: 'Structured partner & CPA profiles', p: 'Present designations, specializations, and languages spoken cleanly without fabricated claims.' },
        { h3: 'Clear ideal-client positioning', p: 'Clarify the types of businesses and mandates you serve to attract better-fit inquiries.' }
      ] },
      book: { ey: 'Intake & Tax Season', h2: 'Streamline consultation requests and reduce tax-season overload', intro: 'Cut down on incomplete emails and phone tag with structured intake and controlled scheduling.', items: [
        { h3: 'Structured business vs. personal intake', p: 'Captures service type and contact details cleanly without inviting sensitive financial attachments.' },
        { h3: 'Calendar scheduling integration', p: 'Connects to your calendar using only the consultation slots your firm opens.' },
        { h3: 'Spam-protected forms', p: 'Built-in honeypot and server filtering keep your inbox clean.' }
      ] },
      seo: { ey: 'Google Visibility', h2: 'Accounting & CPA firm SEO foundations', intro: `Fast custom code, clean heading hierarchy, and valid JSON-LD strengthen organic visibility. Want ongoing growth? See our <a href="${links.marketing}" class="ind-link">SEO & Google Ads services</a>.`, items: [
        { h3: 'Technical SEO from launch', p: 'Lightweight HTML, WebP media, XML sitemap, and reciprocal canonical/hreflang tags.' },
        { h3: 'Aligned with business search intent', p: 'Pages written around what entrepreneurs and individuals actually search on Google.' },
        { h3: 'Transparent Search Console & GA4 tracking', p: 'Clear reporting on inquiries and calls—never promising guaranteed Google rankings.' }
      ] },
      ai: { ey: 'Optional 24/7 AI Receptionist', h2: 'AI receptionist for peak tax-season phone calls', intro: `During busy filing months, our optional <a href="${links.ai}" class="ind-link">bilingual AI receptionist</a> handles administrative intake 24/7—<strong>never providing tax or accounting advice</strong>.`, items: [
        { h3: 'Administrative intake only—no tax advice', p: 'Answers strictly from firm-approved logistics (hours, services, document-drop steps).' },
        { h3: 'Structured call summaries', p: 'Logs caller name, phone, language, and service area for prompt follow-up.' },
        { h3: 'Controlled consultation booking', p: 'Offers only the introductory time slots your firm approves.' }
      ] },
      priv: { ey: 'Privacy & Discretion', h2: 'Protect client confidentiality online', intro: 'Financial discretion matters. We configure rigorous web security safeguards while each firm validates content against its professional CPA rules.', items: [
        { h3: 'HTTPS encryption & security headers', p: 'TLS/HSTS, Content Security Policy, and clickjacking protection configured by default.' },
        { h3: 'Clear intake privacy disclaimers', p: 'Visible reminders not to send SINs, tax returns, or sensitive files through public forms.' },
        { h3: 'Privacy pages & cookie consent', p: 'Dedicated legal pages and opt-in consent without false compliance guarantees.' }
      ] }
    },
    contractors: isFr ? {
      why: { ey: 'Crédibilité & chantiers', h2: 'Pourquoi un entrepreneur général a besoin d’un site web solide', intro: `Pour des projets de rénovation à plusieurs dizaines de milliers de dollars, les propriétaires vérifient toujours votre site avant de demander une soumission. Vous avez déjà un ancien site ? Voir notre <a href="${links.redesign}" class="ind-link">refonte de site web & SEO</a>.`, items: [
        { h3: 'À la hauteur de la qualité de vos travaux', p: "Un site net, rapide et professionnel inspire immédiatement confiance sur vos soumissions." },
        { h3: 'Parfait sur téléphone', p: "Vos réalisations, licences et numéro de téléphone s'affichent instantanément sur mobile." },
        { h3: 'Bilinguisme français et anglais inclus', p: "Chaque page existe en français et en anglais sans frais cachés." }
      ] },
      prac: { ey: 'Services & réalisations', h2: 'Présenter vos spécialités et vos projets en haute qualité', intro: `Cuisines, salles de bain, agrandissements ou rénovation commerciale : chaque type de chantier dispose de sa propre page claire et rapide. Voir notre offre <a href="${links.websites}" class="ind-link">conception de sites web</a> et <a href="${links.clients}" class="ind-link">nos réalisations</a>.`, items: [
        { h3: 'Galeries photos rapides en WebP', p: "Vos avant/après restent nets et se chargent vite sans ralentir le site sur mobile." },
        { h3: 'Pages dédiées par type de rénovation', p: "Aide les propriétaires à voir votre expertise exacte et renforce votre pertinence sur Google." },
        { h3: 'Licences et vrais avis Google', p: "Affichez vos accréditations et témoignages réels sans jamais inventer de statistiques." }
      ] },
      book: { ey: 'Soumissions qualifiées', h2: 'Capturer des demandes de soumission mieux qualifiées', intro: "Gagnez du temps en recueillant les informations essentielles dès le premier contact.", items: [
        { h3: 'Formulaire de soumission structuré', p: "Type de travaux, secteur, échéancier souhaité et coordonnées en quelques champs clairs." },
        { h3: 'Prise d’appel de découverte en option', p: "Connexion à votre agenda pour planifier les appels d'évaluation selon vos disponibilités." },
        { h3: 'Zéro pourriel dans votre boîte', p: "Protection anti-bot intégrée (honeypot et filtrage serveur)." }
      ] },
      seo: { ey: 'Visibilité locale Google', h2: 'SEO local pour entrepreneurs généraux et rénovateurs', intro: `Attirez les propriétaires qui recherchent un entrepreneur fiable sur Google et Google Maps. Pour accélérer vos demandes, explorez nos services <a href="${links.marketing}" class="ind-link">SEO & Google Ads</a>.`, items: [
        { h3: 'Fondations SEO techniques dès le lancement', p: "Code léger, sitemap XML, données JSON-LD et balises canonical/hreflang." },
        { h3: 'Optimisé pour les recherches de rénovation', p: "Pages ciblées sur vos services clés en français et en anglais." },
        { h3: 'Suivi clair dans Search Console et GA4', p: "Mesure des appels et demandes de soumission, sans promesse irréaliste de classement." }
      ] },
      ai: { ey: 'Option IA sur chantier', h2: 'Ne manquez plus d’appels quand vous êtes sur chantier', intro: `Impossible de répondre au téléphone avec une scie en main ou en rencontre fournisseur. Notre option de <a href="${links.ai}" class="ind-link">réceptionniste IA bilingue</a> répond 24h/24 et consigne chaque projet.`, items: [
        { h3: 'Réponse immédiate 24h/24', p: "Accueille chaque prospect avec courtoisie en français ou en anglais au lieu de la boîte vocale." },
        { h3: 'Résumé structuré du chantier', p: "Note le type de travaux, les coordonnées et le délai souhaité pour votre rappel." },
        { h3: 'Planification d’appel d’évaluation', p: "Peut proposer vos plages libres pour un premier appel de soumission." }
      ] }
    } : {
      why: { ey: 'Craft & Credibility', h2: 'Why a general contractor needs a high-trust website', intro: `Before requesting a major renovation quote, homeowners check your website and past work online. A crisp, bilingual site sets you apart from generic listings. Outdated site? See our <a href="${links.redesign}" class="ind-link">website redesign & SEO services</a>.`, items: [
        { h3: 'Matches the quality of your workmanship', p: 'Clean, modern visual authority helps you win higher-value residential and commercial projects.' },
        { h3: 'Fast on every phone', p: 'Project photos, licensing info, and tap-to-call contact load cleanly on mobile.' },
        { h3: 'Bilingual English & French included', p: 'Independent English and French pages included from launch.' }
      ] },
      prac: { ey: 'Services & Project Galleries', h2: 'Showcase your remodeling services and finished work', intro: `Kitchens, bathrooms, additions, or commercial build-outs—give every core service its own fast-loading page. Explore our <a href="${links.websites}" class="ind-link">web design services</a> and <a href="${links.clients}" class="ind-link">client work</a>.`, items: [
        { h3: 'Sharp WebP project galleries', p: 'Optimized before-and-after photography that looks crisp without slowing down mobile browsing.' },
        { h3: 'Dedicated pages per project type', p: 'Helps homeowners confirm your specialty and helps Google match specific renovation searches.' },
        { h3: 'Licensing & authentic Google reviews', p: 'Present your real credentials and customer reviews with zero fabricated stats.' }
      ] },
      book: { ey: 'Qualified Quote Requests', h2: 'Capture better-qualified renovation inquiries', intro: 'Spend less time chasing vague messages by collecting key project details upfront.', items: [
        { h3: 'Structured estimate forms', p: 'Captures project type, target timeline, and contact details cleanly in under a minute.' },
        { h3: 'Optional estimate-call scheduling', p: 'Connects to your calendar using only the time slots you choose to open.' },
        { h3: 'Spam-protected inbox', p: 'Built-in honeypot and server filtering keep bot spam out of your leads.' }
      ] },
      seo: { ey: 'Local Google Visibility', h2: 'Contractor SEO and Google Maps foundations', intro: `Reach homeowners actively searching for a trusted remodeler on Google. Want faster lead volume? Explore our <a href="${links.marketing}" class="ind-link">SEO & Google Ads services</a>.`, items: [
        { h3: 'Technical SEO built in from launch', p: 'Lean custom code, XML sitemap, JSON-LD markup, and reciprocal canonical/hreflang tags.' },
        { h3: 'Built around real remodeling searches', p: 'Dedicated English and French pages targeting your most profitable project types.' },
        { h3: 'Transparent Search Console & GA4 tracking', p: 'Tracks quote forms and phone clicks clearly—without promising guaranteed rankings.' }
      ] },
      ai: { ey: 'Optional 24/7 AI Receptionist', h2: 'Never miss a project call while you are on a job site', intro: `You can’t answer every call while managing a crew or meeting suppliers. Our optional <a href="${links.ai}" class="ind-link">bilingual AI receptionist</a> answers 24/7 and logs every inquiry.`, items: [
        { h3: 'Instant 24/7 call answering', p: 'Greets every caller professionally in English or French instead of sending them to voicemail.' },
        { h3: 'Clean project intake summary', p: 'Logs project type, location, and callback details so you follow up prepared.' },
        { h3: 'Guided estimate scheduling', p: 'Books discovery calls directly into the time slots you approve.' }
      ] }
    },
    hvac: isFr ? {
      why: { ey: 'Appels & urgences', h2: 'Pourquoi un site rapide fait la différence en chauffage et climatisation', intro: `En pleine canicule ou par grand froid, un client choisit l'entreprise claire, crédible et joignable immédiatement sur son téléphone. Site existant trop lent ? Voyez notre <a href="${links.redesign}" class="ind-link">refonte de site web & SEO</a>.`, items: [
        { h3: 'Appel en un geste sur mobile', p: "Votre numéro, vos services et votre demande de soumission sont visibles immédiatement." },
        { h3: 'Image fiable et certifiée', p: "Certifications, garanties et vrais avis Google rassurent pour une réparation comme pour une installation." },
        { h3: 'Bilinguisme français et anglais inclus', p: "Pages indépendantes en français et en anglais pour capter toute la demande." }
      ] },
      prac: { ey: 'Pages par équipement', h2: 'Des pages dédiées pour thermopompes, climatisation et chauffage', intro: `Séparer vos installations rentables de vos appels de service clarifie votre offre et maximise votre visibilité Google. Découvrez notre <a href="${links.websites}" class="ind-link">conception de sites web</a> et <a href="${links.clients}" class="ind-link">nos réalisations</a>.`, items: [
        { h3: 'Thermopompes et installations résidentielles', p: "Mettez de l'avant vos systèmes performants et facilitez les demandes de soumission." },
        { h3: 'Réparation climatisation, fournaises et entretien', p: "Permettez aux clients en panne de trouver rapidement le bon service et de vous appeler." },
        { h3: 'Vrais avis Google mis en valeur', p: "Votre réputation authentique présentée clairement, sans chiffres inventés." }
      ] },
      book: { ey: 'Soumissions & interventions', h2: 'Simplifier les demandes de soumission et d’évaluation', intro: "Offrez un parcours rapide pour les appels urgents comme pour les projets d'installation.", items: [
        { h3: 'Formulaire clair par type d’équipement', p: "Thermopompe, climatiseur central, fournaise ou entretien : la demande arrive structurée." },
        { h3: 'Prise de rendez-vous d’évaluation en option', p: "Synchronisation avec votre agenda selon les plages que vous ouvrez." },
        { h3: 'Protection anti-pourriel intégrée', p: "Filtrage honeypot et serveur pour ne recevoir que de vrais clients." }
      ] },
      seo: { ey: 'SEO local & Google Maps', h2: 'Visibilité sur Google pour chauffage et climatisation', intro: `Soyez visible lorsque les propriétaires cherchent une thermopompe ou un technicien CVAC. Pour capter les pics saisonniers, explorez nos services <a href="${links.marketing}" class="ind-link">SEO & Google Ads</a>.`, items: [
        { h3: 'SEO technique et vitesse mobile', p: "Code léger, images WebP, sitemap XML, JSON-LD et Google Business Profile aligné." },
        { h3: 'Prêt pour Google Ads saisonniers', p: "Pages rapides et ciblées qui améliorent la conversion de vos campagnes payantes." },
        { h3: 'Suivi transparent dans Search Console et GA4', p: "Mesure précise des clics d'appel et soumissions, sans garantie artificielle de classement." }
      ] },
      ai: { ey: 'Option IA haute saison', h2: 'Réceptionniste IA 24/7 pour les pics de chaleur et de froid', intro: `Quand le téléphone sonne sans arrêt en pleine vague de chaleur ou de froid, notre option de <a href="${links.ai}" class="ind-link">réceptionniste IA bilingue</a> répond à chaque appel pour éviter de perdre des clients.`, items: [
        { h3: 'Aucun appel laissé sur boîte vocale', p: "Répond instantanément en français ou en anglais, même le soir et la fin de semaine." },
        { h3: 'Tri entre urgence et soumission', p: "Consigne le type d'appareil, le niveau d'urgence et les coordonnées pour votre équipe." },
        { h3: 'Rappel ou rendez-vous planifié', p: "Propose automatiquement vos créneaux d'évaluation disponibles." }
      ] }
    } : {
      why: { ey: 'Urgent Calls & Installations', h2: 'Why a fast HVAC website wins more calls and installations', intro: `During a heat wave or cold snap, homeowners call the first credible HVAC company that loads fast on their phone. Outdated site? See our <a href="${links.redesign}" class="ind-link">website redesign & SEO services</a>.`, items: [
        { h3: 'One-tap calling on mobile', p: 'Phone number, core services, and quote request stay front and center without clutter.' },
        { h3: 'Licensed, trustworthy presentation', p: 'Certifications, warranties, and authentic Google reviews build immediate confidence.' },
        { h3: 'Bilingual English & French included', p: 'Independent English and French pages included from launch.' }
      ] },
      prac: { ey: 'Dedicated System Pages', h2: 'Separate pages for heat pumps, AC repair, furnaces, and maintenance', intro: `Giving high-margin installations and urgent repairs their own pages clarifies your offer and strengthens Google visibility. Explore our <a href="${links.websites}" class="ind-link">web design services</a> and <a href="${links.clients}" class="ind-link">client work</a>.`, items: [
        { h3: 'Heat pumps & new installations', p: 'Highlight your flagship systems and make requesting a quote effortless.' },
        { h3: 'AC repair, furnaces & seasonal tune-ups', p: 'Help homeowners with urgent issues reach your dispatch team in seconds.' },
        { h3: 'Real Google reviews displayed cleanly', p: 'Showcase genuine customer feedback with zero fabricated statistics.' }
      ] },
      book: { ey: 'Quotes & Service Calls', h2: 'Streamline quote requests and assessment scheduling', intro: 'Give homeowners a frictionless path whether they need an urgent repair or a new system estimate.', items: [
        { h3: 'Structured equipment intake forms', p: 'Captures system type (heat pump, central AC, furnace, tune-up) and contact info cleanly.' },
        { h3: 'Optional assessment scheduling', p: 'Syncs with your calendar using only the time slots your team approves.' },
        { h3: 'Spam-protected forms', p: 'Built-in honeypot and server filtering keep bot spam out of your dispatch inbox.' }
      ] },
      seo: { ey: 'Local SEO & Google Maps', h2: 'HVAC local SEO and Google Maps visibility', intro: `Get found when homeowners search for heat pump installation or HVAC repair. Want to capture seasonal spikes faster? Explore our <a href="${links.marketing}" class="ind-link">SEO & Google Ads services</a>.`, items: [
        { h3: 'Technical SEO & fast mobile speed', p: 'Lean code, WebP media, XML sitemap, JSON-LD, and Google Business Profile alignment.' },
        { h3: 'Ready for seasonal Google Ads', p: 'Fast, dedicated service pages that help every paid click convert better.' },
        { h3: 'Transparent Search Console & GA4 tracking', p: 'Measures phone clicks and quote submissions clearly—without promising guaranteed rankings.' }
      ] },
      ai: { ey: 'Optional Peak-Season AI', h2: '24/7 AI receptionist for heat waves and cold snaps', intro: `When phones ring nonstop during extreme weather, our optional <a href="${links.ai}" class="ind-link">bilingual AI receptionist</a> answers every call immediately so prospects don’t dial your competitor.`, items: [
        { h3: 'Zero calls lost to voicemail', p: 'Answers immediately in English or French on evenings, weekends, and peak days.' },
        { h3: 'Separates urgent repairs from quotes', p: 'Logs system type, urgency, and contact details cleanly for your dispatch team.' },
        { h3: 'Books assessment slots automatically', p: 'Offers open estimate slots directly from your approved schedule.' }
      ] }
    }
  };

  const c = COPY[ind.key];
  const heroCta = isFr ? 'Réserver un appel découverte' : 'Book a Discovery Call';
  const costEyebrow = isFr ? 'Tarifs transparents · CAD' : 'Transparent CAD Pricing';
  const costH2 = isFr ? 'Tarifs réels et prestations incluses' : 'Transparent pricing and included features';
  const costIntro = isFr
    ? `Des prix fixes en dollars canadiens connus avant le départ. Consultez les options ci-dessous ou visitez notre <a href="${links.pricing}" class="ind-link">page complète des tarifs</a>.`
    : `Fixed prices in Canadian Dollars (CAD) known before we start. Review the options below or visit our full <a href="${links.pricing}" class="ind-link">pricing page</a>.`;

  const mainHtml = `
    <section class="hero-service hero-service-bg ind-hero" style="background-image:url('${webpUrl(ind.heroBgPng)}');padding-top:calc(var(--header-height) + 4.5rem);min-height:74vh;display:flex;align-items:flex-end;padding-bottom:clamp(3rem,8vh,5rem);text-align:left;">
      <div class="container" style="flex:0 0 90%;">
        <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${t(ind.hero.tag)}</span>
        <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;max-width:24ch;">${t(ind.hero.h1)}</h1>
        <p style="font-size:var(--body-lg);color:var(--text-muted);max-width:60ch;margin:0 0 2rem;">${t(ind.hero.desc)}</p>
        <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(heroCta)}</a>
      </div>
    </section>

    ${renderIndustryMotion(ind, lang, { esc, tr, ICONS, heroSmall: IMG[ind.heroBgPng]?.webpSmall || webpUrl(ind.heroBgPng), without: ['build', 'journey', 'assistant'] })}

    ${renderVisualSection({ eyebrow: c.why.ey, h2: c.why.h2, intro: c.why.intro, items: c.why.items, imagePng: 'feat_web_arch.png', reverse: true, motion: renderVisualMotion('why', lang, ind.key) })}
    ${renderVisualSection({ eyebrow: c.prac.ey, h2: c.prac.h2, intro: c.prac.intro, items: c.prac.items, imagePng: 'feat_web_seo.png', altBg: true, motion: renderVisualMotion('practice', lang, ind.key) })}
    ${renderVisualSection({ eyebrow: c.book.ey, h2: c.book.h2, intro: c.book.intro, items: c.book.items, imagePng: 'feat_conversion.png', reverse: true, motion: renderVisualMotion('booking', lang, ind.key) })}
    ${renderVisualSection({ eyebrow: c.seo.ey, h2: c.seo.h2, intro: c.seo.intro, items: c.seo.items, imagePng: 'feat_marketing_seo.png', altBg: true, motion: renderVisualMotion('seo', lang, ind.key) })}
    ${renderVisualSection({ eyebrow: c.ai.ey, h2: c.ai.h2, intro: c.ai.intro, items: c.ai.items, imagePng: 'feat_ai_concierge.png', reverse: true, motion: renderVisualMotion('ai', lang, ind.key) })}
    ${c.priv ? renderVisualSection({ eyebrow: c.priv.ey, h2: c.priv.h2, intro: c.priv.intro, items: c.priv.items, imagePng: 'feat_app_security.png', altBg: true, motion: renderVisualMotion('privacy', lang, ind.key) }) : ''}

    <section class="of-section${c.priv ? '' : ' ind-alt'}" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(costEyebrow)}</span>
          <h2>${esc(costH2)}</h2>
          <p>${costIntro}</p>
        </div>
        <div data-offer="${ind.offerKeys.join(' ')}">${renderOfferCards(ind.offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section${c.priv ? ' ind-alt' : ''}" id="faq">
      <div class="container ind-faq">
        <div class="ind-head">
          <span class="uppercase text-gold">FAQ</span>
          <h2>${isFr ? 'Questions fréquentes' : 'Frequently Asked Questions'}</h2>
        </div>
        ${ind.faq.map((f, n) => `
        <details${n ? '' : ' open'}>
          <summary>${t(f.q)}</summary>
          <p>${t(f.a)}</p>
        </details>`).join('')}
      </div>
    </section>

    ${renderContactSection(lang, { callback: `${isFr ? 'Rappel' : 'Callback'} – ${tr(ind.name, lang)}` })}
    ${renderRelatedServices('websites', lang)}
    <a href="/rdv?lang=${lang}" class="ind-sticky" data-sticky>${ICONS.calendar} ${esc(heroCta)}</a>`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: tr(ind.hero.tag, lang),
      serviceType: isFr ? `Création de site web pour ${tr(ind.name, 'fr').toLowerCase()}` : `Website design for ${tr(ind.name, 'en').toLowerCase()}`,
      description: tr(ind.description, lang),
      audience: { '@type': 'BusinessAudience', name: tr(ind.name, lang) },
      provider: { '@id': `${BASE_URL}/#organization` },
      url: `${BASE_URL}${ROUTES[routeKey][lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: ind.faq.map(f => ({
        '@type': 'Question',
        name: tr(f.q, lang),
        acceptedAnswer: { '@type': 'Answer', text: tr(f.a, lang) }
      }))
    }
  ];

  return renderLayout({
    routeKey,
    lang,
    title: tr(ind.title, lang),
    description: tr(ind.description, lang),
    ogImagePng: ind.heroBgPng,
    preloadImg: webpUrl(ind.heroBgPng),
    needsOfferJs: true,
    extraHead: `<style>${VISUAL_MOTION_CSS.replace(/\n/g, '')}</style><script src="/industry-motion.js?v=6" defer></script>`,
    schemas,
    mainHtml
  });
}

function buildIndustryPage(ind, lang) {
  if (ind.key === 'realtors') return buildRealtorsPage(ind, lang);
  if (ind.key === 'law_firms') return buildLawFirmsPage(ind, lang);
  if (ind.key === 'dentists') return buildDentistsPage(ind, lang);
  if (['medspas', 'accountants', 'contractors', 'hvac'].includes(ind.key)) return buildModernIndustryPage(ind, lang);
  const isFr = lang === 'fr';
  const routeKey = `ind_${ind.key}`;
  const t = (o) => esc(tr(o, lang));

  const mainHtml = `
    <section class="hero-service hero-service-bg ind-hero" style="background-image:url('${webpUrl(ind.heroBgPng)}');padding-top:var(--header-height);min-height:76vh;display:flex;align-items:flex-end;padding-bottom:clamp(3rem,8vh,5rem);text-align:left;">
      <div class="container" style="flex:0 0 90%;">
        <h1 style="font-size:var(--h1);line-height:1.2;margin-bottom:1.5rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;max-width:20ch;">${t(ind.hero.h1)}</h1>
        <p style="font-size:var(--body-lg);color:var(--text-muted);max-width:62ch;margin:0 0 2.5rem;">${t(ind.hero.desc)}</p>
        <a href="/rdv?lang=${lang}" class="btn-primary">${ICONS.calendar} ${isFr ? 'Explorer mes options' : 'Explore my options'}</a>
      </div>
    </section>

    ${renderIndustryMotion(ind, lang, { esc, tr, ICONS, heroSmall: IMG[ind.heroBgPng]?.webpSmall || webpUrl(ind.heroBgPng) })}

    ${renderIndustryDemo(ind, lang)}

    <section class="of-section" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${isFr ? 'Notre offre' : 'Our offer'}</span>
          <h2>${t(ind.offerHead)}</h2>
        </div>
        <div data-offer="${ind.offerKeys.join(' ')}">${renderOfferCards(ind.offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section ind-alt" id="faq">
      <div class="container ind-faq">
        <div class="ind-head">
          <span class="uppercase text-gold">FAQ</span>
          <h2>${isFr ? 'Questions fréquentes' : 'Frequently asked questions'}</h2>
        </div>
        ${ind.faq.map((f, n) => `
        <details${n ? '' : ' open'}>
          <summary>${t(f.q)}</summary>
          <p>${t(f.a)}</p>
        </details>`).join('')}
      </div>
    </section>
    ${renderContactSection(lang, { callback: `${isFr ? 'Rappel' : 'Callback'} – ${tr(ind.name, lang)}` })}
    ${renderRelatedServices('websites', lang)}
    <a href="/rdv?lang=${lang}" class="ind-sticky" data-sticky>${ICONS.calendar} ${isFr ? 'Explorer mes options' : 'Explore my options'}</a>`;

  const schemas = [
    {
      '@type': 'Service',
      name: tr(ind.hero.tag, lang),
      serviceType: isFr ? `Création de site web pour ${tr(ind.name, 'fr').toLowerCase()}` : `Website design for ${tr(ind.name, 'en').toLowerCase()}`,
      description: tr(ind.description, lang),
      audience: { '@type': 'BusinessAudience', name: tr(ind.name, lang) },
      provider: { '@id': `${BASE_URL}/#organization` },
      areaServed: [
        { '@type': 'Country', name: 'Canada' },
        { '@type': 'Country', name: 'United States' }
      ],
      url: `${BASE_URL}${ROUTES[routeKey][lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: ind.faq.map(f => ({
        '@type': 'Question',
        name: tr(f.q, lang),
        acceptedAnswer: { '@type': 'Answer', text: tr(f.a, lang) }
      }))
    }
  ];

  return renderLayout({
    routeKey,
    lang,
    title: tr(ind.title, lang),
    description: tr(ind.description, lang),
    ogImagePng: ind.heroBgPng,
    preloadImg: webpUrl(ind.heroBgPng),
    needsOfferJs: true,
    extraHead: '<script src="/industry-motion.js?v=5" defer></script>',
    schemas,
    mainHtml
  });
}

function buildPricingPage(lang) {
  const isFr = lang === 'fr';
  const title = isFr
    ? 'Prix et tarifs de création de sites web | Solutions Quasar'
    : 'Website Design & Software Development Pricing | Quasar';
  const description = isFr
    ? 'Découvrez nos tarifs pour la création et la refonte de sites web, le référencement SEO, les logiciels sur mesure et les réceptionnistes IA.'
    : 'Explore transparent pricing for professional website design, website redesign, custom software, SEO services and AI receptionists.';

  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: isFr ? 'Tarifs' : 'Pricing' }
  ];

  const links = {
    websites: ROUTES.websites[lang],
    redesign: ROUTES.seoGrowth[lang],
    marketing: ROUTES.marketing[lang],
    apps: ROUTES.apps[lang],
    ai: ROUTES.ai[lang],
    mobile: ROUTES.mobile[lang],
    clients: ROUTES.clients[lang]
  };

  const p = PRICES;
  const copy = isFr ? {
    heroTag: 'Tarifs transparents · CAD',
    heroH1: 'Des tarifs transparents pour vos sites web, logiciels et solutions IA',
    heroDesc: "Tous nos prix sont affichés en dollars canadiens (CAD), à prix fixe connu avant le démarrage. Distinguez clairement les frais uniques de création et les abonnements mensuels, et ajoutez des options seulement quand votre entreprise en a besoin.",
    heroCta: 'Réserver un appel découverte',
    costEyebrow: 'Comprendre nos prix',
    costH2: 'Combien coûte un site web professionnel ?',
    costIntro: `Le <strong>prix création site web</strong> ou le <strong>coût refonte site web</strong> dépend principalement du nombre de pages de services, des besoins d'acquisition (SEO avancé, Google Ads) et des outils connectés (ERP, réceptionniste IA). Tous nos prix sont indiqués en <strong>dollars canadiens (CAD)</strong>, taxes applicables en sus.`,
    costItems: [
      { h3: 'Frais uniques vs abonnements mensuels', p: "La conception de votre site, de vos pages supplémentaires ou de votre ERP est facturée en prix fixe unique. L'hébergement, la gestion publicitaire continue ou les assistants IA actifs fonctionnent en abonnement mensuel clair." },
      { h3: 'Bilinguisme français et anglais inclus', p: "Chaque forfait de création ou de refonte inclut des pages indépendantes en français et en anglais — un avantage commercial inclus sans surcoût caché." },
      { h3: 'Ce qui fait varier le prix d’un projet', p: "Le nombre de pages de services dédiées, la présence d'intégrations sur mesure (agenda, paiement, ERP), l'ajout de campagnes Google Ads ou d'assistants IA 24/7." }
    ],
    webEyebrow: 'Création & Refonte · Prix fixe CAD',
    webH2: 'Forfaits de création et de refonte',
    webIntro: `Un même tarif site web professionnel transparent que vous lanciez un nouveau projet (<a href="${links.websites}" class="ind-link">conception de site web</a>) ou modernisiez un site existant (<a href="${links.redesign}" class="ind-link">refonte de site web & SEO</a>). Consultez aussi <a href="${links.clients}" class="ind-link">nos réalisations</a>.`,
    incEyebrow: 'Valeur incluse',
    incH2: 'Services et fonctionnalités inclus',
    incItems: [
      { h3: '4 pages principales bilingues (FR & EN)', p: "Accueil, À propos, Contact et une page dédiée à votre service phare — rédigées dans les deux langues avec un design adapté aux mobiles." },
      { h3: 'SEO de lancement & redirections 301', p: "Optimisation des titres, balises, vitesse mobile, jusqu'à 20 redirections 301 en cas de refonte, Google Search Console, GA4 et bilan à 30 jours." },
      { h3: 'Conversion & crédibilité', p: "Formulaire de contact bilingue protégé contre le pourriel, intégration standard de votre outil de réservation et affichage de vos avis Google." }
    ],
    optEyebrow: 'Options à la carte · CAD',
    optH2: 'Options supplémentaires',
    optIntro: "Ajoutez des pages de services dédiées pour capter davantage de recherches Google, ou confiez-nous votre nom de domaine et vos courriels professionnels.",
    seoEyebrow: 'Acquisition & Visibilité · CAD',
    seoH2: 'Tarifs SEO et Google Ads',
    seoIntro: `Complétez votre référencement naturel avec des campagnes ciblées ou de la prospection gérée. Voir tous les détails sur notre page <a href="${links.marketing}" class="ind-link">SEO & Google Ads</a>.`,
    erpEyebrow: 'Gestion sur mesure · CAD',
    erpH2: 'Tarifs ERP et logiciels sur mesure',
    erpIntro: `Un <strong>prix logiciel sur mesure</strong> clair pour centraliser vos prospects, devis, factures, calendrier et portail client. Voir notre page <a href="${links.apps}" class="ind-link">logiciels sur mesure & ERP</a> (et <a href="${links.mobile}" class="ind-link">applications mobiles</a>).`,
    aiEyebrow: 'Assistants 24/7 · CAD',
    aiH2: 'Tarifs des réceptionnistes IA',
    aiIntro: `Chaque <strong>tarif réceptionniste IA</strong> distingue clairement la mise en place unique et l'abonnement mensuel. Découvrez comment ils fonctionnent sur notre page <a href="${links.ai}" class="ind-link">réceptionniste IA & automatisation</a>.`,
    hostEyebrow: 'Coûts récurrents · CAD',
    hostH2: 'Hébergement et coûts récurrents',
    hostIntro: "Aucune mauvaise surprise après la mise en ligne : voici exactement ce qui est récurrent (en dollars canadiens, CAD) :",
    hostItems: [
      { h3: `Hébergement site web — ${moneyFmt(p.host_site.monthly, 'fr')} / mois`, p: "Hébergement rapide, certificat HTTPS, surveillance, mises à jour de sécurité et disponibilité continue de votre site." },
      { h3: `Hébergement ERP Quasar — ${moneyFmt(p.erp_hosting.monthly, 'fr')} / mois`, p: `Infrastructure cloud sécurisée, sauvegardes et maintenance de votre ERP (utilisateur supplémentaire : ${moneyFmt(p.erp_extra_user.monthly, 'fr')}/mois).` },
      { h3: `Domaine & courriel (optionnels) — dès ${moneyFmt(p.domain.price, 'fr')} et ${moneyFmt(p.mailbox.price, 'fr')} / an`, p: "Facturés annuellement si vous choisissez que Quasar gère votre nom de domaine ou vos boîtes courriel professionnelles." },
      { h3: 'Gestion Google Ads & assistants IA (optionnels)', p: `Abonnements mensuels activés uniquement si vous choisissez la gestion continue Google Ads (${moneyFmt(p.ads_search_manage.monthly, 'fr')}/mois) ou un assistant IA actif.` }
    ],
    hostCta: 'Réserver un appel découverte',
    faqEyebrow: 'Questions sur les tarifs',
    faqH2: 'Questions fréquentes sur les tarifs',
    faqs: [
      { q: 'Tous les tarifs sont-ils affichés en dollars canadiens (CAD) ?', a: "Oui. Tous les prix indiqués sur cette page sont en dollars canadiens (CAD). Les taxes applicables s'ajoutent selon votre province ou juridiction." },
      { q: 'Quelle est la différence entre les frais uniques et les frais mensuels ?', a: "Les frais uniques couvrent la conception, la rédaction, la configuration ou la mise en place initiale (ex. site web bilingue à 2 499 $ CAD ou ERP à 3 899 $ CAD). Les frais mensuels couvrent uniquement l'hébergement (49 $/mois pour un site, 89 $/mois pour un ERP) et les services continus optionnels que vous activez (assistants IA, gestion Google Ads)." },
      { q: 'Puis-je commencer avec le forfait de base et ajouter des options plus tard ?', a: "Oui. Vous pouvez lancer votre site bilingue maintenant et ajouter des pages de services, des campagnes Google Ads, un ERP ou une réceptionniste IA par étapes, sans tout reconstruire." },
      { q: 'Le budget publicitaire Google Ads est-il inclus dans le pack Google Search ?', a: "Non. Le pack à 599 $ CAD couvre la création et les 30 premiers jours de gestion. Le budget média est payé directement à Google depuis votre propre compte publicitaire." },
      { q: 'Proposez-vous un appel gratuit pour estimer mon projet ?', a: "Oui. Réservez un appel découverte via le formulaire ci-dessous : nous faisons le point sur vos besoins et confirmons le tarif fixe exact avant tout engagement." }
    ]
  } : {
    heroTag: 'Transparent Pricing · CAD',
    heroH1: 'Transparent Pricing for Websites, Software & AI Solutions',
    heroDesc: 'Every price is listed in Canadian Dollars (CAD) with fixed upfront costs before we start. Clearly see one-time setup fees versus monthly recurring subscriptions, and add options only when your business needs them.',
    heroCta: 'Book a Discovery Call',
    costEyebrow: 'How Pricing Works',
    costH2: 'How much does a professional website cost?',
    costIntro: `Your <strong>small business website cost</strong> or <strong>website redesign cost</strong> depends on the number of dedicated service pages, whether you add search advertising, and any connected software or AI tools. All prices below are in <strong>Canadian Dollars (CAD)</strong>, plus applicable taxes.`,
    costItems: [
      { h3: 'One-time fixed fees vs. monthly subscriptions', p: 'Building your website, extra service pages, or custom ERP is billed as a one-time fixed fee. Hosting, ongoing Google Ads management, and active AI assistants are billed monthly with clear rates.' },
      { h3: 'Bilingual English & French included', p: 'Every website design and redesign package includes independent English and French pages—built-in commercial value with no hidden add-on fee.' },
      { h3: 'What influences project cost', p: 'The number of dedicated service pages, custom software or calendar integrations, and optional Google Search campaigns or 24/7 AI receptionists.' }
    ],
    webEyebrow: 'Web Design & Redesign · Fixed CAD',
    webH2: 'Website design & redesign packages',
    webIntro: `The same clear <strong>website design packages</strong> whether you are launching a new site (<a href="${links.websites}" class="ind-link">website design services</a>) or upgrading an outdated one (<a href="${links.redesign}" class="ind-link">website redesign & SEO</a>). See live examples in <a href="${links.clients}" class="ind-link">our client work</a>.`,
    incEyebrow: 'Included Value',
    incH2: 'Included services & features',
    incItems: [
      { h3: '4 core bilingual pages (EN & FR)', p: 'Home, About, Contact, and one dedicated main service page—written in both languages with a fast, mobile-first custom design.' },
      { h3: 'Launch SEO & 301 redirects', p: 'Titles, metadata, mobile speed optimization, up to 20 permanent 301 redirects for redesigns, Google Search Console, GA4, and a 30-day review.' },
      { h3: 'Conversion & trust essentials', p: 'Spam-protected bilingual inquiry form, standard booking tool integration, and your Google reviews displayed cleanly.' }
    ],
    optEyebrow: 'Add-On Options · CAD',
    optH2: 'Additional options',
    optIntro: 'Add dedicated service pages to rank for more customer searches, or let Quasar manage your domain name and business email accounts.',
    seoEyebrow: 'Search & Acquisition · CAD',
    seoH2: 'SEO & Google Ads pricing',
    seoIntro: `Pair your organic search foundation with targeted Google Search campaigns or managed outreach. Learn more on our <a href="${links.marketing}" class="ind-link">SEO & Google Ads page</a>.`,
    erpEyebrow: 'Custom Software · CAD',
    erpH2: 'Custom software & ERP pricing',
    erpIntro: `Clear <strong>custom software development cost</strong> to centralize leads, quotes, invoices, schedules, and client portals. Explore <a href="${links.apps}" class="ind-link">custom software & ERP</a> (and <a href="${links.mobile}" class="ind-link">mobile app development</a>).`,
    aiEyebrow: '24/7 AI Assistants · CAD',
    aiH2: 'AI receptionist pricing',
    aiIntro: `Every <strong>AI receptionist pricing</strong> option clearly separates one-time setup from monthly usage. See full details on our <a href="${links.ai}" class="ind-link">AI receptionist & automation page</a>.`,
    hostEyebrow: 'Recurring Costs · CAD',
    hostH2: 'Hosting & recurring costs',
    hostIntro: 'Zero surprises after launch—here is every recurring cost in Canadian Dollars (CAD):',
    hostItems: [
      { h3: `Website hosting — ${moneyFmt(p.host_site.monthly, 'en')} / month`, p: 'Fast managed hosting, HTTPS security certificate, monitoring, and reliable uptime for your website.' },
      { h3: `Quasar ERP hosting — ${moneyFmt(p.erp_hosting.monthly, 'en')} / month`, p: `Secure cloud infrastructure, backups, and ERP maintenance (additional user: ${moneyFmt(p.erp_extra_user.monthly, 'en')}/mo).` },
      { h3: `Domain & mailbox (optional) — from ${moneyFmt(p.domain.price, 'en')} & ${moneyFmt(p.mailbox.price, 'en')} / year`, p: 'Billed annually only if you choose Quasar to register and manage your domain or professional email.' },
      { h3: 'Google Ads management & AI assistants (optional)', p: `Monthly subscriptions apply only if you activate ongoing Google Ads management (${moneyFmt(p.ads_search_manage.monthly, 'en')}/mo) or a live AI assistant.` }
    ],
    hostCta: 'Book a Discovery Call',
    faqEyebrow: 'Pricing FAQ',
    faqH2: 'Frequently Asked Questions about pricing',
    faqs: [
      { q: 'Are all prices listed in Canadian Dollars (CAD)?', a: 'Yes. Every price shown on this page is in Canadian Dollars (CAD), plus applicable taxes based on your jurisdiction.' },
      { q: 'What is the difference between one-time fees and monthly costs?', a: 'One-time fixed fees cover design, copywriting, and initial setup (for example, $2,499 CAD for a bilingual website or $3,899 CAD for Quasar ERP core). Monthly fees cover hosting ($49/mo for a website, $89/mo for ERP) and any optional active services such as AI assistants or ongoing Google Ads management.' },
      { q: 'Can I start with the core website package and add options later?', a: 'Yes. You can launch your bilingual website now and add extra service pages, Google Search Ads, custom ERP, or an AI receptionist step by step without rebuilding.' },
      { q: 'Is Google Ads ad spend included in the Google Search package?', a: 'No. The $599 CAD package covers campaign setup and the first 30 days of management. Your ad budget is paid directly to Google from your own ad account.' },
      { q: 'Can we review my exact project cost on a free call?', a: 'Yes. Book a discovery call using the form below and we will confirm the exact fixed price for your scope before you commit.' }
    ]
  };

  const mainHtml = `
    <section class="hero-service hero-service-bg" style="background-image:url('${webpUrl('hero-desktop.png')}');padding-top:calc(var(--header-height) + 4.5rem);padding-bottom:4.5rem;min-height:60vh;display:flex;align-items:center;text-align:left;">
      <div class="container">
        <div style="max-width:820px;">
          <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(copy.heroTag)}</span>
          <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;">${esc(copy.heroH1)}</h1>
          <p style="font-size:var(--body-lg);color:var(--text-muted);max-width:62ch;margin:0 0 2rem;">${esc(copy.heroDesc)}</p>
          <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(copy.heroCta)}</a>
        </div>
      </div>
    </section>

    ${renderVisualSection({ eyebrow: copy.costEyebrow, h2: copy.costH2, intro: copy.costIntro, items: copy.costItems, imagePng: 'feat_conversion.png', altBg: true })}

    <section class="of-section" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(copy.webEyebrow)}</span>
          <h2>${esc(copy.webH2)}</h2>
          <p>${copy.webIntro}</p>
        </div>
        <div data-offer="site_launch site_service_page" data-offer-compact data-offer-images>${renderOfferCards(['site_launch', 'site_service_page'], lang, { compact: true, images: true })}</div>
      </div>
    </section>

    ${renderVisualSection({ eyebrow: copy.incEyebrow, h2: copy.incH2, items: copy.incItems, imagePng: 'feat_web_arch.png', altBg: true, reverse: true })}

    <section class="of-section">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(copy.optEyebrow)}</span>
          <h2>${esc(copy.optH2)}</h2>
          <p>${copy.optIntro}</p>
        </div>
        <div data-offer="domain mailbox" data-offer-compact data-offer-images>${renderOfferCards(['domain', 'mailbox'], lang, { compact: true, images: true })}</div>
      </div>
    </section>

    <section class="of-section ind-alt">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(copy.seoEyebrow)}</span>
          <h2>${esc(copy.seoH2)}</h2>
          <p>${copy.seoIntro}</p>
        </div>
        <div data-offer="ads_search outreach_essential" data-offer-compact data-offer-images>${renderOfferCards(['ads_search', 'outreach_essential'], lang, { compact: true, images: true })}</div>
      </div>
    </section>

    <section class="of-section">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(copy.erpEyebrow)}</span>
          <h2>${esc(copy.erpH2)}</h2>
          <p>${copy.erpIntro}</p>
        </div>
        <div data-offer="erp_core" data-offer-compact data-offer-images>${renderOfferCards(['erp_core'], lang, { compact: true, images: true })}</div>
      </div>
    </section>

    <section class="of-section ind-alt">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(copy.aiEyebrow)}</span>
          <h2>${esc(copy.aiH2)}</h2>
          <p>${copy.aiIntro}</p>
        </div>
        <div data-offer="chat_site voice_site assist_booking chat_internal voice_internal" data-offer-compact data-offer-images>${renderOfferCards(['chat_site', 'voice_site', 'assist_booking', 'chat_internal', 'voice_internal'], lang, { compact: true, images: true })}</div>
      </div>
    </section>

    ${renderVisualSection({
      eyebrow: copy.hostEyebrow,
      h2: copy.hostH2,
      intro: copy.hostIntro,
      items: copy.hostItems,
      imagePng: 'feat_app_security.png',
      ctaText: copy.hostCta,
      extraHtml: `<p class="of-fine" style="margin-top:1.75rem;"><span>${isFr ? 'Budget plus serré ? On peut commencer plus petit et faire évoluer votre site.' : 'Tighter budget? We can start smaller and grow your site over time.'}</span> <a href="/rdv" style="color:var(--gold-light);text-decoration:underline;">${isFr ? 'Parlons-en' : 'Let’s talk'}</a></p><p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>`
    })}

    <section class="ind-section ind-alt">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.faqEyebrow)}</span>
          <h2>${esc(copy.faqH2)}</h2>
        </div>
        <div class="ind-faq">
          ${copy.faqs.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
        </div>
      </div>
    </section>

    ${renderContactSection(lang)}`;

  const offerCatalogItems = [
    { name: OFFER.site_launch[lang].title, price: PRICES.site_launch.price, url: `${BASE_URL}${ROUTES.websites[lang]}` },
    { name: OFFER.site_service_page[lang].title, price: PRICES.site_service_page.price, url: `${BASE_URL}${ROUTES.websites[lang]}` },
    { name: OFFER.ads_search[lang].title, price: PRICES.ads_search.price, url: `${BASE_URL}${ROUTES.marketing[lang]}` },
    { name: OFFER.erp_core[lang].title, price: PRICES.erp_core.price, url: `${BASE_URL}${ROUTES.apps[lang]}` },
    { name: OFFER.chat_site[lang].title, price: PRICES.chat_site.monthly, url: `${BASE_URL}${ROUTES.ai[lang]}` },
    { name: OFFER.voice_site[lang].title, price: PRICES.voice_site.monthly, url: `${BASE_URL}${ROUTES.ai[lang]}` }
  ];

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'OfferCatalog',
      name: isFr ? 'Tarifs Solutions Quasar (CAD)' : 'Solutions Quasar Pricing (CAD)',
      url: `${BASE_URL}${ROUTES.pricing[lang]}`,
      itemListElement: offerCatalogItems.map(item => ({
        '@type': 'Offer',
        name: item.name,
        price: String(item.price),
        priceCurrency: 'CAD',
        url: item.url,
        seller: { '@id': `${BASE_URL}/#organization` }
      }))
    },
    {
      '@type': 'FAQPage',
      mainEntity: copy.faqs.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a }
      }))
    }
  ];

  return renderLayout({
    routeKey: 'pricing',
    lang,
    title,
    description,
    ogImagePng: 'hero-desktop.png',
    preloadImg: webpUrl('hero-desktop.png'),
    needsOfferJs: true,
    schemas,
    mainHtml
  });
}

// Save-time page: narrated 9:16 video (in the media column) + the tool itself to try (/try/<slug>.html), in the page or full size.
const TRY_CSS = '.ind-visual-split:has(.st-host){align-items:center}.ind-visual-split:has(.st-host) :is(.ind-visual-copy,.ind-grid){height:auto;align-self:center;grid-auto-rows:auto;align-content:center}.st-video{width:min(100%,300px);margin:0 auto;border:1px solid var(--border-gold);border-radius:20px;overflow:hidden;background:#0b0d10}.st-video video{display:block;width:100%;height:auto;aspect-ratio:9/16}.ind-visual-media.st-host{background:none;border:0;box-shadow:none;overflow:visible;border-radius:0}.st-try{margin-top:clamp(2rem,5vw,3.5rem);scroll-margin-top:100px}.st-try-head{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:1rem 2rem;margin-bottom:1.25rem}.st-try h3{font-size:var(--h3);line-height:1.25}.st-try p{color:var(--text-muted);margin-top:.35rem;max-width:62ch}.st-open{display:inline-flex;align-items:center;gap:.6rem;padding:.8rem 1.3rem;border:1px solid var(--gold);border-radius:6px;color:var(--gold-light);font-weight:600;white-space:nowrap}.st-open:hover{background:rgba(223,165,58,.12)}.st-open svg{width:1.05em;height:1.05em}.st-try iframe{display:block;width:100%;height:660px;border:1px solid var(--border-gold);border-radius:14px;background:#0b0d10}@media (max-width:768px){.st-try iframe{height:640px}.st-open{width:100%;justify-content:center}}';
function renderTryDemo({ slug, title, text, lang }) {
  const isFr = lang === 'fr';
  const url = `/try/${slug}.html?lang=${lang}`;
  return `<div class="st-try" id="try-${slug}">
          <div class="st-try-head">
            <div><h3>${esc(title)}</h3><p>${esc(text)}</p></div>
            <a class="st-open" href="${url}" target="_blank" rel="noopener">${isFr ? 'Ouvrir en grand' : 'Open full size'} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"></path></svg><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);">${isFr ? '(nouvel onglet)' : '(new tab)'}</span></a>
          </div>
          <iframe src="${url}&amp;embed=1" title="${esc(title)}" loading="lazy"></iframe>
        </div>`;
}
const renderNarratedVideo = (name, lang, label) => `<div class="st-video"><video controls playsinline preload="none" poster="/img/${name}-poster.webp" width="1080" height="1920" aria-label="${esc(label)}"><source src="/videos/${name}-${lang}.mp4" type="video/mp4"><track kind="captions" src="/videos/${name}-${lang}.vtt" srclang="${lang}" label="${lang === 'fr' ? 'Français' : 'English'}"></video></div>`;

function buildSaveTimePage(lang) {
  const isFr = lang === 'fr';
  const links = {
    apps: ROUTES.apps[lang],
    ai: ROUTES.ai[lang],
    websites: ROUTES.websites[lang],
    pricing: ROUTES.pricing[lang],
    clients: ROUTES.clients[lang]
  };
  const title = isFr
    ? 'Gagner du temps avec un logiciel sur mesure | Quasar'
    : 'Save Time With Custom Business Software | Solutions Quasar';
  const description = isFr
    ? 'Remplacez les fichiers dispersés, la saisie répétitive et les appels manqués par un logiciel sur mesure et une automatisation IA adaptés à votre équipe.'
    : 'Replace scattered spreadsheets, repetitive admin work, and missed calls with custom software and AI automation built around how your team works.';

  const c = isFr ? {
    hookTag: 'Gain de temps & automatisation sur mesure',
    h1: 'Arrêtez de perdre des heures chaque semaine en tâches manuelles',
    hookSub: "Votre entreprise grandit, mais vos journées restent mangées par le copier-coller, les suivis oubliés et les outils qui ne se parlent pas. Un système sur mesure remet vos opérations sur pilote automatique.",
    cta: 'Réserver un appel découverte',
    painTag: 'Le problème quotidien',
    painH2: 'Où partent réellement vos heures chaque semaine',
    painIntro: "La plupart des dirigeants ne manquent pas de travail — ils manquent d'un système conçu pour leur vraie façon d'opérer. Voici les trois fuites de temps qui freinent la croissance :",
    painItems: [
      { h3: 'Outils dispersés et double saisie', p: "Un fichier Excel pour les soumissions, un autre pour la facturation, des courriels partout et un agenda séparé : vous saisissez les mêmes infos trois fois." },
      { h3: 'Appels manqués et suivis manuels', p: "Quand vous êtes avec un client ou sur le terrain, les nouvelles demandes attendent sur la boîte vocale et les relances prennent du retard." },
      { h3: 'Tout repose sur votre mémoire', p: "Les statuts de dossiers, relances de paiements et prochaines étapes restent dans votre tête ou votre boîte de réception, ce qui complique la délégation." }
    ],
    storyTag: 'Avant / Après',
    storyH2: 'Ce qui change quand vos outils travaillent enfin ensemble',
    storyIntro: "Au lieu d'empiler des abonnements standards qui vous forcent à adapter votre entreprise au logiciel, nous bâtissons un flux simple autour de vos étapes réelles — du premier contact client jusqu'à la facture payée.",
    storyItems: [
      { h3: 'Avant : 6 outils déconnectés et des soirées d’admin', p: "Une demande arrive par téléphone ou formulaire → recopiée à la main → devis préparé dans un document à part → relance manuelle → facture ressaisie ailleurs." },
      { h3: 'Le déclic : un seul point d’entrée structuré', p: "Votre site web, votre accueil IA et votre tableau de bord alimentent la même base de données en temps réel, sans ressaisie." },
      { h3: 'Après : une journée fluide et prévisible', p: "Chaque nouveau prospect est qualifié, le rendez-vous est planifié, le devis part en un clic et toute l'équipe voit l'état exact de chaque dossier." }
    ],
    solTag: 'La solution sur mesure',
    solH2: 'Trois piliers concrets pour libérer votre temps',
    solIntro: `Nous combinons <a href="${links.apps}" class="ind-link">logiciels sur mesure & ERP</a>, <a href="${links.ai}" class="ind-link">automatisation IA</a> et <a href="${links.websites}" class="ind-link">sites web connectés</a> pour éliminer le travail administratif répétitif — sans complexité inutile.`,
    sol1: {
      ey: 'Pilier 1 · Centralisation',
      h2: 'Un seul logiciel adapté à votre façon de travailler',
      intro: `Fini les logiciels génériques trop lourds dont vous n'utilisez que 10 %. Découvrez notre approche <a href="${links.apps}" class="ind-link">ERP & applications web sur mesure</a>.`,
      items: [
        { h3: 'CRM, devis et facturation réunis', p: "Suivez chaque prospect, envoyez des devis propres en ligne et suivez vos paiements depuis la même interface." },
        { h3: 'Portail client et tableaux de bord clairs', p: "Vos clients consultent leurs documents et suivis sans vous appeler pour demander où en est leur dossier." },
        { h3: 'Conçu pour évoluer avec votre équipe', p: "Ajoutez des rôles, des modules ou des automatisations au rythme de votre croissance." }
      ]
    },
    sol2: {
      ey: 'Pilier 2 · Automatisation IA',
      h2: 'Confiez les appels répétitifs et la prise de rendez-vous à l’IA',
      intro: `Répondez instantanément 24h/24 en français et en anglais tout en gardant le contrôle total. Explorez nos <a href="${links.ai}" class="ind-link">réceptionnistes IA & assistants</a>.`,
      items: [
        { h3: 'Accueil téléphonique et chat 24h/24', p: "Répond aux questions fréquentes validées par votre entreprise et capture chaque demande sans la perdre." },
        { h3: 'Prise de rendez-vous synchronisée', p: "Propose uniquement les plages que vous ouvrez dans votre agenda, avec confirmations automatiques." },
        { h3: 'Moins d’interruptions dans votre journée', p: "Votre équipe reçoit des résumés structurés prêts à traiter au lieu d'être coupée toutes les 10 minutes." }
      ]
    },
    sol3: {
      ey: 'Pilier 3 · Écosystème connecté',
      h2: 'Votre site web branché directement sur vos opérations',
      intro: `Chaque formulaire, clic d'appel ou réservation sur votre <a href="${links.websites}" class="ind-link">site web professionnel</a> déclenche la bonne action automatiquement. Voyez aussi <a href="${links.clients}" class="ind-link">nos réalisations</a>.`,
      items: [
        { h3: 'Zéro copier-coller entre site et CRM', p: "Les demandes clients arrivent directement dans votre pipeline avec toutes les informations nécessaires." },
        { h3: 'Notifications et rappels automatisés', p: "Confirmations de rendez-vous, rappels SMS/courriel et alertes d'équipe sans intervention manuelle." },
        { h3: 'Visibilité complète en temps réel', p: "Sachez exactement ce qui entre, ce qui est en cours et ce qui doit être relancé en un coup d'œil." }
      ]
    },
    costEy: 'Tarifs transparents · CAD',
    costH2: 'Commencez simple, puis automatisez selon votre rythme',
    costIntro: `Des tarifs fixes en dollars canadiens, sans surprise. Consultez les options ci-dessous ou parcourez notre <a href="${links.pricing}" class="ind-link">page complète des tarifs</a>.`,
    faq: [
      { q: 'Faut-il remplacer tous nos outils d’un seul coup ?', a: "Non. Nous commençons souvent par le plus gros point de friction (prise de rendez-vous, réceptionniste IA, devis ou tableau de bord), puis nous connectons le reste étape par étape." },
      { q: 'Combien de temps faut-il pour lancer une première solution ?', a: "Un site connecté avec prise de rendez-vous ou réceptionniste IA se déploie rapidement ; un outil interne ou ERP sur mesure est livré par jalons clairs validés avec vous." },
      { q: 'Pouvons-nous connecter nos outils existants (Google Agenda, courriel, comptabilité) ?', a: "Oui. Nos solutions s'intègrent avec Google Agenda, vos courriels, Stripe et vos flux existants pour éviter toute double saisie." },
      { q: 'Les solutions sont-elles disponibles en français et en anglais ?', a: "Oui. Toutes nos interfaces publiques, automatisations et assistants IA peuvent fonctionner nativement en français et en anglais." }
    ]
  } : {
    hookTag: 'Save Time With Custom Solutions',
    h1: 'Stop Losing Hours Every Week to Manual Busywork',
    hookSub: 'Your business is growing, yet your days still disappear into copy-pasting, chasing follow-ups, and juggling disconnected tools. Custom software and AI put your operations back under control.',
    cta: 'Book a Discovery Call',
    painTag: 'The Daily Bottleneck',
    painH2: 'Where your hours actually disappear every week',
    painIntro: 'Most business owners do not have a work-ethic problem—they have a systems problem. These three hidden time leaks quietly drain every week:',
    painItems: [
      { h3: 'Scattered tools & double data entry', p: 'Quotes in one spreadsheet, invoices in another app, emails everywhere, and a separate calendar—forcing your team to type the same details three times.' },
      { h3: 'Missed calls & slow follow-ups', p: 'When you are with clients or on site, new inquiries hit voicemail and warm prospects go cold while you catch up at night.' },
      { h3: 'Everything depends on your inbox', p: 'Project status, payment reminders, and next steps live in your head instead of a clear system, making it hard to delegate.' }
    ],
    storyTag: 'Before & After',
    storyH2: 'What changes when your tools finally work together',
    storyIntro: 'Instead of paying for five rigid subscriptions that force your business to bend around software, we build one clean workflow around how you actually operate—from first inquiry to paid invoice.',
    storyItems: [
      { h3: 'Before: disconnected apps & late-night admin', p: 'An inquiry arrives by phone or form → manually copied → quote drafted in a separate file → manual follow-up → re-entered again for invoicing.' },
      { h3: 'The shift: one connected entry point', p: 'Your website, optional AI receptionist, and internal workspace feed the exact same system in real time with zero double entry.' },
      { h3: 'After: a calm, predictable workday', p: 'New leads are captured cleanly, consultations book into approved slots, quotes go out in one click, and your whole team sees every job clearly.' }
    ],
    solTag: 'The Custom Solution',
    solH2: 'Three practical ways we give you your time back',
    solIntro: `We combine <a href="${links.apps}" class="ind-link">custom software & ERP</a>, <a href="${links.ai}" class="ind-link">AI automation</a>, and <a href="${links.websites}" class="ind-link">connected websites</a> to remove repetitive admin work without unnecessary complexity.`,
    sol1: {
      ey: 'Pillar 1 · Centralization',
      h2: 'One custom hub built around your real workflow',
      intro: `Leave bloated off-the-shelf software behind. Explore our <a href="${links.apps}" class="ind-link">custom web apps & ERP development</a>.`,
      items: [
        { h3: 'CRM, quotes & invoicing in one place', p: 'Track every lead, send clean online quotes, and monitor payments from a single workspace.' },
        { h3: 'Client portals & live dashboards', p: 'Give clients direct access to documents and updates instead of answering status calls all day.' },
        { h3: 'Built to scale with your team', p: 'Add user roles, workflows, and new modules whenever your business grows.' }
      ]
    },
    sol2: {
      ey: 'Pillar 2 · AI Automation',
      h2: 'Offload repetitive calls and scheduling to AI',
      intro: `Respond 24/7 in English and French while keeping full human control. Explore our <a href="${links.ai}" class="ind-link">AI receptionists & assistants</a>.`,
      items: [
        { h3: '24/7 phone & website reception', p: 'Answers approved FAQs immediately and logs every inquiry cleanly instead of letting calls go to voicemail.' },
        { h3: 'Controlled calendar booking', p: 'Offers only the time slots you open and sends automatic confirmations.' },
        { h3: 'Fewer daily interruptions', p: 'Your team gets clean, structured intake summaries instead of getting pulled off task every ten minutes.' }
      ]
    },
    sol3: {
      ey: 'Pillar 3 · Connected Ecosystem',
      h2: 'Connect your website directly to your daily operations',
      intro: `Every form, call, or booking on your <a href="${links.websites}" class="ind-link">professional website</a> flows straight into your pipeline. See <a href="${links.clients}" class="ind-link">our client work</a>.`,
      items: [
        { h3: 'Zero copy-pasting from website to CRM', p: 'New inquiries land directly in your dashboard with all contact and project details organized.' },
        { h3: 'Automated reminders & follow-ups', p: 'Appointment confirmations, SMS/email reminders, and team alerts run automatically.' },
        { h3: 'Clear real-time visibility', p: 'Know what is coming in, what is active, and what needs follow-up at a single glance.' }
      ]
    },
    costEy: 'Transparent CAD Pricing',
    costH2: 'Start with your biggest bottleneck and expand at your pace',
    costIntro: `Fixed Canadian Dollar (CAD) pricing known upfront. Review the options below or visit our full <a href="${links.pricing}" class="ind-link">pricing page</a>.`,
    faq: [
      { q: 'Do we have to replace all of our existing tools at once?', a: 'No. Most clients start with their biggest daily bottleneck—such as online booking, an AI receptionist, quoting, or a central dashboard—and expand step by step.' },
      { q: 'How fast can we launch a first time-saving system?', a: 'A connected website with scheduling or an AI receptionist launches quickly; custom internal software and ERP workflows are delivered in clear milestones validated with your team.' },
      { q: 'Can you integrate with Google Calendar, email, and our current stack?', a: 'Yes. We connect cleanly with Google Calendar, email, Stripe billing, and your existing workflows so you never enter the same data twice.' },
      { q: 'Are all solutions available in both English and French?', a: 'Yes. Websites, client portals, booking flows, and AI receptionists can all operate natively in English and French.' }
    ]
  };

  // One narrated video + one working demo per section. TODO: French voice versions (until then the French page keeps its photos).
  const vid = (name, label) => (isFr ? '' : renderNarratedVideo(`save-time-${name}`, lang, label));
  const tries = Object.fromEntries((isFr ? [
    ['hours', 'Calculez vos heures', 'Décrivez votre semaine et voyez le temps qui part en tâches répétitives. Ce sont vos chiffres, pas les nôtres.'],
    ['before-after', 'Vivez la différence', 'Traitez la même demande deux fois : à l’ancienne, puis avec tout relié. On compte ce que vous tapez.'],
    ['hub', 'Essayez-le vous-même', 'Menez la demande de Sarah jusqu’au paiement, ou créez la vôtre. Rien n’est envoyé : vos essais restent dans votre navigateur.'],
    ['assistant', 'Parlez à l’assistant', 'Posez une question, prenez rendez-vous, puis voyez la demande arriver de votre côté. Les réponses de cette démo sont préparées d’avance.'],
    ['connected', 'Envoyez une demande', 'Remplissez le formulaire, puis activez la connexion et voyez ce que votre système fait tout seul.']
  ] : [
    ['hours', 'Count your own hours', 'Describe your week and see how much of it goes to repetitive work. These are your numbers, not ours.'],
    ['before-after', 'Feel the difference', 'Handle the same request twice: the old way, then with everything connected. We count what you type.'],
    ['hub', 'Try it yourself', 'Take Sarah’s request all the way to payment, or create your own. Nothing is sent: what you type stays in your browser.'],
    ['assistant', 'Talk to the assistant', 'Ask a question, book a visit, then watch the request reach your side. The answers in this demo are prepared in advance.'],
    ['connected', 'Send a request', 'Fill out the form, then turn the connection on and watch what your system does by itself.']
  ]).map(([slug, title, text]) => [slug, renderTryDemo({ slug, title, text, lang })]));
  const offerKeys = ['site_launch', 'chat_site', 'voice_site', 'assist_booking', 'erp_setup'];
  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: isFr ? 'Gagner du temps' : 'Save Time' }
  ];

  const mainHtml = `
    <section class="hero-service hero-service-bg ind-hero" style="position:relative;overflow:hidden;background-image:url('/img/hero_bg_save_time.webp');background-size:cover;background-position:center right;padding-top:calc(var(--header-height) + 4.5rem);min-height:76vh;display:flex;align-items:flex-end;padding-bottom:clamp(3rem,8vh,5rem);text-align:left;">
      <div class="hero-video-scrim" aria-hidden="true"></div>
      <div class="container" style="position:relative;z-index:2;flex:0 0 90%;">
        <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(c.hookTag)}</span>
        <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;max-width:22ch;">${esc(c.h1)}</h1>
        <p style="font-size:var(--body-lg);color:#D4D8E0;max-width:60ch;margin:0 0 2rem;text-shadow:0 2px 14px rgba(0,0,0,0.6);">${esc(c.hookSub)}</p>
        <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(c.cta)}</a>
      </div>
    </section>

    ${isFr ? `<section class="ind-section ind-alt">
      <div class="container">
        <div class="ind-head ind-visual-head">
          <span class="uppercase text-gold">${esc(c.painTag)}</span>
          <h2>${esc(c.painH2)}</h2>
          <p>${esc(c.painIntro)}</p>
        </div>
        <div class="ind-grid">
          ${c.painItems.map(it => `<article class="ind-item"><h3>${esc(it.h3)}</h3><p>${esc(it.p)}</p></article>`).join('')}
        </div>
        <div class="ind-visual-extra">${tries.hours}</div>
      </div>
    </section>` : renderVisualSection({ eyebrow: c.painTag, h2: c.painH2, intro: esc(c.painIntro), items: c.painItems, altBg: true, video: vid('hours', 'Where your hours disappear, 33 seconds'), extraHtml: tries.hours })}

    ${renderVisualSection({ eyebrow: c.storyTag, h2: c.storyH2, intro: c.storyIntro, items: c.storyItems, imagePng: 'feat_app_dash.png', reverse: true, video: vid('before-after', 'Before and after, 38 seconds'), extraHtml: tries['before-after'] })}

    <section class="ind-section ind-alt" style="padding-bottom:1.5rem;">
      <div class="container">
        <div class="ind-head ind-visual-head" style="margin-bottom:0;">
          <span class="uppercase text-gold">${esc(c.solTag)}</span>
          <h2>${esc(c.solH2)}</h2>
          <p>${c.solIntro}</p>
        </div>
      </div>
    </section>

    ${renderVisualSection({ eyebrow: c.sol1.ey, h2: c.sol1.h2, intro: c.sol1.intro, items: c.sol1.items, imagePng: 'feat_app_portal.png', altBg: true,
      video: vid('hub', 'From request to paid invoice, 37 seconds'), extraHtml: tries.hub })}
    ${renderVisualSection({ eyebrow: c.sol2.ey, h2: c.sol2.h2, intro: c.sol2.intro, items: c.sol2.items, imagePng: 'feat_ai_concierge.png', reverse: true, video: vid('assistant', 'The assistant answers while you are off, 31 seconds'), extraHtml: tries.assistant })}
    ${renderVisualSection({ eyebrow: c.sol3.ey, h2: c.sol3.h2, intro: c.sol3.intro, items: c.sol3.items, imagePng: 'feat_conversion.png', altBg: true, video: vid('connected', 'Your website connected to your system, 32 seconds'), extraHtml: tries.connected })}

    <section class="of-section" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(c.costEy)}</span>
          <h2>${esc(c.costH2)}</h2>
          <p>${c.costIntro}</p>
        </div>
        <div data-offer="${offerKeys.join(' ')}">${renderOfferCards(offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section ind-alt" id="faq">
      <div class="container ind-faq">
        <div class="ind-head">
          <span class="uppercase text-gold">FAQ</span>
          <h2>${isFr ? 'Questions fréquentes' : 'Frequently Asked Questions'}</h2>
        </div>
        ${c.faq.map((f, n) => `
        <details${n ? '' : ' open'}>
          <summary>${esc(f.q)}</summary>
          <p>${esc(f.a)}</p>
        </details>`).join('')}
      </div>
    </section>

    ${renderContactSection(lang, { callback: isFr ? 'Rappel – Gagner du temps' : 'Callback – Save Time' })}
    ${renderRelatedServices('apps', lang)}
    <a href="/rdv?lang=${lang}" class="ind-sticky" data-sticky>${ICONS.calendar} ${esc(c.cta)}</a>`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: isFr ? 'Logiciels sur mesure et automatisation IA' : 'Custom Software & Business Process Automation',
      serviceType: isFr ? 'Développement logiciel sur mesure, ERP et automatisation IA' : 'Custom software development, custom ERP, and AI business process automation',
      description,
      provider: { '@id': `${BASE_URL}/#organization` },
      url: `${BASE_URL}${ROUTES.saveTime[lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: c.faq.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a }
      }))
    }
  ];

  return renderLayout({
    routeKey: 'saveTime',
    lang,
    title,
    description,
    ogImagePng: 'hero_bg_save_time.png',
    preloadImg: '/img/hero_bg_save_time.webp',
    needsOfferJs: true,
    extraHead: `<style>${TRY_CSS}</style><script src="/industry-motion.js?v=7" defer></script>`,
    schemas,
    mainHtml
  });
}

function buildQuebecAgencyPage(lang) {
  const isFr = lang === 'fr';
  const links = {
    websites: ROUTES.websites[lang],
    redesign: ROUTES.seoGrowth[lang],
    marketing: ROUTES.marketing[lang],
    apps: ROUTES.apps[lang],
    ai: ROUTES.ai[lang],
    saveTime: ROUTES.saveTime[lang],
    pricing: ROUTES.pricing[lang],
    clients: ROUTES.clients[lang]
  };
  const title = isFr
    ? 'Agence Web Québec — Sites Web, SEO & Logiciels | Quasar'
    : 'Quebec City Web Agency — Websites, SEO & Software | Quasar';
  const description = isFr
    ? 'Agence web à Québec : conception de sites web professionnels bilingues, SEO local, logiciels sur mesure et réceptionniste IA 24/7. Tarifs fixes en CAD.'
    : 'Quebec City web agency building fast bilingual websites, local SEO, custom ERP software, and 24/7 AI receptionists for local businesses. Fixed CAD pricing.';

  const c = isFr ? {
    tag: 'Agence web · Ville de Québec & Capitale-Nationale',
    h1: 'Agence web à Québec : des sites qui vendent et des logiciels sur mesure',
    sub: "Solutions Quasar accompagne les PME et professionnels de la région de Québec (Sainte-Foy, Lévis, Beauport, Charlesbourg, Portneuf) avec des sites web rapides, du référencement local, des logiciels sur mesure et l'automatisation IA.",
    cta: 'Réserver un appel découverte',
    whyEy: 'Une approche différente',
    whyH2: 'Pourquoi les PME de Québec nous choisissent plutôt qu’une agence classique',
    whyIntro: "Pas de gabarits WordPress lourds ni de facturation à l'heure imprévisible : nous livrons des systèmes rapides, transparents et conçus pour générer de vrais clients.",
    whyItems: [
      { h3: 'Tarifs fixes transparents en CAD', p: "Vous connaissez le prix exact avant de démarrer, sans frais cachés ni dépassements horaires." },
      { h3: 'Site web, logiciel et IA sous un même toit', p: "Votre site est directement relié à votre prise de rendez-vous, votre CRM/ERP ou votre réceptionniste IA." },
      { h3: 'Bilinguisme FR/EN et Loi 25 inclus', p: "Pages françaises et anglaises indépendantes, consentement cookies Loi 25 et code rapide dès le lancement." }
    ],
    s1: {
      ey: 'Conception & refonte de site web à Québec',
      h2: 'Des sites web professionnels rapides conçus pour convertir',
      intro: `Que vous lanciez un nouveau projet ou modernisiez un site vieillissant, notre service de <a href="${links.websites}" class="ind-link">conception de sites web</a> et de <a href="${links.redesign}" class="ind-link">refonte SEO</a> transforme vos visiteurs en demandes qualifiées.`,
      items: [
        { h3: 'Code léger et vitesse mobile irréprochable', p: "Pages statiques pré-rendues, images WebP optimisées et expérience fluide sur téléphone." },
        { h3: 'Architecture SEO pensée pour Québec', p: "Hiérarchie H1–H3 propre, balises canonical/hreflang, sitemap XML et données structurées JSON-LD." },
        { h3: 'Formulaires sécurisés et réservation en ligne', p: "Protection anti-pourriel intégrée, appel en un clic et prise de rendez-vous synchronisée à votre agenda." }
      ]
    },
    s2: {
      ey: 'Référencement local · Québec & Lévis',
      h2: 'Soyez visible sur Google quand vos clients vous cherchent',
      intro: `Un beau site invisible sur Google ne rapporte rien. Nos services de <a href="${links.marketing}" class="ind-link">SEO local et Google Ads</a> positionnent votre entreprise sur les recherches à forte intention d'achat.`,
      items: [
        { h3: 'Pages ciblées par service et par intention', p: "Chaque service clé dispose de sa propre page claire pour capter les recherches locales pertinentes." },
        { h3: 'Alignement Google Business Profile', p: "Structure technique cohérente avec votre fiche Google et mesure claire des appels et formulaires dans GA4." },
        { h3: 'Zéro promesse irréaliste', p: "Nous ne garantissons jamais un classement artificiel : nous bâtissons des bases durables vérifiables dans Search Console." }
      ]
    },
    s3: {
      ey: 'Développement logiciel & gain de temps',
      h2: 'Des logiciels sur mesure et ERP adaptés à vos opérations',
      intro: `Arrêtez de jongler avec des fichiers Excel dispersés. Découvrez nos <a href="${links.apps}" class="ind-link">applications web & ERP sur mesure</a> et comment <a href="${links.saveTime}" class="ind-link">gagner du temps au quotidien</a>.`,
      items: [
        { h3: 'Centralisation CRM, devis et facturation', p: "Gérez vos clients, soumissions, suivis et paiements depuis une seule interface claire." },
        { h3: 'Portails clients et tableaux de bord', p: "Offrez à vos clients un accès sécurisé à leurs documents et suivis en temps réel." },
        { h3: 'Intégration avec vos outils existants', p: "Connexion propre avec Google Agenda, courriels, Stripe et vos flux administratifs." }
      ]
    },
    s4: {
      ey: 'Automatisation & réceptionniste IA 24/7',
      h2: 'Ne manquez plus d’appels ni de prospects hors heures d’ouverture',
      intro: `Notre option de <a href="${links.ai}" class="ind-link">réceptionniste IA bilingue</a> répond instantanément par téléphone ou sur votre site 24h/24, en français et en anglais.`,
      items: [
        { h3: 'Accueil téléphonique et chat 24h/24', p: "Répond uniquement à partir des informations validées par votre entreprise et capture chaque demande." },
        { h3: 'Qualification et prise de rendez-vous', p: "Propose vos plages disponibles et transmet un résumé structuré à votre équipe." },
        { h3: 'Contrôle humain total', p: "Des règles strictes adaptées à votre secteur (aucun avis juridique, médical ou fiscal automatisé)." }
      ]
    },
    localEy: 'Ancrage régional · Réalisations concrètes',
    localH2: 'Au service des entreprises de Québec, Lévis et Portneuf',
    localIntro: `Basés dans la région de Portneuf et mobiles dans toute la grande région de Québec (Sainte-Foy, Lévis, Beauport, Charlesbourg, Cap-Rouge), nous accompagnons les entreprises locales — sur place ou en visioconférence — ainsi que nos clients au Canada et aux États-Unis. Consultez <a href="${links.clients}" class="ind-link">nos réalisations clients</a>.`,
    localItems: [
      { h3: 'Celtics de l’Ouest (Québec / Portneuf)', p: "Plateforme web rapide, inscriptions, camp de soccer et boutique en ligne sur mesure." },
      { h3: 'Échangerie Portneuf', p: "Application web sur mesure avec comptes membres, gestion communautaire et tableau de bord." },
      { h3: 'PME, cliniques et professionnels', p: "Sites bilingues haute conversion et outils internes sur mesure pour cliniques, cabinets et entrepreneurs." }
    ],
    costEy: 'Tarifs transparents · CAD',
    costH2: 'Des tarifs fixes connus avant de commencer',
    costIntro: `Aucun devis opaque : consultez nos forfaits en dollars canadiens ci-dessous ou visitez notre <a href="${links.pricing}" class="ind-link">page complète des tarifs</a>.`,
    faq: [
      { q: 'Êtes-vous une agence web basée au Québec ?', a: "Solutions Quasar Inc. opère au Québec et au Nouveau-Brunswick en mode 100 % en ligne pour offrir des délais rapides, des coûts maîtrisés et un accompagnement direct sans frais de bureaux inutiles." },
      { q: 'Vos sites web sont-ils conformes à la Loi 25 du Québec ?', a: "Nous intégrons dès le lancement les fondations techniques requises : politique de confidentialité dédiée, bandeau de consentement des témoins (Google Consent Mode v2 refusé par défaut), chiffrement HTTPS et formulaires sécurisés. Chaque entreprise reste responsable de sa gouvernance interne." },
      { q: 'Combien coûte la création d’un site web à Québec ?', a: "Nos tarifs fixes en dollars canadiens sont affichés en toute transparence sur cette page et sur notre page Tarifs, incluant le bilinguisme FR/EN et le SEO technique de lancement." },
      { q: 'Est-ce que je reste propriétaire de mon nom de domaine et de mon site ?', a: "Oui, à 100 %. Votre nom de domaine, vos contenus et votre site web vous appartiennent entièrement." },
      { q: 'Travaillez-vous aussi avec des entreprises hors de la ville de Québec ?', a: "Oui. Nous accompagnons des clients dans la grande région de Québec (Lévis, Sainte-Foy, Portneuf), partout au Canada et aux États-Unis, en français et en anglais." }
    ]
  } : {
    tag: 'Web Agency · Quebec City & Capitale-Nationale',
    h1: 'Quebec City Web Agency: Websites That Convert & Custom Software',
    sub: 'Solutions Quasar helps businesses across Quebec City, Sainte-Foy, Lévis, Beauport, Charlesbourg, and Portneuf grow with fast bilingual websites, local SEO, custom software, and 24/7 AI receptionists.',
    cta: 'Book a Discovery Call',
    whyEy: 'A Better Agency Model',
    whyH2: 'Why Quebec City businesses choose us over traditional agencies',
    whyIntro: 'No bloated templates or unpredictable hourly billing—we deliver lean, fast systems engineered to generate real inquiries and save hours every week.',
    whyItems: [
      { h3: 'Transparent fixed CAD pricing', p: 'Know the exact investment before work begins, with zero surprise hourly overruns.' },
      { h3: 'Websites, software & AI under one roof', p: 'Your website connects directly to online booking, custom CRM/ERP workflows, or an AI receptionist.' },
      { h3: 'Bilingual EN/FR & Quebec Law 25 ready', p: 'Independent English and French pages, opt-in cookie consent, and clean technical SEO built in from day one.' }
    ],
    s1: {
      ey: 'Quebec City Web Design & Redesign',
      h2: 'Fast, custom-coded websites built to win clients',
      intro: `Launching a new business or upgrading an outdated site? Our <a href="${links.websites}" class="ind-link">custom web design</a> and <a href="${links.redesign}" class="ind-link">SEO redesign services</a> turn visitors into booked calls.`,
      items: [
        { h3: 'Sub-second mobile performance', p: 'Pre-rendered static HTML, responsive WebP media, and effortless mobile usability.' },
        { h3: 'Clean technical SEO foundations', p: 'Logical H1–H3 hierarchy, self-referencing canonicals, reciprocal hreflang, XML sitemap, and JSON-LD.' },
        { h3: 'Secure forms & online scheduling', p: 'Built-in anti-spam filtering, tap-to-call, and direct calendar booking.' }
      ]
    },
    s2: {
      ey: 'Local SEO · Quebec City & Lévis',
      h2: 'Get found on Google when local buyers search',
      intro: `A great website only pays off when prospects find it. Our <a href="${links.marketing}" class="ind-link">SEO & Google Ads services</a> target high-intent local and bilingual searches.`,
      items: [
        { h3: 'Dedicated service pages', p: 'Focused English and French pages structured around what your ideal customers actually search.' },
        { h3: 'Google Business Profile & GA4 tracking', p: 'Clean tracking of form submissions, phone clicks, and booked consultations.' },
        { h3: 'No fake ranking promises', p: 'We never guarantee Google positions—we build durable technical foundations verified in Search Console.' }
      ]
    },
    s3: {
      ey: 'Custom Software & Time Savings',
      h2: 'Custom web apps and ERP built around your operations',
      intro: `Stop losing hours to scattered spreadsheets. Explore our <a href="${links.apps}" class="ind-link">custom web apps & ERP</a> and see how we help teams <a href="${links.saveTime}" class="ind-link">save hours every week</a>.`,
      items: [
        { h3: 'CRM, quoting & invoicing in one hub', p: 'Manage leads, send online quotes, and track payments without double data entry.' },
        { h3: 'Client portals & live dashboards', p: 'Give customers direct access to files and updates while keeping your team aligned.' },
        { h3: 'Integrated with your existing tools', p: 'Connects cleanly to Google Calendar, email, Stripe billing, and daily workflows.' }
      ]
    },
    s4: {
      ey: '24/7 Bilingual AI Receptionists',
      h2: 'Capture calls and bookings around the clock',
      intro: `Our optional <a href="${links.ai}" class="ind-link">bilingual AI receptionist</a> answers phone and website inquiries 24/7 in both French and English.`,
      items: [
        { h3: 'Instant 24/7 reception', p: 'Answers strictly from business-approved info and logs every inquiry cleanly.' },
        { h3: 'Controlled calendar booking', p: 'Offers only approved slots and sends clean summaries straight to your team.' },
        { h3: 'Strict industry guardrails', p: 'Scoped to administrative intake—never providing automated legal, medical, or tax advice.' }
      ]
    },
    localEy: 'Regional Presence · Real Projects',
    localH2: 'Serving businesses across Quebec City, Lévis & Portneuf',
    localIntro: `Based in the Portneuf region and mobile across greater Quebec City (Sainte-Foy, Lévis, Beauport, Charlesbourg, Cap-Rouge), we work with local businesses in person or online—as well as clients across Canada and the US. View <a href="${links.clients}" class="ind-link">our client work</a>.`,
    localItems: [
      { h3: 'Celtics de l’Ouest (Quebec / Portneuf)', p: 'Fast custom website, program registration, soccer camp pages, and online shop.' },
      { h3: 'Échangerie Portneuf', p: 'Custom web application with member accounts, community workflows, and admin dashboard.' },
      { h3: 'Local clinics, firms & trades', p: 'High-converting bilingual websites and custom tools for clinics, professional firms, and contractors.' }
    ],
    costEy: 'Transparent CAD Pricing',
    costH2: 'Fixed prices known before we start',
    costIntro: `Explore our fixed Canadian Dollar packages below or view our full <a href="${links.pricing}" class="ind-link">pricing page</a>.`,
    faq: [
      { q: 'Are you a Quebec-based web agency?', a: 'Solutions Quasar Inc. operates in Quebec and New Brunswick 100% online, giving you direct senior execution, fast turnarounds, and fair fixed pricing without agency overhead.' },
      { q: 'Are your websites built with Quebec Law 25 in mind?', a: 'Yes. We include dedicated privacy pages, opt-in cookie consent (Google Consent Mode v2 denied by default), HTTPS encryption, and spam-protected forms. Each business remains responsible for its internal privacy governance.' },
      { q: 'How much does a professional website cost in Quebec City?', a: 'All fixed Canadian Dollar prices are published openly on this page and on our Pricing page, including bilingual English & French pages and launch SEO.' },
      { q: 'Do I own my domain name and website?', a: 'Yes, 100%. Your domain, copy, and website belong entirely to your business.' },
      { q: 'Do you also serve clients outside Quebec City?', a: 'Yes. Beyond Quebec City, Lévis, and Portneuf, we serve businesses across Canada and the United States in both English and French.' }
    ]
  };

  const offerKeys = ['site_launch', 'site_service_page', 'chat_site', 'voice_site', 'erp_setup'];
  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: isFr ? 'Agence web Québec' : 'Quebec City Web Agency' }
  ];

  const mainHtml = `
    <section class="hero-service hero-service-bg ind-hero" style="position:relative;overflow:hidden;background-image:url('/img/hero_bg_quebec.webp');background-size:cover;background-position:center right;padding-top:calc(var(--header-height) + 4.5rem);min-height:76vh;display:flex;align-items:flex-end;padding-bottom:clamp(3rem,8vh,5rem);text-align:left;">
      <div class="hero-video-scrim" aria-hidden="true"></div>
      <div class="container" style="position:relative;z-index:2;flex:0 0 90%;">
        <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(c.tag)}</span>
        <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;max-width:24ch;">${esc(c.h1)}</h1>
        <p style="font-size:var(--body-lg);color:#D4D8E0;max-width:62ch;margin:0 0 2rem;text-shadow:0 2px 14px rgba(0,0,0,0.6);">${esc(c.sub)}</p>
        <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(c.cta)}</a>
      </div>
    </section>

    <section class="ind-section ind-alt">
      <div class="container">
        <div class="ind-head ind-visual-head">
          <span class="uppercase text-gold">${esc(c.whyEy)}</span>
          <h2>${esc(c.whyH2)}</h2>
          <p>${esc(c.whyIntro)}</p>
        </div>
        <div class="ind-grid">
          ${c.whyItems.map(it => `<article class="ind-item"><h3>${esc(it.h3)}</h3><p>${esc(it.p)}</p></article>`).join('')}
        </div>
      </div>
    </section>

    <section id="explainer">
      <div class="container">
        <div class="explainer-head">
          <span class="uppercase text-gold">${esc(tr(CONFIG.explainer.label, lang))}</span>
          <h2>${esc(tr(CONFIG.explainer.heading, lang))}</h2>
          <p class="explainer-sub">${esc(tr(CONFIG.explainer.sub, lang))}</p>
        </div>
        <div class="explainer-frame">
          <video controls playsinline preload="none" poster="/img/quasar-explainer-poster.webp" width="1920" height="1080">
            <source src="/videos/quasar-explainer.mp4" type="video/mp4">
            <track kind="captions" src="/videos/quasar-explainer.en.vtt" srclang="en" label="English">
          </video>
        </div>
      </div>
    </section>

    ${renderVisualSection({ eyebrow: c.s1.ey, h2: c.s1.h2, intro: c.s1.intro, items: c.s1.items, imagePng: 'feat_web_arch.png', motion: renderVisualMotion('why', lang, 'quebec') })}
    ${renderVisualSection({ eyebrow: c.s2.ey, h2: c.s2.h2, intro: c.s2.intro, items: c.s2.items, imagePng: 'feat_marketing_seo.png', altBg: true, reverse: true, motion: renderVisualMotion('seo', lang, 'quebec') })}
    ${renderVisualSection({ eyebrow: c.s3.ey, h2: c.s3.h2, intro: c.s3.intro, items: c.s3.items, imagePng: 'feat_app_dash.png', motion: renderVisualMotion('booking', lang, 'quebec') })}
    ${renderVisualSection({ eyebrow: c.s4.ey, h2: c.s4.h2, intro: c.s4.intro, items: c.s4.items, imagePng: 'feat_ai_concierge.png', altBg: true, reverse: true, motion: renderVisualMotion('ai', lang, 'quebec') })}

    <section class="ind-section">
      <div class="container">
        <div class="ind-head ind-visual-head">
          <span class="uppercase text-gold">${esc(c.localEy)}</span>
          <h2>${esc(c.localH2)}</h2>
          <p>${c.localIntro}</p>
        </div>
        <div class="services-grid">
          ${CONFIG.clientsPage.showcase.items.map(item => `
          <article class="service-card">
            <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" class="service-image-header" tabindex="-1" aria-hidden="true">
              ${imgTag(item.image, { alt: `${item.title} — ${tr(item.desc, lang)}`, sizes: '(max-width:768px) 100vw, 460px' })}
            </a>
            <div class="service-content">
              <h3 style="margin-bottom:0.5rem;font-size:1.35rem;"><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a></h3>
              <p class="text-gold" style="margin-bottom:0.85rem;font-weight:500;">${esc(tr(item.desc, lang))}</p>
              <p class="text-muted" style="margin-bottom:1.25rem;">${esc(tr(item.detail, lang))}</p>
              <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc((isFr ? 'Voir le projet en ligne : ' : 'View live project: ') + item.title)}" style="color:var(--gold);font-weight:600;font-size:0.88rem;text-transform:uppercase;letter-spacing:0.05em;display:inline-flex;align-items:center;gap:0.5rem;margin-top:auto;">
                ${isFr ? 'Voir le projet en ligne' : 'View Live Project'} ${ICONS.arrow}
              </a>
            </div>
          </article>`).join('')}
        </div>
      </div>
    </section>

    <section class="of-section ind-alt" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(c.costEy)}</span>
          <h2>${esc(c.costH2)}</h2>
          <p>${c.costIntro}</p>
        </div>
        <div data-offer="${offerKeys.join(' ')}">${renderOfferCards(offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section" id="faq">
      <div class="container ind-faq">
        <div class="ind-head">
          <span class="uppercase text-gold">FAQ</span>
          <h2>${isFr ? 'Questions fréquentes' : 'Frequently Asked Questions'}</h2>
        </div>
        ${c.faq.map((f, n) => `
        <details${n ? '' : ' open'}>
          <summary>${esc(f.q)}</summary>
          <p>${esc(f.a)}</p>
        </details>`).join('')}
      </div>
    </section>

    ${renderContactSection(lang, { callback: isFr ? 'Rappel – Agence web Québec' : 'Callback – Quebec City Web Agency' })}
    ${renderRelatedServices('websites', lang)}
    <a href="/rdv?lang=${lang}" class="ind-sticky" data-sticky>${ICONS.calendar} ${esc(c.cta)}</a>`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: isFr ? 'Agence web à Québec — Sites web, SEO, Logiciels & IA' : 'Quebec City Web Agency — Websites, SEO, Custom Software & AI',
      serviceType: isFr ? 'Agence web Québec, conception de site web, SEO local et développement logiciel sur mesure' : 'Quebec City web design agency, local SEO, custom software and AI automation',
      description,
      provider: { '@id': `${BASE_URL}/#organization` },
      areaServed: [
        { '@type': 'City', name: 'Québec' },
        { '@type': 'City', name: 'Lévis' },
        { '@type': 'AdministrativeArea', name: 'Capitale-Nationale' },
        { '@type': 'AdministrativeArea', name: 'Portneuf' }
      ],
      url: `${BASE_URL}${ROUTES.quebecAgency[lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: c.faq.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a }
      }))
    }
  ];

  const html = renderLayout({
    routeKey: 'quebecAgency',
    lang,
    title,
    description,
    ogImagePng: 'hero_bg_quebec.png',
    preloadImg: '/img/hero_bg_quebec.webp',
    needsOfferJs: true,
    extraHead: `<style>${VISUAL_MOTION_CSS.replace(/\n/g, '')}</style><script src="/industry-motion.js?v=6" defer></script>`,
    schemas,
    mainHtml
  });

  // Page-specific Quebec City (418) local phone number & contact (Mathieu Rieg) — strictly on this page only
  return html
    .replaceAll('tel:15062337006', 'tel:14183261634')
    .replaceAll('tel:+15062337006', 'tel:+14183261634')
    .replaceAll('+1 506 233 7006', '+1 418 326 1634')
    .replaceAll('+1-506-233-7006', '+1-418-326-1634')
    .replace(
      '<li class="text-gold" style="font-size:1.1rem;font-weight:600;"><a href="tel:14183261634">+1 418 326 1634</a></li>',
      '<li class="text-gold" style="font-size:1.1rem;font-weight:600;"><a href="tel:14183261634">+1 418 326 1634</a></li><li style="color:var(--text-muted);font-size:0.88rem;margin-top:-0.45rem;">Mathieu Rieg</li>'
    );
}

function buildAboutPage(lang) {
  const isFr = lang === 'fr';
  const title = isFr
    ? 'À Propos de Solutions Quasar | Équipe Web, ERP & IA'
    : 'About Solutions Quasar | Web, Custom ERP & AI Team';
  const description = isFr
    ? 'Découvrez l’équipe de Solutions Quasar Inc. au Québec et au Nouveau-Brunswick : sites web bilingues, logiciels ERP sur mesure et automatisation IA.'
    : 'Meet the Solutions Quasar Inc. team in Quebec and New Brunswick building fast bilingual websites, custom ERP software and practical AI automation.';

  const a = CONFIG.about;
  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: isFr ? 'À Propos' : 'About Us' }
  ];

  const mainHtml = `
    <section class="hero-service hero-service-bg" style="background-image:url('${webpUrl('hero-desktop.png')}');padding-top:calc(var(--header-height) + 4.5rem);padding-bottom:4.5rem;min-height:62vh;display:flex;align-items:center;text-align:left;">
      <div class="container">
        <div style="max-width:820px;">
          ${renderBreadcrumbs(crumbs)}
          <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(a.hero.subtitle[lang])}</span>
          <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;">${esc(a.hero.h1[lang])}</h1>
          <p style="font-size:var(--body-lg);max-width:62ch;margin:0;color:var(--text-muted);">${esc(a.hero.desc[lang])}</p>
        </div>
      </div>
    </section>

    <section style="padding:var(--section-pad) 0;background:var(--bg-card);">
      <div class="container">
        <div style="max-width:780px;text-align:left;">
          <span class="uppercase text-gold">${esc(a.story.subtitle[lang])}</span>
          <h2 style="margin:0.5rem 0 1.5rem;">${esc(a.story.title[lang])}</h2>
          <p class="text-muted" style="font-size:1.1rem;line-height:1.75;margin-bottom:1.25rem;">${esc(a.story.p1[lang])}</p>
          <p class="text-muted" style="font-size:1.1rem;line-height:1.75;">${esc(a.story.p2[lang])}</p>
        </div>
      </div>
    </section>

    <section style="padding:var(--section-pad) 0;">
      <div class="container">
        <div style="text-align:left;margin-bottom:3rem;">
          <span class="uppercase text-gold">${esc(a.values.subtitle[lang])}</span>
          <h2>${esc(a.values.title[lang])}</h2>
        </div>
        <div class="why-grid">
          ${a.values.items.map(v => `
            <article class="why-card">
              <div class="why-content">
                <h3 style="margin:0 0 0.75rem;color:var(--gold);">${esc(v.title[lang])}</h3>
                <p class="text-muted">${esc(v.desc[lang])}</p>
              </div>
            </article>`).join('')}
        </div>
      </div>
    </section>

    <section style="padding:var(--section-pad) 0;background:var(--bg-card);">
      <div class="container">
        <div style="text-align:left;margin-bottom:3rem;">
          <span class="uppercase text-gold">${esc(a.team.subtitle[lang])}</span>
          <h2>${esc(a.team.title[lang])}</h2>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:2rem;">
          ${a.team.members.map(m => {
            const initials = m.name.split(' ').map(w => w[0]).join('');
            return `
            <article class="service-card" style="padding:2rem;text-align:center;">
              <div style="width:88px;height:88px;border-radius:50%;margin:0 auto 1.25rem;background:var(--bg-dark);border:1px solid var(--border-gold);display:flex;align-items:center;justify-content:center;font-size:1.8rem;font-weight:700;color:var(--gold);">${esc(initials)}</div>
              <h3 style="margin-bottom:0.35rem;">${esc(m.name)}</h3>
              <p class="text-gold" style="font-size:0.9rem;font-weight:600;margin-bottom:1rem;">${esc(m.role[lang])}</p>
              <p class="text-muted" style="font-size:0.95rem;">${esc(m.bio[lang])}</p>
            </article>`;
          }).join('')}
        </div>
      </div>
    </section>

    ${renderRelatedServices('about', lang)}
    ${renderContactSection(lang)}`;

  return renderLayout({
    routeKey: 'about',
    lang,
    title,
    description,
    ogImagePng: 'hero-desktop.png',
    preloadImg: webpUrl('hero-desktop.png'),
    schemas: [breadcrumbSchema(crumbs)],
    mainHtml
  });
}

function buildClientsPage(lang) {
  const isFr = lang === 'fr';
  const title = isFr
    ? 'Nos Réalisations & Projets Clients | Solutions Quasar'
    : 'Our Work & Client Projects | Solutions Quasar';
  const description = isFr
    ? 'Explorez les plateformes web, systèmes de réservation, portails institutionnels et applications sur mesure conçus par Solutions Quasar Inc.'
    : 'Explore real client websites, custom booking platforms, institutional portals and web applications engineered by Solutions Quasar Inc.';

  const cp = CONFIG.clientsPage;
  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: isFr ? 'Nos Réalisations' : 'Our Work' }
  ];

  const cards = cp.showcase.items.map(c => `
    <article class="service-card">
      <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" class="service-image-header" tabindex="-1" aria-hidden="true">
        ${imgTag(c.image, { alt: `${c.title} — ${tr(c.desc, lang)}`, sizes: '(max-width:768px) 100vw, 460px' })}
      </a>
      <div class="service-content">
        <h3 style="margin-bottom:0.5rem;font-size:1.5rem;"><a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.title)}</a></h3>
        <p class="text-gold" style="margin-bottom:1rem;font-weight:500;">${esc(tr(c.desc, lang))}</p>
        <p class="text-muted" style="margin-bottom:1.5rem;">${esc(tr(c.detail, lang))}</p>
        <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc((isFr ? 'Voir le projet en ligne : ' : 'View live project: ') + c.title)}" style="color:var(--gold);font-weight:600;font-size:0.9rem;text-transform:uppercase;letter-spacing:0.05em;display:inline-flex;align-items:center;gap:0.5rem;margin-top:auto;">
          ${isFr ? 'Voir le projet en ligne' : 'View Live Project'} ${ICONS.arrow}
        </a>
      </div>
    </article>`).join('');

  const mainHtml = `
    <section class="hero-service hero-service-bg" style="background-image:url('${webpUrl('hero-desktop.png')}');padding-top:calc(var(--header-height) + 4.5rem);padding-bottom:4.5rem;min-height:54vh;display:flex;align-items:center;text-align:left;">
      <div class="container">
        <div style="max-width:820px;">
          ${renderBreadcrumbs(crumbs)}
          <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(cp.hero.subtitle[lang])}</span>
          <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;">${esc(cp.hero.h1[lang])}</h1>
          <p style="font-size:var(--body-lg);max-width:62ch;margin:0;color:var(--text-muted);">${esc(cp.hero.desc[lang])}</p>
        </div>
      </div>
    </section>

    <section style="padding:var(--section-pad) 0;background:var(--bg-card);">
      <div class="container">
        <div style="text-align:left;margin-bottom:3rem;">
          <span class="uppercase text-gold">${esc(cp.showcase.subtitle[lang])}</span>
          <h2>${esc(cp.showcase.title[lang])}</h2>
        </div>
        <div class="services-grid" id="clients-grid">${cards}</div>
      </div>
    </section>

    ${renderRelatedServices('clients', lang)}
    ${renderContactSection(lang)}`;

  return renderLayout({
    routeKey: 'clients',
    lang,
    title,
    description,
    ogImagePng: 'hero-desktop.png',
    preloadImg: webpUrl('hero-desktop.png'),
    schemas: [breadcrumbSchema(crumbs)],
    mainHtml
  });
}

function buildLegalPage(routeKey, lang) {
  const isPrivacy = routeKey === 'privacy';
  const isFr = lang === 'fr';
  const data = isPrivacy ? CONFIG.privacy : CONFIG.terms;
  const title = isPrivacy
    ? (isFr ? 'Politique de Confidentialité | Solutions Quasar' : 'Privacy Policy | Solutions Quasar')
    : (isFr ? 'Conditions d’Utilisation | Solutions Quasar' : 'Terms of Service | Solutions Quasar');
  const description = isPrivacy
    ? (isFr ? 'Politique de confidentialité et normes de protection des données de Solutions Quasar Inc. (LPRPDE, Loi 25 du Québec).' : 'Privacy Policy and data protection standards for Solutions Quasar Inc. (PIPEDA and Quebec Law 25).')
    : (isFr ? 'Conditions générales d’utilisation et modalités de service de Solutions Quasar Inc.' : 'Terms of Service, billing terms, intellectual property, and contractual conditions for Solutions Quasar Inc.');

  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: data.title[lang] }
  ];

  const bodyHtml = isPrivacy ? `
    <section class="legal-section"><h2>${esc(data.intro_title[lang])}</h2><p>${esc(data.intro_desc[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.collect_title[lang])}</h2><p>${esc(data.collect_p1[lang])}</p><p>${esc(data.collect_p2[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.use_title[lang])}</h2><p>${esc(data.use_desc[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.thirdparty_title[lang])}</h2><p>${esc(data.thirdparty_desc[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.messaging_title[lang])}</h2><p>${esc(data.messaging_desc[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.calendar_title[lang])}</h2><p>${esc(data.calendar_desc[lang])}</p><p>${esc(data.calendar_store[lang])}</p><p>${esc(data.calendar_limited[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.security_title[lang])}</h2><p>${esc(data.security_desc[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.rights_title[lang])}</h2><p>${esc(data.rights_desc[lang])}</p><h3>${esc(data.deletion_title[lang])}</h3><p>${esc(data.deletion_desc[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.contact_title[lang])}</h2><p>${esc(data.contact_desc[lang])}</p></section>
  ` : `
    <section class="legal-section"><h2>${esc(data.intro_title[lang])}</h2><p>${esc(data.intro_p1[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.services_title[lang])}</h2><p>${esc(data.services_p1[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.ip_title[lang])}</h2><p>${esc(data.ip_p1[lang])}</p><p>${esc(data.ip_p2[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.payment_title[lang])}</h2><p>${esc(data.payment_p1[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.sms_title[lang])}</h2><p>${esc(data.sms_p1[lang])}</p><p>${esc(data.sms_p2[lang])}</p><p>${esc(data.sms_p3[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.acceptable_title[lang])}</h2><p>${esc(data.acceptable_p1[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.liability_title[lang])}</h2><p>${esc(data.liability_p1[lang])}</p><p>${esc(data.liability_p2[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.confidentiality_title[lang])}</h2><p>${esc(data.confidentiality_p1[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.termination_title[lang])}</h2><p>${esc(data.termination_p1[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.governing_title[lang])}</h2><p>${esc(data.governing_p1[lang])}</p></section>
    <section class="legal-section"><h2>${esc(data.contact_title[lang])}</h2><p>${esc(data.contact_p1[lang])}</p></section>
  `;

  const mainHtml = `
    <article style="padding:calc(var(--header-height) + 4rem) 0 5rem;">
      <div class="container" style="max-width:860px;">
        ${renderBreadcrumbs(crumbs)}
        <span class="uppercase text-gold" style="display:block;text-align:center;margin-bottom:0.5rem;">${esc(data.badge[lang])}</span>
        <h1 style="text-align:center;font-size:var(--h1);margin-bottom:0.75rem;">${esc(data.title[lang])}</h1>
        <p class="text-muted" style="text-align:center;margin-bottom:3rem;">${esc(data.updated[lang])}</p>
        <div class="legal-body" style="display:flex;flex-direction:column;gap:2rem;line-height:1.75;color:var(--text-muted);">
          ${bodyHtml}
        </div>
        <div style="margin-top:3rem;display:flex;gap:1.5rem;flex-wrap:wrap;align-items:center;">
          <a href="${ROUTES.home[lang]}" class="btn-primary">${esc(data.cta[lang])}</a>
          <a href="${isPrivacy ? ROUTES.terms[lang] : ROUTES.privacy[lang]}" class="text-gold" style="text-decoration:underline;">${isPrivacy ? esc(CONFIG.footer.terms[lang]) : esc(CONFIG.footer.privacy[lang])}</a>
        </div>
      </div>
    </article>`;

  return renderLayout({
    routeKey,
    lang,
    title,
    description,
    ogImagePng: 'hero-desktop.png',
    extraHead: '<style>.legal-section h2{color:var(--text-main);font-size:1.35rem;margin-bottom:0.65rem;}.legal-section h3{color:var(--gold);font-size:1.05rem;margin:1rem 0 0.5rem;}.legal-section p{margin-bottom:0.75rem;}</style>',
    schemas: [breadcrumbSchema(crumbs)],
    mainHtml
  });
}

function build404Page() {
  const logoInfo = IMG['logo.png'] || { width: 240, height: 236, webp: '/img/logo.webp' };
  return `<!DOCTYPE html>
<html lang="en" data-ssr="1">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <meta name="color-scheme" content="dark">
    <title>404 — Page Not Found | Solutions Quasar</title>
    <meta name="robots" content="noindex, follow">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <style>${INLINE_CSS}</style>
    <script src="/site-runtime.min.js?v=6" defer></script>
</head>

<body id="top">
${renderHeader('home', 'en')}
    <main>
      <section style="min-height:78vh;display:flex;align-items:center;justify-content:center;text-align:center;padding:calc(var(--header-height) + 2rem) 0;">
        <div class="container">
          <h1 style="font-size:clamp(5rem,14vw,8rem);line-height:1;margin:0 0 1rem;background:linear-gradient(135deg,#fff 20%,var(--gold) 100%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;">404</h1>
          <h2 style="margin-bottom:1.25rem;color:var(--gold);">Page Not Found / Page introuvable</h2>
          <p class="text-muted" style="max-width:520px;margin:0 auto 2.5rem;font-size:1.1rem;">The page you are looking for has moved or no longer exists. La page demandée a été déplacée ou n’existe plus.</p>
          <div style="display:flex;gap:1rem;justify-content:center;flex-wrap:wrap;">
            <a href="/" class="btn-primary">Return to Home (EN)</a>
            <a href="/fr/" class="btn-primary">Retour à l’accueil (FR)</a>
          </div>
        </div>
      </section>
    </main>
${renderFooter('home', 'en')}
</body>

</html>
`;
}

// Service page definitions
const SERVICE_PAGES = [
  {
    routeKey: 'websites',
    heroBgPng: 'hero_bg_websites.png',
    heroData: CONFIG.websites.hero,
    title: { en: 'Professional & Bilingual Website Design | Solutions Quasar', fr: 'Création de Sites Web Professionnels & Bilingues | Solutions Quasar' },
    description: { en: 'Custom-coded, mobile-first bilingual website design and small business web development for firms across Canada and the US. Fast loads, clean SEO, built to convert.', fr: 'Conception de sites web professionnels bilingues sur mesure pour PME et cabinets au Canada et aux États-Unis. Ultra-rapides, mobiles d’abord et optimisés SEO.' },
    serviceName: { en: 'Professional & Bilingual Website Design', fr: 'Création de Sites Web Professionnels & Bilingues' },
    serviceType: { en: 'Professional website design and bilingual small business website development', fr: 'Création de sites web professionnels et développement web bilingue pour PME' },
    features: [
      { data: CONFIG.websites.features.arch, image: 'feat_web_arch.png' },
      { data: CONFIG.websites.features.speed, image: 'feat_web_speed.png' },
      { data: CONFIG.websites.features.mobile, image: 'feat_web_mobile.png' },
      { data: CONFIG.websites.features.seo, image: 'feat_web_seo.png' },
    ],
    offerKeys: ['site_launch', 'site_service_page', 'domain', 'mailbox'],
    offerHead: { en: 'Bilingual website, launch SEO and essentials.', fr: 'Site bilingue, SEO de lancement et essentiels.' }
  },
  {
    routeKey: 'apps',
    heroBgPng: 'hero_bg_apps.png',
    heroData: CONFIG.apps.hero,
    title: { en: 'Custom Web Application & ERP Development | Solutions Quasar', fr: 'Applications Web & ERP Sur Mesure | Solutions Quasar' },
    description: { en: 'Custom web application development, custom ERP systems, secure client portals and business process automation built for growing businesses in Canada and the US.', fr: 'Développement d’applications web sur mesure, ERP Quasar, portails clients sécurisés et automatisation des processus d’affaires au Canada et aux États-Unis.' },
    serviceName: { en: 'Custom Web Application & ERP Development', fr: 'Applications Web & ERP Sur Mesure' },
    serviceType: { en: 'Custom web application development, custom ERP development and business process automation', fr: 'Développement d’applications web, ERP sur mesure et automatisation des processus d’affaires' },
    features: [
      { data: CONFIG.apps.features.workflow, image: 'feat_app_workflow.png' },
      { data: CONFIG.apps.features.portal, image: 'feat_app_portal.png' },
      { data: CONFIG.apps.features.dash, image: 'feat_app_dash.png' },
      { data: CONFIG.apps.features.security, image: 'feat_app_security.png' },
    ],
    offerKeys: ['erp_core', 'chat_internal', 'voice_internal'],
    offerHead: { en: 'Quasar ERP core and internal AI assistants.', fr: 'Socle ERP Quasar et assistants internes.' }
  },
  {
    routeKey: 'ai',
    heroBgPng: 'hero_bg_ai.png',
    heroData: CONFIG.ai.hero,
    title: { en: 'AI Receptionists, Voice Agents & Automation | Solutions Quasar', fr: 'Réceptionnistes IA, Agents Vocaux & Automatisation | Solutions Quasar' },
    description: { en: '24/7 bilingual AI receptionist services, website chatbots, AI voice agents and business process automation integrated with your booking calendar and ERP.', fr: 'Réceptionnistes IA bilingues 24/7, agents vocaux IA, chatbots et automatisation des processus connectés à votre calendrier de réservation et ERP.' },
    serviceName: { en: 'AI Receptionists, Voice Agents & Automation', fr: 'Réceptionnistes IA & Agents Vocaux' },
    serviceType: { en: 'AI receptionist services, AI voice agents and business process automation', fr: 'Services de réceptionniste IA, agents vocaux IA et automatisation d’entreprise' },
    features: [
      { data: CONFIG.ai.features.concierge, image: 'feat_ai_concierge.png' },
      { data: CONFIG.ai.features.docs, image: 'feat_ai_docs.png' },
      { data: CONFIG.ai.features.score, image: 'feat_ai_score.png' },
      { data: CONFIG.ai.features.content, image: 'feat_ai_content.png' },
    ],
    offerKeys: ['chat_site', 'voice_site', 'assist_booking', 'chat_internal', 'voice_internal'],
    offerHead: { en: 'Bilingual AI chatbots, voice agents and booking.', fr: 'Chatbots bilingues, agents vocaux et prise de rendez-vous.' }
  },
  {
    routeKey: 'marketing',
    heroBgPng: 'hero_bg_marketing.png',
    heroData: CONFIG.marketing.hero,
    title: { en: 'SEO, Google Ads & Digital Marketing | Solutions Quasar', fr: 'SEO, Google Ads & Marketing Numérique | Solutions Quasar' },
    description: { en: 'Technical SEO, local search optimization, Google Search Ads management and managed B2B email outreach to capture qualified clients across Canada and the US.', fr: 'Référencement naturel (SEO), campagnes Google Ads ciblées et prospection B2B gérée pour attirer des clients qualifiés au Canada et aux États-Unis.' },
    serviceName: { en: 'SEO & Google Ads Services', fr: 'SEO & Campagnes Google Ads' },
    serviceType: { en: 'Search engine optimization and Google Ads campaign management', fr: 'Référencement naturel SEO et gestion de campagnes Google Ads' },
    features: [
      { data: CONFIG.marketing.features.seo, image: 'feat_marketing_seo.png' },
      { data: CONFIG.marketing.features.ads, image: 'feat_marketing_ads.png' },
      { data: CONFIG.marketing.features.social, image: 'feat_marketing_social.png' },
      { data: CONFIG.marketing.features.analytics, image: 'feat_marketing_analytics.png' },
    ],
    offerKeys: ['ads_search', 'outreach_essential', 'site_service_page'],
    offerHead: { en: 'Google Search ads, managed outreach and service pages.', fr: 'Google Search, prospection gérée et pages de service.' }
  },
  {
    routeKey: 'seoGrowth',
    heroBgPng: 'hero_bg_marketing.png',
    heroData: CONFIG.seoGrowth.hero,
    title: { en: 'Website Redesign & Launch SEO Strategy | Solutions Quasar', fr: 'Refonte de Site Web & Stratégie SEO | Solutions Quasar' },
    description: { en: 'Already have a website? Turn it into a client acquisition tool with a bilingual redesign, 301 redirects, launch SEO, service pages and Google Search ads.', fr: 'Vous avez déjà un site web ? Transformez-le en outil d’acquisition client avec une refonte bilingue, redirections 301, SEO de lancement et Google Search.' },
    serviceName: { en: 'Website Redesign & Launch SEO', fr: 'Refonte de Site Web & SEO' },
    serviceType: { en: 'Website redesign, technical SEO and Google Search advertising', fr: 'Refonte de site web, SEO technique et publicité Google Search' },
    features: [],
    offerKeys: ['site_launch', 'site_service_page', 'domain', 'mailbox', 'ads_search'],
    offerHead: { en: 'Redesign, search ranking and advertising.', fr: 'Refonte, référencement et publicité.' }
  },
  {
    routeKey: 'mobile',
    heroBgPng: 'hero_bg_mobile.png',
    heroData: CONFIG.mobile.hero,
    title: { en: 'Custom Mobile App Development (iOS & Android) | Quasar', fr: 'Applications Mobiles iOS & Android | Solutions Quasar' },
    description: { en: 'Native and cross-platform iOS & Android mobile apps for businesses, connected to your web platform and ERP with App Store & Google Play support.', fr: 'Conception d’applications mobiles iOS et Android natives et multiplateformes connectées à votre plateforme web et votre ERP.' },
    serviceName: { en: 'Mobile App Development', fr: 'Développement d’Applications Mobiles' },
    serviceType: { en: 'Native and cross-platform mobile application development', fr: 'Développement d’applications mobiles natives et multiplateformes' },
    features: [
      { data: CONFIG.mobile.features.native, image: 'feat_mobile_native.png' },
      { data: CONFIG.mobile.features.cross, image: 'feat_mobile_cross.png' },
      { data: CONFIG.mobile.features.ux, image: 'feat_mobile_ui.png' },
      { data: CONFIG.mobile.features.store, image: 'feat_mobile_store.png' },
    ],
    offerKeys: null
  }
];

const CHANGED_FILES = new Set();

function writeOut(relPath, content) {
  const full = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const prev = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
  if (prev !== content) {
    CHANGED_FILES.add(relPath.replace(/\\/g, '/'));
    fs.writeFileSync(full, content, 'utf8');
  }
}

function readPrevLastmod() {
  const map = new Map();
  const smPath = path.join(ROOT, 'sitemap.xml');
  if (!fs.existsSync(smPath)) return map;
  const xml = fs.readFileSync(smPath, 'utf8');
  for (const m of xml.matchAll(/<url>[\s\S]*?<loc>([^<]+)<\/loc>[\s\S]*?<lastmod>([^<]+)<\/lastmod>[\s\S]*?<\/url>/g)) {
    map.set(m[1].trim(), m[2].trim());
  }
  return map;
}

function generateSitemap() {
  const prevLastmod = readPrevLastmod();
  const urlBlocks = [];
  for (const r of Object.values(ROUTES)) {
    const enAbs = `${BASE_URL}${r.en}`;
    const frAbs = `${BASE_URL}${r.fr}`;
    const pairs = [
      { loc: enAbs, file: r.enFile },
      { loc: frAbs, file: r.frFile }
    ];
    for (const { loc, file } of pairs) {
      const lastmod = CHANGED_FILES.has(file) ? TODAY : (prevLastmod.get(loc) || TODAY);
      urlBlocks.push(`  <url>
    <loc>${loc}</loc>
    <xhtml:link rel="alternate" hreflang="en-CA" href="${enAbs}" />
    <xhtml:link rel="alternate" hreflang="fr-CA" href="${frAbs}" />
    <xhtml:link rel="alternate" hreflang="en" href="${enAbs}" />
    <xhtml:link rel="alternate" hreflang="fr" href="${frAbs}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${enAbs}" />
    <lastmod>${lastmod}</lastmod>
    <changefreq>${r.changefreq}</changefreq>
    <priority>${r.priority}</priority>
  </url>`);
    }
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlBlocks.join('\n')}
</urlset>
`;
  writeOut('sitemap.xml', xml);
}

function buildSeoGrowthPage(lang) {
  const isFr = lang === 'fr';
  const title = isFr
    ? 'Refonte de site web professionnel & SEO | Solutions Quasar'
    : 'Website Redesign Services & SEO | Solutions Quasar';
  const description = isFr
    ? 'Modernisez votre site web avec une refonte rapide, professionnelle et optimisée pour Google. Demandez votre audit gratuit.'
    : 'Transform your outdated website into a fast, modern, SEO-optimized website designed to attract more customers. Request your free website audit.';
  const serviceName = isFr
    ? 'Refonte de site web professionnel & SEO'
    : 'Website Redesign Services & SEO';
  const serviceType = isFr
    ? 'Refonte site internet, modernisation site web et refonte SEO'
    : 'Professional website redesign, business website redesign and SEO website redesign';

  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: 'Services', url: `${ROUTES.home[lang]}#services` },
    { name: serviceName }
  ];

  const links = {
    websites: ROUTES.websites[lang],
    marketing: ROUTES.marketing[lang],
    clients: ROUTES.clients[lang],
    pricing: ROUTES.pricing[lang]
  };

  const copy = isFr ? {
    heroTag: 'Refonte de site web & SEO',
    heroH1: 'Refonte de site web pour attirer davantage de clients',
    heroDesc: "Votre site actuel est lent, vieillissant ou ne génère pas assez de demandes ? Nous réalisons une refonte de site web professionnel rapide, moderne et structurée pour le référencement naturel.",
    heroCta: 'Demander mon audit gratuit',
    whyEyebrow: 'Diagnostic',
    whyH2: 'Pourquoi refaire son site web ?',
    whyIntro: `Une <strong>refonte site internet</strong> devient indispensable dès que votre présence en ligne freine vos ventes au lieu de les soutenir. Si vous lancez un tout nouveau projet, consultez plutôt notre page dédiée à la <a href="${links.websites}" class="ind-link">conception de site web professionnel</a>.`,
    whyItems: [
      { h3: 'Un design dépassé qui réduit la confiance', p: "Les visiteurs jugent votre sérieux en quelques secondes. Un site daté ou mal adapté au téléphone pousse vos prospects vers des concurrents plus crédibles." },
      { h3: 'Des temps de chargement trop lents sur mobile', p: "Les thèmes lourds et les extensions accumulées ralentissent l'affichage, font grimper le taux de rebond et nuisent à la visibilité sur Google." },
      { h3: 'Un parcours confus qui ne convertit pas', p: "Sans proposition de valeur claire ni appels à l'action directs, vos visiteurs quittent la page sans appeler ni demander de soumission." },
      { h3: 'Une structure technique qui bloque le SEO', p: "Titres mal hiérarchisés, pages non indexées ou contenu trop générique empêchent les moteurs de recherche de comprendre clairement vos services." }
    ],
    benEyebrow: 'Impact commercial & opérationnel',
    benH2: "Les bénéfices d'une refonte professionnelle",
    benIntro: `Une <strong>modernisation site web</strong> bien exécutée transforme un coût fixe en véritable canal d'acquisition. Découvrez aussi des exemples concrets dans <a href="${links.clients}" class="ind-link">nos réalisations clients</a>.`,
    benItems: [
      { h3: 'Vitesse et performance technique mesurables', p: "Architecture légère codée sur mesure, images WebP optimisées et chargement rapide sur mobile comme sur ordinateur." },
      { h3: 'Plus de demandes qualifiées', p: "Messages orientés client, pages de services structurées et formulaires sécurisés conçus pour convertir vos visiteurs en appels et rendez-vous." },
      { h3: 'Fondations SEO prêtes pour la croissance', p: "Balisage sémantique H1–H3, données structurées JSON-LD, architecture bilingue propre et suivi GA4 + Search Console dès le lancement." },
      { h3: 'Un outil évolutif et simple à faire grandir', p: "Ajoutez facilement de nouvelles pages de services, des campagnes Google Ads ou un assistant IA au fil de votre croissance." }
    ],
    seoEyebrow: 'Migration sécurisée',
    seoH2: 'Comment préserver son référencement lors d’une refonte ?',
    seoIntro: `Une <strong>refonte SEO</strong> demande une méthode rigoureuse. Aucun prestataire sérieux ne peut garantir le maintien exact de chaque position sur Google — l'algorithme évolue en continu — mais un protocole technique strict réduit fortement les risques de perte de trafic et renforce votre potentiel organique. Pour aller plus loin en acquisition, explorez nos services <a href="${links.marketing}" class="ind-link">SEO & Google Ads</a>.`,
    seoItems: [
      { h3: 'Inventaire complet des URLs existantes', p: "Nous recensons vos pages indexées et vos pages les plus visitées avant toute modification afin de ne laisser aucune adresse importante en erreur 404." },
      { h3: 'Plan de redirections permanentes 301', p: "Chaque ancienne URL qui change est redirigée en 301 vers sa page équivalente la plus pertinente pour transmettre un maximum de signaux aux moteurs de recherche." },
      { h3: 'Préservation et amélioration du contenu clé', p: "Nous conservons les sujets qui génèrent déjà des impressions tout en clarifiant les titres, les ancres internes et les données structurées." },
      { h3: 'Suivi post-lancement dans Search Console', p: "Soumission immédiate du nouveau sitemap XML, vérification de l'indexation et bilan à 30 jours pour corriger rapidement toute anomalie." }
    ],
    procEyebrow: 'Méthode claire',
    procH2: 'Notre processus de refonte',
    procIntro: "Un déroulement structuré en quatre étapes, sans surprise ni jargon technique, de l'audit initial jusqu'au suivi après mise en ligne.",
    procSteps: [
      { h3: 'Audit gratuit & inventaire SEO', p: "Analyse de votre site actuel : vitesse mobile, structure des pages, URLs indexées, points de friction et priorités de conversion." },
      { h3: 'Architecture, rédaction & design', p: "Définition de l'arborescence, des textes orientés clients et d'un design sur mesure fidèle à votre positionnement." },
      { h3: 'Développement, 301 & tests', p: "Intégration rapide, mise en place des redirections 301, tests multi-appareils, formulaires anti-pourriel et configuration GA4 / Search Console." },
      { h3: 'Mise en ligne & bilan à 30 jours', p: "Déploiement sans coupure inutile, soumission du sitemap et revue des performances 30 jours après le lancement." }
    ],
    costEyebrow: 'Tarification transparente',
    costH2: 'Combien coûte une refonte de site web ?',
    costIntro: `Le <strong>prix d'une refonte de site web</strong> dépend du nombre de pages de services, des besoins bilingues et des options d'acquisition (SEO avancé, Google Search Ads). Voici nos tarifs fixes réels — ou consultez la <a href="${links.pricing}" class="ind-link">grille complète de nos tarifs</a>.`,
    faqEyebrow: 'Questions courantes',
    faqH2: 'Questions fréquentes',
    faqs: [
      { q: 'Vais-je perdre mon référencement Google pendant la refonte ?', a: "Aucune agence honnête ne peut promettre des positions garanties sur Google, car les moteurs ajustent leurs classements à chaque mise à jour. En revanche, notre protocole de refonte SEO (inventaire d'URLs, redirections 301, conservation des contenus stratégiques et suivi Search Console) limite fortement les fluctuations et pose des bases plus solides sur le long terme." },
      { q: 'Combien de temps prend une refonte de site web professionnel ?', a: "Selon le nombre de pages et la rapidité de validation des contenus, une refonte complète se réalise généralement en quelques semaines, avec un calendrier clair défini dès le départ." },
      { q: 'Que comprend le tarif de base d’une refonte ?', a: "Le forfait de base inclut la refonte bilingue complète, la structure technique SEO de lancement, jusqu'à 20 redirections 301, la configuration de Google Search Console et GA4, ainsi qu'un bilan à 30 jours. Les pages de services additionnelles et campagnes Google Ads sont en option à prix fixe." },
      { q: 'Puis-je conserver mon nom de domaine et mes courriels actuels ?', a: "Oui. Votre nom de domaine et vos boîtes courriel existantes restent intacts ; nous coordonnons la bascule DNS proprement pour éviter toute interruption de messagerie." },
      { q: 'Proposez-vous un audit avant de m’engager ?', a: "Oui. Vous pouvez demander un audit gratuit via le formulaire ci-dessous : nous passons en revue votre site actuel et vous présentons les améliorations prioritaires sans engagement." }
    ]
  } : {
    heroTag: 'Website Redesign & SEO',
    heroH1: 'Website Redesign Services That Turn Visitors Into Customers',
    heroDesc: 'Already have a website that feels outdated, loads slowly, or fails to bring consistent leads? We deliver a fast, professional website redesign engineered for search visibility and conversions.',
    heroCta: 'Request Your Free Website Audit',
    whyEyebrow: 'Diagnosis',
    whyH2: 'Why redesign your website?',
    whyIntro: `A <strong>business website redesign</strong> becomes essential when your current site holds back revenue instead of supporting it. Launching from scratch? Explore our dedicated <a href="${links.websites}" class="ind-link">professional website design services</a>.`,
    whyItems: [
      { h3: 'An outdated design that erodes trust', p: 'Prospects evaluate your credibility in seconds. A dated layout or clunky mobile experience quietly pushes qualified buyers toward competitors.' },
      { h3: 'Slow mobile load times and template bloat', p: 'Heavy themes and stacked plugins slow down page rendering, increase bounce rates, and hold back organic search performance.' },
      { h3: 'Weak messaging and unclear conversion paths', p: 'When visitors cannot immediately see what you do or how to contact you, traffic fails to turn into calls, quotes, or booked consultations.' },
      { h3: 'Technical SEO gaps limiting visibility', p: 'Missing heading hierarchy, unindexed pages, or generic copy prevent Google from matching your site to high-intent commercial searches.' }
    ],
    benEyebrow: 'Commercial & Operational Impact',
    benH2: 'The benefits of a professional website redesign',
    benIntro: `Partnering with a custom <strong>website redesign company</strong> turns a static brochure into a measurable lead channel. See live examples of our builds in <a href="${links.clients}" class="ind-link">our client work</a>.`,
    benItems: [
      { h3: 'Fast load times and lean architecture', p: 'Custom-coded pages, optimized WebP assets, and clean mobile performance built for real-world browsing speed.' },
      { h3: 'Higher-converting user journeys', p: 'Clear value propositions, focused service pages, and frictionless contact and booking paths designed to generate qualified inquiries.' },
      { h3: 'Clean technical SEO foundations', p: 'Proper H1–H3 structure, JSON-LD structured data, bilingual-ready architecture, and GA4 + Search Console tracking from day one.' },
      { h3: 'Built to grow with your business', p: 'Easily add dedicated service pages, Google Search campaigns, or AI assistants without rebuilding your entire site.' }
    ],
    seoEyebrow: 'Safe Migration',
    seoH2: 'How to protect your SEO during a website redesign',
    seoIntro: `An <strong>SEO website redesign</strong> requires disciplined technical migration. No honest agency can guarantee that every Google ranking will stay identical—search algorithms fluctuate continuously—but rigorous migration practices minimize traffic risk and build stronger long-term visibility. To accelerate acquisition further, explore our <a href="${links.marketing}" class="ind-link">SEO & Google Ads services</a>.`,
    seoItems: [
      { h3: 'Full inventory of existing URLs', p: 'We audit every indexed page and top-performing URL before changing anything so valuable links and pages never break into 404 errors.' },
      { h3: 'Permanent 301 redirect mapping', p: 'Every changed URL is mapped with a permanent 301 redirect to its closest new equivalent to preserve equity and guide search crawlers cleanly.' },
      { h3: 'Preserving and strengthening core content', p: 'We keep the topics already earning search impressions while sharpening titles, internal anchor text, and structured metadata.' },
      { h3: 'Post-launch Search Console monitoring', p: 'Immediate XML sitemap submission, indexing checks, and a 30-day review to catch crawl issues early and measure conversion performance.' }
    ],
    procEyebrow: 'Clear Methodology',
    procH2: 'Our website redesign process',
    procIntro: 'A structured four-step workflow designed for clarity, speed, and zero unnecessary downtime—from your free audit to post-launch review.',
    procSteps: [
      { h3: 'Free audit & SEO inventory', p: 'We review your current site’s mobile speed, page structure, indexed URLs, and conversion bottlenecks to map clear priorities.' },
      { h3: 'Structure, copy & custom design', p: 'We plan the new sitemap, sharpen commercial messaging, and design a clean, modern layout aligned with your brand.' },
      { h3: 'Custom build, 301s & QA', p: 'We code the new pages, configure 301 redirects, test across devices, and wire up secure forms, GA4, and Search Console.' },
      { h3: 'Launch & 30-day review', p: 'Smooth DNS cutover, sitemap submission, and a 30-day snapshot reviewing search visibility and incoming leads.' }
    ],
    costEyebrow: 'Transparent Fixed Pricing',
    costH2: 'How much does a website redesign cost?',
    costIntro: `Your <strong>website redesign cost</strong> depends on the number of dedicated service pages and whether you add paid search or extra integrations. Below are our real fixed prices—or view our complete <a href="${links.pricing}" class="ind-link">pricing page</a>.`,
    faqEyebrow: 'Common Questions',
    faqH2: 'Frequently Asked Questions',
    faqs: [
      { q: 'Will a website redesign hurt my Google rankings?', a: 'No responsible agency can promise guaranteed Google rankings, as search results naturally shift after structural updates. However, following strict SEO website redesign practices—URL audits, 301 redirect mapping, clean metadata, and Search Console monitoring—minimizes disruption and sets up stronger long-term performance.' },
      { q: 'How long does a professional website redesign take?', a: 'Depending on the number of pages and content review turnaround, most business website redesigns are completed within a few weeks on a clear milestone schedule.' },
      { q: 'What is included in the base website redesign package?', a: 'The base package includes a custom bilingual redesign, launch technical SEO, up to 20 permanent 301 redirects, Google Search Console and GA4 setup, and a 30-day post-launch check. Extra service pages and Google Search Ads are optional at fixed prices.' },
      { q: 'Do I keep my existing domain name and business emails?', a: 'Yes. Your domain and email accounts stay intact—we coordinate the DNS switch carefully so your inbox experiences zero downtime.' },
      { q: 'Can I get a website audit before committing?', a: 'Yes. Request a free website audit using the form below and we will review your current site’s speed, SEO structure, and conversion opportunities with no obligation.' }
    ]
  };

  const offerKeys = ['site_launch', 'site_service_page', 'domain', 'mailbox', 'ads_search'];

  const mainHtml = `
    <section class="hero-service hero-service-bg" style="background-image:url('${webpUrl('hero_bg_marketing.png')}');padding-top:calc(var(--header-height) + 4.5rem);padding-bottom:4.5rem;min-height:72vh;display:flex;align-items:center;text-align:left;">
      <div class="container">
        <div style="max-width:820px;">
          <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(copy.heroTag)}</span>
          <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;">${esc(copy.heroH1)}</h1>
          <p style="font-size:var(--body-lg);color:var(--text-muted);max-width:60ch;margin:0 0 2rem;">${esc(copy.heroDesc)}</p>
          <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(copy.heroCta)}</a>
        </div>
      </div>
    </section>

    ${renderVisualSection({ eyebrow: copy.whyEyebrow, h2: copy.whyH2, intro: copy.whyIntro, items: copy.whyItems, imagePng: 'feat_web_speed.png', altBg: true })}
    ${renderVisualSection({ eyebrow: copy.benEyebrow, h2: copy.benH2, intro: copy.benIntro, items: copy.benItems, imagePng: 'feat_conversion.png', reverse: true })}
    ${renderVisualSection({ eyebrow: copy.seoEyebrow, h2: copy.seoH2, intro: copy.seoIntro, items: copy.seoItems, imagePng: 'feat_web_seo.png', altBg: true })}

    <section class="ind-section">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.procEyebrow)}</span>
          <h2>${esc(copy.procH2)}</h2>
          <p>${esc(copy.procIntro)}</p>
        </div>
        <ol class="ind-steps">
          ${copy.procSteps.map(st => `<li><h3>${esc(st.h3)}</h3><p>${esc(st.p)}</p></li>`).join('')}
        </ol>
      </div>
    </section>

    <section class="of-section ind-alt" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(copy.costEyebrow)}</span>
          <h2>${esc(copy.costH2)}</h2>
          <p>${copy.costIntro}</p>
        </div>
        <div data-offer="${offerKeys.join(' ')}">${renderOfferCards(offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.faqEyebrow)}</span>
          <h2>${esc(copy.faqH2)}</h2>
        </div>
        <div class="ind-faq">
          ${copy.faqs.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
        </div>
      </div>
    </section>

    ${renderRelatedServices('seoGrowth', lang)}
    ${renderContactSection(lang)}`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: serviceName,
      serviceType,
      description,
      provider: { '@id': `${BASE_URL}/#organization` },
      url: `${BASE_URL}${ROUTES.seoGrowth[lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: copy.faqs.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a }
      }))
    }
  ];

  return renderLayout({
    routeKey: 'seoGrowth',
    lang,
    title,
    description,
    ogImagePng: 'hero_bg_marketing.png',
    preloadImg: webpUrl('hero_bg_marketing.png'),
    needsOfferJs: true,
    schemas,
    mainHtml
  });
}

function buildWebsitesPage(lang) {
  const isFr = lang === 'fr';
  const title = isFr
    ? 'Conception de sites web professionnels | Solutions Quasar'
    : 'Small Business Web Design Services | Solutions Quasar';
  const description = isFr
    ? 'Faites concevoir un site web professionnel, rapide et optimisé pour Google. Transformez vos visiteurs en clients avec Solutions Quasar.'
    : 'Custom website design for businesses. Get a fast, professional, SEO-optimized website built to attract customers and grow your business.';
  const serviceName = isFr
    ? 'Conception de sites web professionnels'
    : 'Small Business Web Design Services';
  const serviceType = isFr
    ? 'Création de site web, conception de site internet, site web sur mesure et site web bilingue pour PME'
    : 'Small business website design, professional website design, custom website design and SEO-friendly bilingual web design';

  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: 'Services', url: `${ROUTES.home[lang]}#services` },
    { name: serviceName }
  ];

  const links = {
    redesign: ROUTES.seoGrowth[lang],
    pricing: ROUTES.pricing[lang],
    seo: ROUTES.marketing[lang],
    clients: ROUTES.clients[lang],
    plumbers: ROUTES.ind_plumbers ? ROUTES.ind_plumbers[lang] : (isFr ? '/fr/sites-web/plombiers.html' : '/websites/plumbers.html')
  };

  const copy = isFr ? {
    heroTag: 'Création de site web sur mesure',
    heroH1: 'Conception de sites web professionnels qui attirent des clients',
    heroDesc: "Nous réalisons la création de site web rapide, clair et bilingue conçu pour les entreprises qui veulent gagner en crédibilité et recevoir des demandes qualifiées chaque semaine.",
    heroCta: 'Réserver un appel découverte',
    whyEyebrow: 'Enjeu commercial',
    whyH2: 'Pourquoi investir dans un site web professionnel ?',
    whyIntro: `Avant de vous appeler ou de demander un devis, vos futurs clients consultent votre site sur leur téléphone. Une <strong>conception de site internet</strong> soignée transforme cette première impression en avantage commercial immédiat. Vous avez déjà un site qui freine vos résultats ? Consultez notre page <a href="${links.redesign}" class="ind-link">refonte de site web & SEO</a>.`,
    whyItems: [
      { h3: 'Crédibilité immédiate dès les premières secondes', p: "Un design propre, moderne et aligné sur la qualité réelle de votre entreprise rassure vos prospects avant même le premier appel." },
      { h3: 'Expérience fluide sur téléphone', p: "La majorité des visiteurs naviguent sur mobile. Vos services, votre numéro et votre formulaire restent lisibles et accessibles en un geste." },
      { h3: 'Indépendance face aux modèles génériques', p: "Pas de thème lourd identique à vos concurrents ni d'extensions fragiles : votre site web sur mesure reste rapide, fiable et durable." },
      { h3: 'Vitrine active 24 heures sur 24', p: "Votre site répond aux questions essentielles, présente vos offres clairement et capte des demandes même en dehors de vos heures d'ouverture." }
    ],
    svcEyebrow: 'Notre savoir-faire',
    svcH2: 'Notre service de conception de sites web sur mesure',
    svcIntro: "Chaque <strong>site web pour PME</strong> que nous bâtissons est conçu autour de vos clients et de votre rentabilité — pas autour de jargon technique.",
    svcFeatures: [
      {
        image: 'feat_web_arch.png',
        tag: 'Site web sur mesure',
        h3: 'Une architecture claire, rapide et taillée pour votre activité',
        p: "Nous concevons une structure sur mesure qui met vos services les plus rentables au premier plan, avec un code léger qui s'affiche quasi instantanément.",
        bullets: [
          'Design original fidèle à votre image de marque',
          'Pages dédiées à vos services prioritaires',
          'Hébergement géré sécurisé avec certificat HTTPS inclus'
        ]
      },
      {
        image: 'feat_web_mobile.png',
        tag: 'Avantage inclus',
        h3: 'Site web bilingue français et anglais inclus dès le départ',
        p: "Le bilinguisme n'est pas une option complexe à bricoler plus tard : chaque page dispose de sa propre version française et anglaise pour élargir votre clientèle sans friction.",
        bullets: [
          'Pages indépendantes en français et en anglais (URLs distinctes)',
          'Changement de langue instantané pour vos visiteurs',
          'Adapté autant aux entreprises locales que multi-marchés'
        ]
      }
    ],
    seoEyebrow: 'Visibilité organique',
    seoH2: 'Des sites web optimisés pour Google',
    seoIntro: `Une bonne <strong>création de site web</strong> commence par des fondations propres que les moteurs de recherche comprennent sans effort. Nous ne promettons jamais de positions garanties sur Google, mais nous mettons en place les meilleures pratiques techniques dès le lancement. Pour accélérer davantage votre acquisition, explorez nos services <a href="${links.seo}" class="ind-link">SEO & Google Ads</a>.`,
    seoItems: [
      { h3: 'Hiérarchie sémantique propre', p: "Titres H1–H3 structurés, balises méta uniques et contenu orienté vers les recherches réelles de vos clients." },
      { h3: 'Vitesse et images optimisées', p: "Images WebP légères, CSS optimisé et temps de chargement courts pour offrir une expérience fluide sur mobile." },
      { h3: 'Données structurées & indexation', p: "Balisage JSON-LD, sitemap XML automatique, Google Search Console et GA4 configurés dès la mise en ligne." },
      { h3: 'Pages adaptées à votre secteur', p: `Nous créons aussi des architectures spécialisées par métier — par exemple notre offre de <a href="${links.plumbers}" class="ind-link">sites web pour plombiers</a>.` }
    ],
    convEyebrow: 'Orientation résultats',
    convH2: 'Des sites web conçus pour générer des clients',
    convIntro: "Un beau site qui ne produit pas d'appels ne remplit pas sa mission. Chaque section est pensée pour guider le visiteur vers une prise de contact simple et rapide.",
    convItems: [
      { h3: 'Proposition de valeur claire dès le premier écran', p: "Vos visiteurs comprennent immédiatement ce que vous faites, pour qui et comment démarrer avec vous." },
      { h3: 'Appels à l’action directs et visibles', p: "Appel en un clic sur mobile, formulaire de demande protégé contre le pourriel et réservation d'appel découverte intégrée." },
      { h3: 'Évolutif vers la prise de rendez-vous et l’IA', p: "Ajoutez quand vous le souhaitez un assistant IA 24/7 ou un lien direct avec votre agenda et votre gestion de prospects." }
    ],
    convCta: 'Réserver un appel découverte',
    procEyebrow: 'Déroulement simple',
    procH2: 'Notre processus de création',
    procIntro: "Quatre étapes claires pour lancer votre site web professionnel sans perdre de temps en allers-retours inutiles.",
    procSteps: [
      { h3: 'Appel découverte & objectifs', p: "Nous clarifions vos services prioritaires, votre clientèle cible et les actions que vous attendez de votre site." },
      { h3: 'Structure, textes & maquette', p: "Nous rédigeons un message clair axé sur vos bénéfices clients et préparons un design sur mesure à votre image." },
      { h3: 'Développement bilingue & SEO', p: "Codage rapide, versions FR/EN indépendantes, formulaires sécurisés, optimisation mobile et configuration Search Console / GA4." },
      { h3: 'Mise en ligne & bilan à 30 jours', p: "Déploiement complet, vérification de l'indexation et premier point 30 jours après le lancement." }
    ],
    costEyebrow: 'Prix fixes sans surprise',
    costH2: 'Combien coûte un site web professionnel ?',
    costIntro: `Nos tarifs sont transparents et connus avant de commencer. Consultez les options ci-dessous ou parcourez l'ensemble de <a href="${links.pricing}" class="ind-link">nos tarifs détaillés</a>.`,
    workEyebrow: 'Projets en ligne',
    workH2: 'Nos réalisations',
    workIntro: `Voici des plateformes et sites web réels conçus pour nos clients. Vous pouvez aussi parcourir toute notre page <a href="${links.clients}" class="ind-link">Nos réalisations</a>.`,
    faqEyebrow: 'Questions courantes',
    faqH2: 'Questions fréquentes',
    faqs: [
      { q: 'Le bilinguisme français et anglais est-il vraiment inclus ?', a: "Oui. Votre site web sur mesure est livré avec des pages indépendantes en français et en anglais (URLs distinctes et balises hreflang), afin de servir vos clients dans les deux langues et d'être compréhensible par Google en FR comme en EN." },
      { q: 'Quelle est la différence avec un modèle WordPress ou Wix ?', a: "Au lieu d'empiler un thème générique et des dizaines d'extensions qui ralentissent le site et demandent des mises à jour constantes, nous livrons un site léger, codé sur mesure, rapide sur mobile et bâti sur des bases SEO propres." },
      { q: 'Puis-je ajouter d’autres pages de services ou du marketing plus tard ?', a: "Oui. Vous pouvez commencer avec le socle essentiel et ajouter des pages de services dédiées, des campagnes Google Ads ou un assistant IA au fur et à mesure de votre croissance." },
      { q: 'Suis-je propriétaire de mon site et de mon nom de domaine ?', a: "Oui. Votre nom de domaine et les livrables personnalisés créés pour votre entreprise vous appartiennent." },
      { q: 'Comment démarrer mon projet de création de site web ?', a: "Réservez simplement un appel découverte via le formulaire ci-dessous : nous faisons le point sur vos objectifs et vous proposons un plan clair à prix fixe." }
    ]
  } : {
    heroTag: 'Custom Website Design',
    heroH1: 'Professional Web Design That Turns Visitors Into Customers',
    heroDesc: 'We deliver custom small business website design that loads fast, looks credible on every screen, includes built-in bilingual pages, and is structured to attract qualified inquiries.',
    heroCta: 'Book a Discovery Call',
    whyEyebrow: 'Business Case',
    whyH2: 'Why invest in a professional website?',
    whyIntro: `Before calling or requesting a quote, prospective customers inspect your website on their phone. Strong <strong>professional website design</strong> turns that first impression into a clear competitive edge. Already have an older site holding you back? See our <a href="${links.redesign}" class="ind-link">website redesign & SEO services</a>.`,
    whyItems: [
      { h3: 'Instant credibility in the first five seconds', p: 'A clean, modern presentation aligned with the real quality of your work builds trust before a prospect ever picks up the phone.' },
      { h3: 'Effortless mobile experience', p: 'Most buyers browse on phones. Your core services, phone number, and quote request stay readable and reachable in one tap.' },
      { h3: 'No bloated templates or fragile plugins', p: 'Unlike off-the-shelf themes shared by hundreds of competitors, custom website design stays fast, secure, and reliable.' },
      { h3: 'A 24/7 digital storefront', p: 'Your website answers key buyer questions, clarifies your offer, and captures leads even after business hours.' }
    ],
    svcEyebrow: 'What We Build',
    svcH2: 'Our custom website design service',
    svcIntro: 'Our <strong>website design services</strong> focus on business outcomes—clarity, speed, and qualified leads—not technical jargon.',
    svcFeatures: [
      {
        image: 'feat_web_arch.png',
        tag: 'Custom Website Design',
        h3: 'Tailored structure built around your highest-value services',
        p: 'We design and code your site from the ground up so your core offers stand out immediately and every page loads smoothly on desktop and mobile.',
        bullets: [
          'Original brand-aligned visual design',
          'Dedicated pages for your priority services',
          'Managed HTTPS hosting with built-in security headers'
        ]
      },
      {
        image: 'feat_web_mobile.png',
        tag: 'Included Advantage',
        h3: 'Bilingual website design (English & French) included from day one',
        p: 'Bilingual capability is built in cleanly—not bolted on as an afterthought. Each language gets its own indexable pages so you can serve more customers effortlessly.',
        bullets: [
          'Independent English and French URLs with clean hreflang setup',
          'One-click language switching for visitors',
          'Ready to support regional and broader markets alike'
        ]
      }
    ],
    seoEyebrow: 'Search Visibility',
    seoH2: 'SEO-friendly websites built for Google',
    seoIntro: `Effective <strong>SEO-friendly web design</strong> starts with clean code and clear page structure that search engines can crawl and understand easily. We never promise guaranteed rankings, but we put solid technical SEO in place from launch. Want ongoing acquisition? Explore our <a href="${links.seo}" class="ind-link">SEO & Google Ads services</a>.`,
    seoItems: [
      { h3: 'Clear heading and content hierarchy', p: 'Structured H1–H3 headings, unique titles and meta descriptions, and copy written around real customer search intent.' },
      { h3: 'Fast loading and optimized media', p: 'Lightweight WebP imagery and lean CSS keep mobile load times fast and reduce visitor drop-off.' },
      { h3: 'Structured data & analytics ready', p: 'Schema.org JSON-LD markup, automatic XML sitemap, Google Search Console, and GA4 tracking configured at launch.' },
      { h3: 'Industry-focused website structures', p: `We also craft trade-specific layouts—for example, our dedicated <a href="${links.plumbers}" class="ind-link">websites for plumbers</a>.` }
    ],
    convEyebrow: 'Conversion Focus',
    convH2: 'Websites built to generate customers',
    convIntro: 'Design only pays off when it brings real inquiries. Every page guides visitors smoothly from discovery to calling, booking, or requesting a quote.',
    convItems: [
      { h3: 'Clear value proposition above the fold', p: 'Visitors immediately understand what you offer, who you help, and what step to take next.' },
      { h3: 'Frictionless calls, forms & bookings', p: 'Tap-to-call on mobile, spam-protected inquiry forms, and direct discovery call booking built right in.' },
      { h3: 'Ready to connect with AI & operations', p: 'Easily add a 24/7 AI assistant, calendar booking, or custom ERP workflows whenever your business is ready.' }
    ],
    convCta: 'Book a Discovery Call',
    procEyebrow: 'Simple Workflow',
    procH2: 'Our website creation process',
    procIntro: 'Four straightforward steps from your discovery call to launch—clear milestones, direct communication, and zero guesswork.',
    procSteps: [
      { h3: 'Discovery call & goals', p: 'We align on your priority services, ideal customers, and the concrete inquiries your website should generate.' },
      { h3: 'Messaging & custom design', p: 'We structure customer-focused copy and craft a clean, modern layout tailored to your brand.' },
      { h3: 'Custom bilingual build & SEO', p: 'Fast custom coding, independent EN/FR pages, mobile testing, secure forms, and Search Console / GA4 setup.' },
      { h3: 'Launch & 30-day check-in', p: 'Smooth launch, sitemap submission, and a 30-day review of indexing and incoming leads.' }
    ],
    costEyebrow: 'Transparent Fixed Pricing',
    costH2: 'How much does a professional website cost?',
    costIntro: `You know the exact fixed price before we begin. Review the website options below or explore our full <a href="${links.pricing}" class="ind-link">pricing page</a>.`,
    workEyebrow: 'Live Projects',
    workH2: 'Our client work',
    workIntro: `Explore real websites and custom platforms we have built for clients, or browse the complete <a href="${links.clients}" class="ind-link">Our Work portfolio</a>.`,
    faqEyebrow: 'Common Questions',
    faqH2: 'Frequently Asked Questions',
    faqs: [
      { q: 'Is bilingual website design really included?', a: 'Yes. Your custom website is delivered with independent English and French pages, clean URLs, and reciprocal hreflang tags so both visitors and search engines get a seamless experience.' },
      { q: 'How is this different from a generic WordPress or Wix template?', a: 'Instead of stacking heavy themes and dozens of plugins that slow down your site and break on updates, we build a lean, custom-coded website designed for speed, security, and clean SEO foundations.' },
      { q: 'Can I add extra service pages or Google Ads later?', a: 'Yes. You can start with the core website package and add dedicated service pages, Google Search campaigns, or an AI receptionist whenever your business grows.' },
      { q: 'Do I own my domain name and website deliverables?', a: 'Yes. Your domain name and the custom deliverables built for your business belong to you.' },
      { q: 'How do we get started?', a: 'Book a discovery call using the form below. We will review your goals and share a clear fixed-price plan with no obligation.' }
    ]
  };

  const offerKeys = ['site_launch', 'site_service_page', 'domain', 'mailbox'];
  const clientCards = CONFIG.clientsPage.showcase.items.map(c => `
    <article class="service-card">
      <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" class="service-image-header" tabindex="-1" aria-hidden="true">
        ${imgTag(c.image, { alt: `${c.title} — ${tr(c.desc, lang)}`, sizes: '(max-width:768px) 100vw, 420px' })}
      </a>
      <div class="service-content">
        <h3 style="margin-bottom:0.5rem;font-size:1.35rem;"><a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.title)}</a></h3>
        <p class="text-gold" style="margin-bottom:0.75rem;font-weight:500;">${esc(tr(c.desc, lang))}</p>
        <p class="text-muted" style="margin-bottom:1.25rem;">${esc(tr(c.detail, lang))}</p>
        <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--gold);font-weight:600;font-size:0.85rem;text-transform:uppercase;letter-spacing:0.05em;display:inline-flex;align-items:center;gap:0.5rem;margin-top:auto;">
          ${isFr ? 'Voir le projet en ligne' : 'View Live Project'} ${ICONS.arrow}
        </a>
      </div>
    </article>`).join('');

  const mainHtml = `
    <section class="hero-service hero-service-bg" style="background-image:url('${webpUrl('hero_bg_websites.png')}');padding-top:calc(var(--header-height) + 4.5rem);padding-bottom:4.5rem;min-height:72vh;display:flex;align-items:center;text-align:left;">
      <div class="container">
        <div style="max-width:820px;">
          <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(copy.heroTag)}</span>
          <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;">${esc(copy.heroH1)}</h1>
          <p style="font-size:var(--body-lg);color:var(--text-muted);max-width:60ch;margin:0 0 2rem;">${esc(copy.heroDesc)}</p>
          <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(copy.heroCta)}</a>
        </div>
      </div>
    </section>

    ${renderVisualSection({ eyebrow: copy.whyEyebrow, h2: copy.whyH2, intro: copy.whyIntro, items: copy.whyItems, imagePng: 'feat_web_speed.png', altBg: true })}

    <section class="feature-section">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.svcEyebrow)}</span>
          <h2>${esc(copy.svcH2)}</h2>
          <p>${copy.svcIntro}</p>
        </div>
        ${copy.svcFeatures.map(f => `
          <div class="feature-row">
            <div class="feature-text">
              <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(f.tag)}</span>
              <h3 style="font-size:var(--h3);margin-bottom:1.1rem;">${esc(f.h3)}</h3>
              <p class="text-muted" style="margin-bottom:1rem;">${esc(f.p)}</p>
              <ul style="list-style:none;margin-top:1.25rem;">
                ${f.bullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
              </ul>
            </div>
            <div class="feature-image-wrapper">
              ${imgTag(f.image, { alt: f.h3, sizes: '(max-width:768px) 100vw, 560px' })}
            </div>
          </div>`).join('')}
      </div>
    </section>

    ${renderVisualSection({ eyebrow: copy.seoEyebrow, h2: copy.seoH2, intro: copy.seoIntro, items: copy.seoItems.map(it => ({ h3: it.h3, p: it.p, rawP: true })), imagePng: 'feat_web_seo.png', altBg: true })}
    ${renderVisualSection({ eyebrow: copy.convEyebrow, h2: copy.convH2, intro: esc(copy.convIntro), items: copy.convItems, imagePng: 'feat_conversion.png', reverse: true, ctaText: copy.convCta })}

    <section class="ind-section ind-alt">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.procEyebrow)}</span>
          <h2>${esc(copy.procH2)}</h2>
          <p>${esc(copy.procIntro)}</p>
        </div>
        <ol class="ind-steps">
          ${copy.procSteps.map(st => `<li><h3>${esc(st.h3)}</h3><p>${esc(st.p)}</p></li>`).join('')}
        </ol>
      </div>
    </section>

    <section class="of-section" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(copy.costEyebrow)}</span>
          <h2>${esc(copy.costH2)}</h2>
          <p>${copy.costIntro}</p>
        </div>
        <div data-offer="${offerKeys.join(' ')}">${renderOfferCards(offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section ind-alt">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.workEyebrow)}</span>
          <h2>${esc(copy.workH2)}</h2>
          <p>${copy.workIntro}</p>
        </div>
        <div class="services-grid">${clientCards}</div>
      </div>
    </section>

    <section class="ind-section">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.faqEyebrow)}</span>
          <h2>${esc(copy.faqH2)}</h2>
        </div>
        <div class="ind-faq">
          ${copy.faqs.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
        </div>
      </div>
    </section>

    ${renderIndustryLinks(lang)}
    ${renderRelatedServices('websites', lang)}
    ${renderContactSection(lang)}`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: serviceName,
      serviceType,
      description,
      provider: { '@id': `${BASE_URL}/#organization` },
      url: `${BASE_URL}${ROUTES.websites[lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: copy.faqs.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a }
      }))
    }
  ];

  return renderLayout({
    routeKey: 'websites',
    lang,
    title,
    description,
    ogImagePng: 'hero_bg_websites.png',
    preloadImg: webpUrl('hero_bg_websites.png'),
    needsOfferJs: true,
    schemas,
    mainHtml
  });
}

function buildMarketingPage(lang) {
  const isFr = lang === 'fr';
  const title = isFr
    ? 'Agence SEO & Gestion Google Ads | Solutions Quasar'
    : 'SEO Services & Google Ads Management | Solutions Quasar';
  const description = isFr
    ? "Améliorez votre visibilité sur Google grâce au référencement naturel, à l'optimisation SEO et à la gestion professionnelle de vos campagnes Google Ads."
    : 'Attract qualified customers with professional SEO services, Google Ads management and search strategies designed to grow your business.';
  const serviceName = isFr
    ? 'Agence SEO & Gestion Google Ads'
    : 'SEO Services & Google Ads Management';
  const serviceType = isFr
    ? 'Agence SEO, référencement naturel, référencement local, optimisation SEO, audit SEO et gestion Google Ads'
    : 'SEO agency, professional SEO services, small business SEO, local SEO services, technical SEO and Google Ads management';

  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: 'Services', url: `${ROUTES.home[lang]}#services` },
    { name: serviceName }
  ];

  const links = {
    websites: ROUTES.websites[lang],
    redesign: ROUTES.seoGrowth[lang],
    pricing: ROUTES.pricing[lang],
    clients: ROUTES.clients[lang]
  };

  const copy = isFr ? {
    heroTag: 'Référencement naturel & Google Ads',
    heroH1: 'Des services SEO pour attirer davantage de clients',
    heroDesc: "Notre agence SEO aide votre entreprise à apparaître devant les acheteurs prêts à passer à l'action grâce au référencement naturel, à l'optimisation SEO et à la gestion Google Ads.",
    heroCta: 'Réserver un appel découverte',
    whyEyebrow: 'Visibilité commerciale',
    whyH2: 'Pourquoi votre entreprise doit être visible sur Google',
    whyIntro: `Lorsque vos futurs clients ont besoin de vos services, ils commencent par chercher sur Google. Être absent de ces recherches revient à laisser des demandes qualifiées à vos concurrents. Si votre site actuel freine votre visibilité, découvrez aussi notre service de <a href="${links.redesign}" class="ind-link">refonte de site web & SEO</a> ou de <a href="${links.websites}" class="ind-link">conception de site web professionnel</a>.`,
    whyItems: [
      { h3: 'Capter une intention d’achat réelle', p: "Contrairement à la publicité intrusive, la recherche Google vous connecte à des prospects qui cherchent activement une solution maintenant." },
      { h3: 'SEO vs Google Ads : quelle différence ?', p: "Le référencement naturel (SEO) bâtit une visibilité durable sans payer au clic, mais demande du temps. Google Ads génère une présence immédiate sur des recherches ciblées, tant que la campagne est active. Combinés, ils couvrent le court et le long terme." },
      { h3: 'Un canal mesurable axé sur les demandes', p: "Chaque action vise des résultats commerciaux concrets : appels téléphoniques, demandes de soumission et prises de rendez-vous — pas du trafic inutile." }
    ],
    seoEyebrow: 'Référencement naturel',
    seoH2: 'Nos services de référencement naturel',
    seoIntro: "Une <strong>optimisation SEO</strong> efficace repose sur quatre piliers complémentaires qui renforcent durablement la compréhension de votre site par Google et la confiance de vos visiteurs.",
    seoPillars: [
      { h3: 'Audit et optimisation SEO technique', p: "Chaque mandat débute par un audit SEO complet : vitesse mobile, indexation, structure HTML, balises méta, données structurées JSON-LD et correction des freins techniques qui empêchent vos pages de bien se positionner." },
      { h3: 'Recherche de mots-clés et analyse concurrentielle', p: "Nous identifions les requêtes commerciales réellement tapées par vos clients et analysons ce qui permet à vos concurrents de capter le trafic, afin de cibler les opportunités les plus rentables." },
      { h3: 'Création de contenu et maillage interne', p: "Rédaction de pages de services dédiées, réponses claires aux questions des acheteurs et liens internes structurés pour guider à la fois vos prospects et les moteurs de recherche." },
      { h3: 'Référencement local et Google Business Profile', p: "Optimisation de votre référencement local, cohérence de vos informations et structuration de votre fiche Google Business Profile pour capter les recherches de proximité." }
    ],
    adsTag: 'Acquisition immédiate',
    adsH2: 'Gestion des campagnes Google Ads',
    adsDesc: "Notre service de <strong>gestion Google Ads</strong> cible uniquement les recherches à forte intention commerciale — sans gaspiller votre budget sur des clics hors sujet.",
    adsBullets: [
      'Structuration de campagnes Google Search par service prioritaire',
      'Listes de mots-clés négatifs pour bloquer les clics non qualifiés',
      'Annonces claires alignées sur des pages de destination rapides',
      'Ajustements réguliers des termes de recherche et des enchères'
    ],
    trackTag: 'Données & transparence',
    trackH2: 'Suivi des performances et des conversions',
    trackDesc: `Vous savez exactement ce qui génère des demandes. Nous relions votre site à Google Analytics 4 et Google Search Console pour mesurer les appels, formulaires et réservations — comme sur les plateformes présentées dans <a href="${links.clients}" class="ind-link">nos réalisations clients</a>.`,
    trackBullets: [
      'Configuration complète de GA4 et Google Search Console',
      'Suivi des conversions réelles : formulaires, appels et clics rendez-vous',
      'Bilans clairs centrés sur vos demandes clients, sans jargon inutile',
      'Aucune promesse irréaliste de classement garanti : des décisions basées sur les données'
    ],
    procEyebrow: 'Tarifs & accompagnement',
    procH2: "Tarifs et processus d'accompagnement",
    procIntro: `Un accompagnement structuré et des prix fixes connus d'avance — sans frais cachés. Consultez nos formules ci-dessous ou parcourez l'ensemble de <a href="${links.pricing}" class="ind-link">nos tarifs</a>.`,
    procSteps: [
      { h3: 'Audit SEO & objectifs', p: "Analyse de votre visibilité actuelle, de votre site et des services que vous souhaitez développer en priorité." },
      { h3: 'Plan d’action SEO & Ads', p: "Sélection des mots-clés prioritaires, structure des pages à créer ou optimiser et cadrage budgétaire Google Ads si souhaité." },
      { h3: 'Déploiement & suivi', p: "Mise en ligne des optimisations techniques, pages de services, campagnes Search et suivi des conversions GA4." },
      { h3: 'Optimisation continue', p: "Ajustements réguliers selon les requêtes réelles et les résultats observés pour améliorer la qualité de vos prospects." }
    ],
    faqEyebrow: 'Questions courantes',
    faqH2: 'Questions fréquentes',
    faqs: [
      { q: 'Quelle est la différence entre le référencement naturel (SEO) et Google Ads ?', a: "Le SEO améliore la position organique de vos pages dans les résultats gratuits de Google : les résultats se construisent progressivement mais restent durables. Google Ads place vos annonces en haut des résultats dès le lancement contre un coût par clic. Les deux se complètent très bien." },
      { q: 'Combien de temps faut-il pour voir des résultats en SEO ?', a: "Les améliorations techniques et l'indexation se constatent rapidement, mais la progression organique sur des requêtes concurrentielles prend généralement plusieurs semaines à quelques mois. Aucun prestataire sérieux ne peut garantir une position précise sur Google." },
      { q: 'Mon site actuel est-il assez rapide pour le SEO et Google Ads ?', a: "Nous vérifions toujours la vitesse mobile, la structure technique et la clarté des appels à l'action dès l'audit initial. Si votre site freine les conversions, nous pouvons d'abord réaliser une refonte ciblée." },
      { q: 'Le budget publicitaire Google Ads est-il inclus dans vos honoraires ?', a: "Non : votre budget média est payé directement à Google depuis votre propre compte publicitaire, afin que vous gardiez 100 % du contrôle et de la propriété de vos données. Nos honoraires couvrent la configuration et la gestion." },
      { q: 'Comment démarrer avec Solutions Quasar ?', a: "Réservez un appel découverte via le formulaire ci-dessous : nous examinons votre visibilité actuelle sur Google et définissons ensemble les actions les plus rentables pour votre entreprise." }
    ]
  } : {
    heroTag: 'Organic Search & Google Ads',
    heroH1: 'SEO Services That Help Your Business Get Found',
    heroDesc: 'As a results-focused SEO agency, we combine technical SEO, organic search optimization, and targeted Google Ads management to bring qualified inquiries directly to your business.',
    heroCta: 'Book a Discovery Call',
    whyEyebrow: 'Search Visibility',
    whyH2: 'Why your business needs to be visible on Google',
    whyIntro: `When prospective customers need your services, Google is where they start. If your business does not appear for those searches, ready-to-buy leads go straight to competitors. If your current site is holding back rankings, explore our <a href="${links.redesign}" class="ind-link">website redesign & SEO services</a> or <a href="${links.websites}" class="ind-link">custom website design</a>.`,
    whyItems: [
      { h3: 'Capture high-intent buyers', p: 'Unlike interruption ads, search connects your business with people actively looking for the exact service you provide right now.' },
      { h3: 'SEO vs. Google Ads: how they differ', p: 'Organic search optimization (SEO) builds lasting visibility without paying per click, though it takes time to compound. Google Ads delivers immediate visibility for high-intent searches as long as campaigns run. Used together, they cover both immediate and long-term growth.' },
      { h3: 'Focused on commercial inquiries, not vanity clicks', p: 'Every optimization targets measurable business outcomes: phone calls, quote requests, and booked consultations.' }
    ],
    seoEyebrow: 'Organic Growth',
    seoH2: 'Our organic search optimization services',
    seoIntro: 'Effective <strong>professional SEO services</strong> and <strong>small business SEO</strong> rely on four practical pillars that help Google understand your services and turn searches into clients.',
    seoPillars: [
      { h3: 'Technical SEO audit & optimization', p: 'We start with a technical SEO review covering mobile speed, crawlability, clean HTML structure, metadata, and JSON-LD structured data so search engines can index your pages cleanly.' },
      { h3: 'Keyword research & competitor analysis', p: 'We research the exact commercial terms buyers use and analyze competing pages to prioritize the search opportunities most likely to generate real leads.' },
      { h3: 'Content creation & internal linking', p: 'Dedicated service pages written around buyer questions, paired with structured internal linking that guides both visitors and crawlers to your highest-value offers.' },
      { h3: 'Local SEO & Google Business Profile', p: 'Local SEO services and Google Business Profile optimization to strengthen visibility when prospects search for trusted providers nearby.' }
    ],
    adsTag: 'Immediate Demand',
    adsH2: 'Google Ads campaign management',
    adsDesc: 'Our <strong>Google Ads management</strong> focuses strictly on high-intent search queries—avoiding broad, wasteful spend so your budget goes toward prospects ready to reach out.',
    adsBullets: [
      'Focused Google Search campaigns structured by priority service',
      'Negative keyword filtering to block irrelevant clicks',
      'Clear ad copy paired with fast, conversion-focused landing pages',
      'Ongoing search-term review and bid adjustments'
    ],
    trackTag: 'Measurable Outcomes',
    trackH2: 'Performance & conversion tracking',
    trackDesc: `Know exactly which channels bring real business. We wire up Google Analytics 4 and Google Search Console to track calls, quote forms, and bookings—just like the builds showcased in <a href="${links.clients}" class="ind-link">our client work</a>.`,
    trackBullets: [
      'Full Google Analytics 4 and Search Console setup',
      'Conversion tracking on contact forms, phone clicks, and bookings',
      'Plain-language reporting focused on leads—not vanity metrics',
      'No unrealistic ranking guarantees: transparent, data-driven decisions'
    ],
    procEyebrow: 'Pricing & Process',
    procH2: 'Pricing & onboarding process',
    procIntro: `Clear milestones and transparent fixed pricing from day one. Review our core options below or view our full <a href="${links.pricing}" class="ind-link">pricing page</a>.`,
    procSteps: [
      { h3: 'SEO audit & commercial goals', p: 'We review your current Google visibility, website health, and the priority services you want more inquiries for.' },
      { h3: 'SEO & Google Ads roadmap', p: 'We map target keywords, dedicated service pages to build or refine, and your Google Search ad structure if included.' },
      { h3: 'Execution & tracking setup', p: 'We implement technical SEO fixes, publish optimized pages, launch campaigns, and verify GA4 conversion tracking.' },
      { h3: 'Ongoing refinement', p: 'We review real search queries and conversion data regularly to keep improving lead quality over time.' }
    ],
    faqEyebrow: 'Common Questions',
    faqH2: 'Frequently Asked Questions',
    faqs: [
      { q: 'What is the difference between SEO and Google Ads?', a: 'SEO improves your organic presence in unpaid Google results—it takes time to build but creates a durable asset. Google Ads places your business at the top of search results right away on a pay-per-click basis. Combining both gives immediate reach while organic visibility compounds.' },
      { q: 'How long does it take to see results from SEO?', a: 'Technical fixes and indexing improvements happen quickly, while organic growth on competitive terms typically builds over several weeks to months. No reputable SEO agency can guarantee specific Google rankings.' },
      { q: 'Does my current website need to be rebuilt before doing SEO or Google Ads?', a: 'Not always. We review mobile speed, technical structure, and conversion paths during our initial audit—if your current site limits conversions, we will tell you honestly whether targeted fixes or a redesign makes more sense.' },
      { q: 'Is Google Ads ad spend included in your management fee?', a: 'No. Your ad budget is billed directly by Google inside your own ad account so you retain full ownership and control. Our fee covers campaign setup and ongoing management.' },
      { q: 'How do we get started?', a: 'Book a discovery call using the form below. We will review your current search visibility and recommend the highest-impact steps for your business.' }
    ]
  };

  const offerKeys = ['ads_search', 'outreach_essential', 'site_service_page'];

  const mainHtml = `
    <section class="hero-service hero-service-bg" style="background-image:url('${webpUrl('hero_bg_marketing.png')}');padding-top:calc(var(--header-height) + 4.5rem);padding-bottom:4.5rem;min-height:72vh;display:flex;align-items:center;text-align:left;">
      <div class="container">
        <div style="max-width:820px;">
          <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(copy.heroTag)}</span>
          <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;">${esc(copy.heroH1)}</h1>
          <p style="font-size:var(--body-lg);color:var(--text-muted);max-width:60ch;margin:0 0 2rem;">${esc(copy.heroDesc)}</p>
          <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(copy.heroCta)}</a>
        </div>
      </div>
    </section>

    ${renderVisualSection({ eyebrow: copy.whyEyebrow, h2: copy.whyH2, intro: copy.whyIntro, items: copy.whyItems, imagePng: 'feat_marketing_seo.png', altBg: true })}
    ${renderVisualSection({ eyebrow: copy.seoEyebrow, h2: copy.seoH2, intro: copy.seoIntro, items: copy.seoPillars, imagePng: 'feat_web_seo.png', reverse: true })}

    <section class="feature-section ind-alt">
      <div class="container">
        <div class="feature-row">
          <div class="feature-text">
            <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(copy.adsTag)}</span>
            <h2 style="margin-bottom:1.25rem;">${esc(copy.adsH2)}</h2>
            <p class="text-muted" style="margin-bottom:1rem;">${copy.adsDesc}</p>
            <ul style="list-style:none;margin-top:1.25rem;">
              ${copy.adsBullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
            </ul>
          </div>
          <div class="feature-image-wrapper">
            ${imgTag('feat_marketing_ads.png', { alt: copy.adsH2, sizes: '(max-width:768px) 100vw, 560px' })}
          </div>
        </div>

        <div class="feature-row">
          <div class="feature-text">
            <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(copy.trackTag)}</span>
            <h2 style="margin-bottom:1.25rem;">${esc(copy.trackH2)}</h2>
            <p class="text-muted" style="margin-bottom:1rem;">${copy.trackDesc}</p>
            <ul style="list-style:none;margin-top:1.25rem;">
              ${copy.trackBullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
            </ul>
          </div>
          <div class="feature-image-wrapper">
            ${imgTag('feat_marketing_analytics.png', { alt: copy.trackH2, sizes: '(max-width:768px) 100vw, 560px' })}
          </div>
        </div>
      </div>
    </section>

    <section class="of-section" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(copy.procEyebrow)}</span>
          <h2>${esc(copy.procH2)}</h2>
          <p>${copy.procIntro}</p>
        </div>
        <ol class="ind-steps" style="margin-bottom:3rem;">
          ${copy.procSteps.map(st => `<li><h3>${esc(st.h3)}</h3><p>${esc(st.p)}</p></li>`).join('')}
        </ol>
        <div data-offer="${offerKeys.join(' ')}">${renderOfferCards(offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section ind-alt">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.faqEyebrow)}</span>
          <h2>${esc(copy.faqH2)}</h2>
        </div>
        <div class="ind-faq">
          ${copy.faqs.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
        </div>
      </div>
    </section>

    ${renderRelatedServices('marketing', lang)}
    ${renderContactSection(lang)}`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: serviceName,
      serviceType,
      description,
      provider: { '@id': `${BASE_URL}/#organization` },
      url: `${BASE_URL}${ROUTES.marketing[lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: copy.faqs.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a }
      }))
    }
  ];

  return renderLayout({
    routeKey: 'marketing',
    lang,
    title,
    description,
    ogImagePng: 'hero_bg_marketing.png',
    preloadImg: webpUrl('hero_bg_marketing.png'),
    needsOfferJs: true,
    schemas,
    mainHtml
  });
}

function buildAiPage(lang) {
  const isFr = lang === 'fr';
  const title = isFr
    ? 'Réceptionniste IA & Automatisation | Solutions Quasar'
    : 'AI Receptionist & Business Automation | Solutions Quasar';
  const description = isFr
    ? 'Automatisez vos appels, demandes clients et prises de rendez-vous grâce à nos réceptionnistes IA, agents vocaux et assistants intelligents.'
    : 'Never miss a customer inquiry with AI receptionists, intelligent voice agents and business automation. Save time and capture more leads.';
  const serviceName = isFr
    ? 'Réceptionniste IA & Automatisation'
    : 'AI Receptionist & Business Automation';
  const serviceType = isFr
    ? 'Réceptionniste virtuelle, agent vocal IA, assistant téléphonique IA, chatbot pour entreprise et automatisation des processus'
    : 'AI receptionist services, AI answering service, AI phone answering service, AI voice agent, AI chatbot for business and business process automation';

  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: 'Services', url: `${ROUTES.home[lang]}#services` },
    { name: serviceName }
  ];

  const links = {
    apps: ROUTES.apps[lang],
    websites: ROUTES.websites[lang],
    pricing: ROUTES.pricing[lang]
  };

  const copy = isFr ? {
    heroTag: 'Réceptionniste virtuelle & automatisation IA',
    heroH1: 'Une réceptionniste IA disponible pour vos clients 24h/24',
    heroDesc: "Répondez à chaque appel et message en français et en anglais, réservez des rendez-vous automatiquement dans votre calendrier et libérez votre équipe des tâches répétitives grâce à l'automatisation IA.",
    heroCta: 'Réserver une démonstration',
    whatEyebrow: 'Comprendre la solution',
    whatH2: "Qu'est-ce qu'une réceptionniste IA ?",
    whatIntro: "Une <strong>réceptionniste virtuelle</strong> alimentée par l'intelligence artificielle accueille vos clients par téléphone ou par écrit, répond aux questions courantes à partir de vos propres informations validées et transfère les demandes qualifiées à votre équipe — en français comme en anglais.",
    whatItems: [
      { h3: 'Agent vocal IA (téléphone)', p: "Un assistant téléphonique IA qui décroche les appels entrants, répond naturellement de vive voix, recueille les coordonnées du prospect et propose un rendez-vous." },
      { h3: 'Chatbot pour entreprise (site web)', p: "Un assistant écrit intégré directement sur votre site web pour répondre instantanément aux visiteurs qui préfèrent écrire plutôt qu'appeler." },
      { h3: 'Automatisation interne des processus', p: "Des assistants internes connectés à vos outils d'entreprise pour résumer les demandes, consigner les prospects et réduire la saisie manuelle répétitive." }
    ],
    phoneTag: 'Assistant téléphonique IA',
    phoneH2: 'Réceptionniste téléphonique IA disponible 24h/24',
    phoneDesc: "Ne laissez plus les appels du soir, de la fin de semaine ou des périodes occupées tomber sur une boîte vocale. Votre <strong>agent vocal IA</strong> répond immédiatement avec un ton professionnel, en français ou en anglais selon la langue de l'appelant.",
    phoneBullets: [
      'Réponse immédiate aux appels entrants, de jour comme de nuit',
      'Détection naturelle du français et de l’anglais',
      'Collecte structurée du nom, numéro, besoin et niveau d’urgence',
      'Transmission claire du résumé de l’appel à votre équipe'
    ],
    chatTag: 'Chatbot pour entreprise',
    chatH2: 'Chatbot intelligent pour site web',
    chatDesc: `Intégré directement sur votre site (ou conçu avec votre nouvelle <a href="${links.websites}" class="ind-link">création de site web professionnel</a>), notre <strong>chatbot pour entreprise</strong> répond aux questions fréquentes de vos visiteurs uniquement à partir de votre base de connaissances approuvée.`,
    chatBullets: [
      'Réponses bilingues cohérentes sur vos services, horaires et modalités',
      'Qualification des prospects avant la prise de contact humaine',
      'Capture des coordonnées directement dans votre suivi client',
      'Escalade simple vers votre équipe dès qu’une question demande un humain'
    ],
    bookTag: 'Agenda synchronisé',
    bookH2: 'Prise de rendez-vous automatisée',
    bookDesc: "L'assistant vérifie vos disponibilités réelles en direct, propose des créneaux ouverts au client et confirme le rendez-vous sans allers-retours téléphoniques.",
    bookBullets: [
      'Lecture en direct de vos plages libres dans votre calendrier',
      'Création automatique du rendez-vous avec les détails du client',
      'Confirmation immédiate envoyée au client',
      'Moins d’appels manqués et moins d’aller-retour de planification'
    ],
    autoTag: 'Automatisation des processus',
    autoH2: 'Automatisation des tâches répétitives et intégration CRM, ERP et calendrier',
    autoDesc: `Au-delà de l'accueil client, notre <strong>automatisation des processus</strong> relie vos demandes entrantes à votre calendrier et à votre <a href="${links.apps}" class="ind-link">application web ou ERP sur mesure</a> pour limiter la double saisie.`,
    autoBullets: [
      'Ajout automatique des nouveaux prospects dans votre pipeline',
      'Synchronisation directe avec votre Google Agenda',
      'Assistants internes écrits ou vocaux respectant les autorisations de chaque membre',
      'Centralisation de l’historique des échanges au même endroit'
    ],
    useEyebrow: 'Cas d’usage réels',
    useH2: "Exemples concrets d'utilisation par secteur professionnel",
    useIntro: "Comment différents types d'entreprises utilisent une réceptionniste IA et l'automatisation au quotidien :",
    useItems: [
      { h3: 'Métiers de service & entrepreneurs', p: "Un plombier, électricien ou couvreur en chantier ne peut pas répondre au téléphone : l'agent vocal IA note l'adresse, la nature du problème et réserve un rappel ou une estimation." },
      { h3: 'Cliniques & soins professionnels', p: "Le chatbot bilingue répond aux questions sur les soins offerts, les horaires et la préparation avant visite, puis propose un créneau disponible." },
      { h3: 'Cabinets & services B2B', p: "Les prospects qui visitent le site le soir peuvent poser leurs questions préliminaires et réserver directement un appel découverte dans l'agenda." },
      { h3: 'Hébergement, loisirs & réservations', p: "Réponses instantanées en français et en anglais sur les disponibilités, politiques d'annulation et informations pratiques, même en haute saison." }
    ],
    useCta: 'Réserver une démonstration',
    howEyebrow: 'Mise en place simple',
    howH2: 'Comment fonctionne notre solution ?',
    howIntro: "Nous configurons votre réceptionniste IA de bout en bout autour de vos vraies informations, sans que vous ayez à gérer la technique.",
    howSteps: [
      { h3: 'Cadrage & base de connaissances', p: "Nous rassemblons vos services, réponses validées, horaires et règles de transfert vers votre équipe." },
      { h3: 'Configuration bilingue', p: "Mise en place du chatbot, de l'agent vocal IA et des règles de conversation en français et en anglais." },
      { h3: 'Connexion agenda & outils', p: "Intégration avec votre site web, votre Google Agenda et, au besoin, votre CRM ou ERP Quasar." },
      { h3: 'Tests & mise en ligne', p: "Validation sur des scénarios réels avec vous avant activation, puis ajustements selon les vraies questions de vos clients." }
    ],
    costEyebrow: 'Tarification transparente',
    costH2: 'Tarifs et fonctionnalités incluses',
    costIntro: `Choisissez uniquement les modules utiles à votre entreprise — chatbot de site, agent vocal, prise de rendez-vous ou assistants internes. Consultez aussi la <a href="${links.pricing}" class="ind-link">page complète des tarifs</a>.`,
    faqEyebrow: 'Questions courantes',
    faqH2: 'Questions fréquentes',
    faqs: [
      { q: 'La réceptionniste IA répond-elle en français et en anglais ?', a: "Oui. Nos chatbots et agents vocaux IA sont configurés pour accueillir vos clients naturellement en français et en anglais, selon la langue utilisée par votre interlocuteur." },
      { q: 'L’IA risque-t-elle d’inventer des prix ou des informations ?', a: "Nous configurons l'assistant pour qu'il s'appuie strictement sur les informations validées par votre entreprise. Lorsqu'une demande sort de ce cadre, il recueille les coordonnées et transmet la question à votre équipe." },
      { q: 'Quelle est la différence entre le chatbot, l’agent vocal et l’assistant interne ?', a: "Le chatbot répond par écrit sur votre site web, l'agent vocal répond de vive voix par téléphone ou sur le site, et l'assistant interne aide votre équipe dans l'ERP (notes, recherche, tâches) selon les permissions de chacun." },
      { q: 'Puis-je connecter mon Google Agenda existant ?', a: "Oui. L'option de prise de rendez-vous lit vos disponibilités réelles sur Google Agenda afin de proposer uniquement vos créneaux libres et d'y inscrire les rendez-vous confirmés." },
      { q: 'Puis-je voir une démonstration avant de décider ?', a: "Oui. Réservez une démonstration via le formulaire ci-dessous : nous vous montrons en direct le fonctionnement du chatbot, de l'agent vocal et de la prise de rendez-vous." }
    ]
  } : {
    heroTag: 'AI Receptionist & Automation',
    heroH1: 'AI Receptionists That Answer Calls and Book Appointments 24/7',
    heroDesc: 'Give every caller and website visitor an instant, helpful bilingual response, automate appointment booking into your calendar, and streamline repetitive admin work with practical business process automation.',
    heroCta: 'Book a Live Demo',
    whatEyebrow: 'How It Helps',
    whatH2: 'What is an AI receptionist?',
    whatIntro: 'Modern <strong>AI receptionist services</strong> greet customers by phone or chat around the clock, answer common questions using your approved business information, and route qualified leads to your team—in both English and French.',
    whatItems: [
      { h3: 'AI Voice Agent (Phone Answering)', p: 'An AI phone answering service that picks up incoming calls in a natural voice, answers routine questions, captures caller details, and books appointments.' },
      { h3: 'AI Chatbot for Business (Website)', p: 'A smart website chat assistant for visitors who prefer typing—answering service questions and capturing inquiries instantly.' },
      { h3: 'Internal Business Process Automation', p: 'Internal assistants connected to your business tools to log leads, summarize inquiries, and cut down repetitive manual entry.' }
    ],
    phoneTag: 'AI Answering Service',
    phoneH2: '24/7 AI phone receptionist & voice agent',
    phoneDesc: 'Stop letting after-hours, weekend, or busy-period calls go to voicemail. Our <strong>AI answering service</strong> and <strong>AI voice agent</strong> answer every call promptly in English or French.',
    phoneBullets: [
      'Immediate response to incoming calls day and night',
      'Seamless bilingual English and French conversations',
      'Structured capture of caller name, phone number, and request details',
      'Clean call summary delivered straight to your team'
    ],
    chatTag: 'AI Chatbot for Business',
    chatH2: 'Intelligent website chatbot for business',
    chatDesc: `Embedded directly on your site (or launched alongside your <a href="${links.websites}" class="ind-link">custom website design</a>), our <strong>AI chatbot for business</strong> answers visitor questions strictly from your approved business knowledge base.`,
    chatBullets: [
      'Consistent bilingual answers on services, hours, and policies',
      'Lead qualification before your team steps in',
      'Direct contact capture into your follow-up workflow',
      'Smooth handoff to a human whenever a request needs personal attention'
    ],
    bookTag: 'Live Calendar Sync',
    bookH2: 'Automated appointment booking',
    bookDesc: 'Your AI assistant checks real-time availability in your calendar, offers open time slots, and confirms appointments without back-and-forth phone tag.',
    bookBullets: [
      'Reads live availability directly from your connected calendar',
      'Books confirmed slots with full customer details',
      'Sends immediate booking confirmation to the customer',
      'Reduces missed opportunities and scheduling friction'
    ],
    autoTag: 'AI Automation Agency',
    autoH2: 'Business process automation & CRM, ERP and calendar integration',
    autoDesc: `As a practical <strong>AI automation agency</strong>, we connect your front-desk assistant with your calendar and <a href="${links.apps}" class="ind-link">custom web apps or ERP</a> so data flows cleanly without manual re-entry.`,
    autoBullets: [
      'Automatic lead logging into your CRM or ERP pipeline',
      'Direct integration with Google Calendar',
      'Internal chat and voice assistants with strict role-based permissions',
      'Centralized conversation and appointment history in one place'
    ],
    useEyebrow: 'Practical Scenarios',
    useH2: 'Real-world use cases by industry',
    useIntro: 'How everyday businesses use AI receptionist services and business process automation:',
    useItems: [
      { h3: 'Trades & Home Services', p: 'When a plumber, electrician, or contractor is on a job site, the AI voice agent captures the address, job description, and urgency, then books an estimate or callback.' },
      { h3: 'Clinics & Wellness Practices', p: 'The bilingual chatbot answers questions on treatments, hours, and preparation while offering open appointment times.' },
      { h3: 'B2B & Professional Firms', p: 'Evening and weekend website visitors get clear answers on services and book a discovery call straight onto your calendar.' },
      { h3: 'Hospitality & Bookings', p: 'Instant English and French answers on availability, policies, and practical details during peak seasons.' }
    ],
    useCta: 'Book a Live Demo',
    howEyebrow: 'Guided Setup',
    howH2: 'How our AI receptionist works',
    howIntro: 'We handle the entire setup around your real business rules—so you get a reliable assistant without managing complex tools.',
    howSteps: [
      { h3: 'Discovery & approved knowledge', p: 'We gather your services, approved answers, hours, and escalation rules.' },
      { h3: 'Bilingual configuration', p: 'We configure your website chatbot and/or AI voice agent in English and French.' },
      { h3: 'Calendar & CRM/ERP sync', p: 'We connect your website, Google Calendar, and optional Quasar ERP or CRM workflows.' },
      { h3: 'Live testing & launch', p: 'We test real customer scenarios with you before going live and refine responses based on actual inquiries.' }
    ],
    costEyebrow: 'Transparent Fixed Pricing',
    costH2: 'Pricing & included features',
    costIntro: `Start with the exact modules you need—website chatbot, AI voice agent, automated booking, or internal ERP assistants. You can also review our full <a href="${links.pricing}" class="ind-link">pricing page</a>.`,
    faqEyebrow: 'Common Questions',
    faqH2: 'Frequently Asked Questions',
    faqs: [
      { q: 'Does the AI receptionist work in both English and French?', a: 'Yes. Our website chatbots and AI voice agents handle conversations naturally in both English and French based on how each customer reaches out.' },
      { q: 'Will the AI make up prices or inaccurate answers?', a: 'We ground your assistant strictly in information your business has reviewed and approved. When a question falls outside that scope, it collects the customer’s details and hands it off to your team.' },
      { q: 'What is the difference between the chatbot, voice agent, and internal assistant?', a: 'The chatbot handles written conversations on your website, the AI voice agent handles spoken phone or web voice calls, and the internal assistant helps your staff inside your ERP with role-based permissions.' },
      { q: 'Can it connect to our existing Google Calendar?', a: 'Yes. Our booking option reads live busy times from Google Calendar to offer only real open slots and create confirmed appointments automatically.' },
      { q: 'Can I see a live demo before getting started?', a: 'Yes. Book a live demo using the form below and we will walk you through the chatbot, AI voice agent, and automated booking in real time.' }
    ]
  };

  const offerKeys = ['chat_site', 'voice_site', 'assist_booking', 'chat_internal', 'voice_internal'];

  const mainHtml = `
    <section class="hero-service hero-service-bg" style="background-image:url('${webpUrl('hero_bg_ai.png')}');padding-top:calc(var(--header-height) + 4.5rem);padding-bottom:4.5rem;min-height:72vh;display:flex;align-items:center;text-align:left;">
      <div class="container">
        <div style="max-width:820px;">
          <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(copy.heroTag)}</span>
          <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;">${esc(copy.heroH1)}</h1>
          <p style="font-size:var(--body-lg);color:var(--text-muted);max-width:60ch;margin:0 0 2rem;">${esc(copy.heroDesc)}</p>
          <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(copy.heroCta)}</a>
        </div>
      </div>
    </section>

    ${renderVisualSection({ eyebrow: copy.whatEyebrow, h2: copy.whatH2, intro: copy.whatIntro, items: copy.whatItems, imagePng: 'hero_bg_ai.png', altBg: true })}

    <section class="feature-section">
      <div class="container">
        <div class="feature-row">
          <div class="feature-text">
            <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(copy.phoneTag)}</span>
            <h2 style="margin-bottom:1.25rem;">${esc(copy.phoneH2)}</h2>
            <p class="text-muted" style="margin-bottom:1rem;">${copy.phoneDesc}</p>
            <ul style="list-style:none;margin-top:1.25rem;">
              ${copy.phoneBullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
            </ul>
          </div>
          <div class="feature-image-wrapper">
            ${imgTag('feat_ai_concierge.png', { alt: copy.phoneH2, sizes: '(max-width:768px) 100vw, 560px' })}
          </div>
        </div>

        <div class="feature-row">
          <div class="feature-text">
            <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(copy.chatTag)}</span>
            <h2 style="margin-bottom:1.25rem;">${esc(copy.chatH2)}</h2>
            <p class="text-muted" style="margin-bottom:1rem;">${copy.chatDesc}</p>
            <ul style="list-style:none;margin-top:1.25rem;">
              ${copy.chatBullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
            </ul>
          </div>
          <div class="feature-image-wrapper">
            ${imgTag('feat_ai_content.png', { alt: copy.chatH2, sizes: '(max-width:768px) 100vw, 560px' })}
          </div>
        </div>

        <div class="feature-row">
          <div class="feature-text">
            <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(copy.bookTag)}</span>
            <h2 style="margin-bottom:1.25rem;">${esc(copy.bookH2)}</h2>
            <p class="text-muted" style="margin-bottom:1rem;">${copy.bookDesc}</p>
            <ul style="list-style:none;margin-top:1.25rem;">
              ${copy.bookBullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
            </ul>
          </div>
          <div class="feature-image-wrapper">
            ${imgTag('feat_ai_score.png', { alt: copy.bookH2, sizes: '(max-width:768px) 100vw, 560px' })}
          </div>
        </div>

        <div class="feature-row">
          <div class="feature-text">
            <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(copy.autoTag)}</span>
            <h2 style="margin-bottom:1.25rem;">${esc(copy.autoH2)}</h2>
            <p class="text-muted" style="margin-bottom:1rem;">${copy.autoDesc}</p>
            <ul style="list-style:none;margin-top:1.25rem;">
              ${copy.autoBullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
            </ul>
          </div>
          <div class="feature-image-wrapper">
            ${imgTag('feat_ai_docs.png', { alt: copy.autoH2, sizes: '(max-width:768px) 100vw, 560px' })}
          </div>
        </div>
      </div>
    </section>

    ${renderVisualSection({ eyebrow: copy.useEyebrow, h2: copy.useH2, intro: copy.useIntro, items: copy.useItems, imagePng: 'feat_communication_new.png', altBg: true, reverse: true, ctaText: copy.useCta })}

    <section class="ind-section">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.howEyebrow)}</span>
          <h2>${esc(copy.howH2)}</h2>
          <p>${copy.howIntro}</p>
        </div>
        <ol class="ind-steps">
          ${copy.howSteps.map(st => `<li><h3>${esc(st.h3)}</h3><p>${esc(st.p)}</p></li>`).join('')}
        </ol>
      </div>
    </section>

    <section class="of-section ind-alt" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(copy.costEyebrow)}</span>
          <h2>${esc(copy.costH2)}</h2>
          <p>${copy.costIntro}</p>
        </div>
        <div data-offer="${offerKeys.join(' ')}">${renderOfferCards(offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.faqEyebrow)}</span>
          <h2>${esc(copy.faqH2)}</h2>
        </div>
        <div class="ind-faq">
          ${copy.faqs.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
        </div>
      </div>
    </section>

    ${renderRelatedServices('ai', lang)}
    ${renderContactSection(lang)}`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: serviceName,
      serviceType,
      description,
      provider: { '@id': `${BASE_URL}/#organization` },
      url: `${BASE_URL}${ROUTES.ai[lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: copy.faqs.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a }
      }))
    }
  ];

  return renderLayout({
    routeKey: 'ai',
    lang,
    title,
    description,
    ogImagePng: 'hero_bg_ai.png',
    preloadImg: webpUrl('hero_bg_ai.png'),
    needsOfferJs: true,
    schemas,
    mainHtml
  });
}

function buildAppsPage(lang) {
  const isFr = lang === 'fr';
  const title = isFr
    ? 'Développement logiciel & ERP sur mesure | Solutions Quasar'
    : 'Custom Software & ERP Development | Solutions Quasar';
  const description = isFr
    ? "Simplifiez votre gestion quotidienne grâce à nos logiciels sur mesure, ERP, CRM et applications web adaptés aux besoins de votre entreprise."
    : 'Streamline your operations with custom software, ERP systems, CRM solutions and web applications built around your business needs.';
  const serviceName = isFr
    ? 'Développement logiciel & ERP sur mesure'
    : 'Custom Software & ERP Development';
  const serviceType = isFr
    ? "Développement logiciel sur mesure, développement application web, ERP sur mesure, CRM personnalisé, logiciel de gestion d'entreprise et portail client"
    : 'Custom software development company, custom web application development, custom ERP development, custom CRM development, business management software and client portal development';

  const crumbs = [
    { name: isFr ? 'Accueil' : 'Home', url: ROUTES.home[lang] },
    { name: 'Services', url: `${ROUTES.home[lang]}#services` },
    { name: serviceName }
  ];

  const links = {
    ai: ROUTES.ai[lang],
    websites: ROUTES.websites[lang],
    mobile: ROUTES.mobile[lang],
    pricing: ROUTES.pricing[lang],
    clients: ROUTES.clients[lang]
  };

  const copy = isFr ? {
    heroTag: 'Développement logiciel & ERP sur mesure',
    heroH1: 'Des logiciels sur mesure pour simplifier la gestion de votre entreprise',
    heroDesc: "Centralisez vos prospects, devis, factures, rendez-vous et tâches d'équipe dans un seul outil conçu autour de votre façon réelle de travailler — sans multiplier les abonnements ni les tableurs.",
    heroCta: "Réserver une démonstration de l'ERP",
    whyEyebrow: 'Logiciel standard vs sur mesure',
    whyH2: 'Pourquoi choisir un logiciel sur mesure ?',
    whyIntro: "La plupart des entreprises finissent par jongler entre cinq outils génériques et des fichiers Excel qui ne se parlent pas. Un <strong>développement logiciel sur mesure</strong> rassemble vos opérations dans une interface claire, pensée pour votre équipe.",
    whyItems: [
      { h3: 'Logiciels standards : rigides et coûteux par utilisateur', p: "Les solutions génériques vous obligent à adapter vos méthodes au logiciel, facturent souvent par siège et imposent des dizaines de menus inutiles." },
      { h3: 'Logiciel sur mesure : calqué sur vos vrais processus', p: "Un logiciel de gestion d'entreprise conçu pour vous n'affiche que ce dont votre équipe a besoin — moins de clics, moins d'erreurs et une prise en main rapide." },
      { h3: 'Centralisation complète des opérations', p: "Fini la double saisie entre les courriels, le calendrier, les soumissions et la facturation : toute l'information vit au même endroit." },
      { h3: 'Un outil qui grandit avec vous', p: "Ajoutez de nouveaux modules, un portail client ou des connexions avec vos outils au rythme réel de votre croissance." }
    ],
    svcEyebrow: "Développement d'applications web",
    svcH2: "Notre service de développement d'applications web et d'ERP sur mesure",
    svcIntro: `Que vous partiez de notre socle <strong>ERP Quasar</strong> ou d'un projet de <strong>développement application web</strong> spécifique, nous bâtissons des systèmes fiables, sécurisés et accessibles sur tous vos appareils — en complément de votre <a href="${links.websites}" class="ind-link">site web professionnel</a> ou d'une <a href="${links.mobile}" class="ind-link">application mobile</a>.`,
    erpTag: 'ERP Quasar',
    erpH2: "ERP et logiciels de gestion d'entreprise",
    erpDesc: "Notre <strong>ERP sur mesure</strong> réunit dans un même espace la gestion commerciale, administrative et opérationnelle de votre entreprise, avec contrôle d'accès par rôle pour chaque membre de l'équipe.",
    erpBullets: [
      'Tableau de bord clair pour suivre l’activité en temps réel',
      'Gestion des utilisateurs, rôles et permissions par module',
      'Espace de travail collaboratif pour vos notes, procédures et dossiers',
      'Architecture web rapide accessible au bureau comme sur le terrain'
    ],
    crmTag: 'CRM personnalisé & ventes',
    crmH2: 'CRM, gestion des prospects, devis, facturation et suivi des paiements',
    crmDesc: "Suivez chaque prospect du premier contact jusqu'au paiement final grâce à un <strong>CRM personnalisé</strong> relié directement à vos devis et factures.",
    crmBullets: [
      'Pipeline de prospects avec historique complet des échanges',
      'Création rapide de devis professionnels et conversion en facture',
      'Suivi des paiements en ligne (ex. Stripe) et des soldes dus',
      'Moins de tâches administratives et aucun oubli de suivi'
    ],
    calTag: 'Opérations & portail client',
    calH2: 'Calendrier, réservation, gestion des tâches et portails clients',
    calDesc: `Offrez à votre équipe une organisation limpide et à vos clients un <strong>portail client</strong> dédié à votre marque pour consulter leurs dossiers, documents et rendez-vous — comme les plateformes présentées dans <a href="${links.clients}" class="ind-link">nos réalisations</a>.`,
    calBullets: [
      'Calendrier partagé et prise de rendez-vous synchronisée',
      'Suivi des tâches internes et responsabilités par membre',
      'Portail client sécurisé pour documents, devis et statut de projet',
      'Tableaux de bord opérationnels filtrés selon vos priorités'
    ],
    intTag: 'Écosystème connecté',
    intH2: 'Intégration avec vos outils existants',
    intDesc: `Votre application web s'intègre proprement à vos outils du quotidien (Google Agenda, Stripe, formulaires de site web, messagerie) et peut aussi se connecter à nos <a href="${links.ai}" class="ind-link">réceptionnistes IA et automatisations</a> pour capter et qualifier vos demandes automatiquement.`,
    intBullets: [
      'Synchronisation avec Google Agenda et vos boîtes courriel',
      'Connexion directe avec les formulaires de votre site web',
      'Intégration de paiement sécurisé et notifications automatisées',
      'Sécurité stricte : chiffrement HTTPS, accès par rôle et sauvegardes'
    ],
    procEyebrow: 'Méthode éprouvée',
    procH2: 'Notre processus de développement',
    procIntro: "Nous avançons par étapes claires et validées avec vous, afin que votre équipe puisse utiliser un outil concret rapidement.",
    procSteps: [
      { h3: 'Analyse de vos processus', p: "Cartographie de votre fonctionnement actuel, de vos irritants administratifs et des modules prioritaires à centraliser." },
      { h3: 'Maquette & architecture', p: "Validation des écrans clés, des rôles utilisateurs et des flux de travail avant le démarrage du code." },
      { h3: 'Développement & intégrations', p: "Construction modulaire de votre ERP, CRM ou portail client avec connexion à votre agenda, site web et outils de paiement." },
      { h3: 'Déploiement & prise en main', p: "Mise en ligne sécurisée, accompagnement de votre équipe et évolutions possibles au fil de vos besoins." }
    ],
    procCta: "Réserver une démonstration de l'ERP",
    costEyebrow: 'Tarification transparente',
    costH2: 'Tarifs et fonctionnalités',
    costIntro: `Commencez avec le socle <strong>ERP Quasar</strong> et ajoutez les modules ou assistants internes selon vos besoins. Consultez aussi la <a href="${links.pricing}" class="ind-link">grille complète de nos tarifs</a>.`,
    faqEyebrow: 'Questions courantes',
    faqH2: 'Questions fréquentes',
    faqs: [
      { q: 'Quelle est la différence entre un ERP sur mesure et un logiciel prêt à l’emploi ?', a: "Un logiciel prêt à l'emploi impose sa propre structure et facture souvent par utilisateur pour des fonctions dont vous ne vous servez pas. Un ERP sur mesure s'adapte exactement à vos étapes de vente, de facturation et d'opération, ce qui réduit les manipulations et le temps de formation." },
      { q: 'Faut-il tout développer à partir de zéro ?', a: "Non. Nous nous appuyons sur notre socle éprouvé ERP Quasar (CRM, calendrier, devis, factures, portail client, espace collaboratif) que nous adaptons et complétons selon votre métier, ce qui réduit les délais et les coûts." },
      { q: 'Mon logiciel peut-il se connecter à mon site web et à Google Agenda ?', a: "Oui. Les demandes soumises sur votre site peuvent alimenter directement votre CRM, et votre calendrier interne peut se synchroniser avec Google Agenda." },
      { q: 'Nos données d’entreprise sont-elles sécurisées ?', a: "Oui. Chaque application utilise le chiffrement HTTPS en transit, un contrôle d'accès strict par rôle et une séparation claire entre l'espace interne de l'équipe et le portail client." },
      { q: 'Puis-je voir l’ERP Quasar en action avant de m’engager ?', a: "Oui. Réservez une démonstration de l'ERP via le formulaire ci-dessous : nous vous présentons les modules en direct et discutons de l'adaptation à vos besoins." }
    ]
  } : {
    heroTag: 'Custom Software & ERP',
    heroH1: 'Custom Software Development That Simplifies Your Business',
    heroDesc: 'Bring your leads, quotes, invoices, schedules, and team workflows into one tailored system built around how your business actually operates—without juggling disconnected tools and spreadsheets.',
    heroCta: 'Book an ERP Demo',
    whyEyebrow: 'Off-the-Shelf vs. Custom',
    whyH2: 'Why choose custom software?',
    whyIntro: 'Most growing companies end up duct-taping five generic subscriptions and scattered spreadsheets together. Working with a <strong>custom software development company</strong> puts your operations into one clean platform designed for your team.',
    whyItems: [
      { h3: 'Off-the-shelf software: rigid and costly per seat', p: 'Generic platforms force you to bend your workflow to fit the tool, charge per user as you grow, and clutter screens with features you never use.' },
      { h3: 'Custom business management software: built around you', p: 'Tailored screens show only what your team needs—fewer clicks, fewer manual errors, and faster onboarding.' },
      { h3: 'Centralized daily operations', p: 'Eliminate double data entry across email, calendars, quotes, and billing by keeping every record in one system.' },
      { h3: 'Built to evolve with your company', p: 'Add new modules, client portals, or integrations on your schedule instead of migrating platforms every few years.' }
    ],
    svcEyebrow: 'Custom Web Application Development',
    svcH2: 'Our custom web application & ERP development service',
    svcIntro: `Whether you start from our proven <strong>Quasar ERP</strong> core or need dedicated <strong>custom web application development</strong>, we engineer fast, secure tools that work across desktop and mobile—seamlessly complementing your <a href="${links.websites}" class="ind-link">professional website</a> or <a href="${links.mobile}" class="ind-link">mobile app</a>.`,
    erpTag: 'Quasar ERP Core',
    erpH2: 'ERP & business management software',
    erpDesc: 'Our <strong>custom ERP development</strong> unifies sales, admin, and day-to-day operations in one workspace with strict role-based permissions for every team member.',
    erpBullets: [
      'Real-time operational dashboard built around your key metrics',
      'Role-based user access and module-level permissions',
      'Collaborative internal workspace for notes, SOPs, and client records',
      'Fast web interface accessible from the office or the field'
    ],
    crmTag: 'Custom CRM & Billing',
    crmH2: 'CRM, lead management, quotes, invoicing & payment tracking',
    crmDesc: 'Track every opportunity from first inquiry to paid invoice with <strong>custom CRM development</strong> wired directly into your quoting and billing workflow.',
    crmBullets: [
      'Lead pipeline with complete conversation and follow-up history',
      'Fast quote creation and one-click conversion into invoices',
      'Online payment tracking (e.g., Stripe) and outstanding balance visibility',
      'Less admin overhead and fewer missed follow-ups'
    ],
    calTag: 'Operations & Client Portals',
    calH2: 'Calendar, booking, task management & client portals',
    calDesc: `Keep schedules clear for your team and deliver branded <strong>client portal development</strong> where customers can view documents, quotes, and appointments—like the platforms featured in <a href="${links.clients}" class="ind-link">our client work</a>.`,
    calBullets: [
      'Shared team calendar and synchronized appointment booking',
      'Internal task tracking and clear ownership per team member',
      'Branded client portal for documents, quotes, and project status',
      'Tailored operational dashboards with zero clutter'
    ],
    intTag: 'Connected Stack',
    intH2: 'Integration with your existing tools',
    intDesc: `Your software connects cleanly with your daily tools (Google Calendar, Stripe, website forms, messaging) and pairs naturally with our <a href="${links.ai}" class="ind-link">AI receptionists & automation</a> when you want automated front-desk intake.`,
    intBullets: [
      'Sync with Google Calendar and business email workflows',
      'Direct lead capture from your website contact and quote forms',
      'Secure payment gateway integration and automated notifications',
      'Defense-in-depth security: HTTPS encryption, role controls, and backups'
    ],
    procEyebrow: 'Clear Delivery',
    procH2: 'Our custom software development process',
    procIntro: 'We deliver in clear, milestone-driven stages so your team gets practical value quickly without endless delays.',
    procSteps: [
      { h3: 'Workflow & requirements audit', p: 'We map your current operations, admin bottlenecks, and the core modules that will save your team the most time.' },
      { h3: 'Architecture & screen design', p: 'We validate key screens, user roles, and data flows with you before writing production code.' },
      { h3: 'Modular build & integrations', p: 'We build your custom ERP, CRM, or client portal and connect your calendar, website, and payment tools.' },
      { h3: 'Launch & team onboarding', p: 'Secure rollout, hands-on onboarding for your staff, and room to add modules as your business grows.' }
    ],
    procCta: 'Book an ERP Demo',
    costEyebrow: 'Transparent Fixed Pricing',
    costH2: 'Pricing & included features',
    costIntro: `Start with our <strong>Quasar ERP</strong> core and add custom modules or internal assistants as needed. You can also review our full <a href="${links.pricing}" class="ind-link">pricing page</a>.`,
    faqEyebrow: 'Common Questions',
    faqH2: 'Frequently Asked Questions',
    faqs: [
      { q: 'How does custom ERP development compare to off-the-shelf software?', a: 'Off-the-shelf software forces your team into rigid templates and often charges per seat for features you never use. Custom software matches your exact sales, quoting, and operational workflow—cutting clicks and admin friction.' },
      { q: 'Do we have to build everything from scratch?', a: 'No. We build on our proven Quasar ERP foundation (CRM, calendar, quotes, invoices, client portal, team workspace) and tailor it to your business—delivering faster and more cost-effectively than starting from zero.' },
      { q: 'Can the software connect to our website and Google Calendar?', a: 'Yes. Inquiries from your website can feed straight into your CRM pipeline, and your internal schedule can sync directly with Google Calendar.' },
      { q: 'How is our business and client data protected?', a: 'Every application uses HTTPS encryption in transit, strict role-based access control, and clean isolation between internal staff tools and customer-facing portals.' },
      { q: 'Can I see a live demo of Quasar ERP before deciding?', a: 'Yes. Book an ERP demo using the form below and we will walk you through the live modules and discuss how it can fit your operations.' }
    ]
  };

  const offerKeys = ['erp_core', 'chat_internal', 'voice_internal'];

  const mainHtml = `
    <section class="hero-service hero-service-bg" style="background-image:url('${webpUrl('hero_bg_apps.png')}');padding-top:calc(var(--header-height) + 4.5rem);padding-bottom:4.5rem;min-height:72vh;display:flex;align-items:center;text-align:left;">
      <div class="container">
        <div style="max-width:820px;">
          <span class="uppercase text-gold" style="display:block;margin-bottom:0.5rem;">${esc(copy.heroTag)}</span>
          <h1 style="font-size:var(--h1);line-height:1.12;margin-bottom:1.25rem;background:linear-gradient(135deg,#fff 20%,var(--gold-light) 90%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent;padding-bottom:0.15em;display:inline-block;">${esc(copy.heroH1)}</h1>
          <p style="font-size:var(--body-lg);color:var(--text-muted);max-width:60ch;margin:0 0 2rem;">${esc(copy.heroDesc)}</p>
          <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0.25rem;">${ICONS.calendar} ${esc(copy.heroCta)}</a>
        </div>
      </div>
    </section>

    ${renderVisualSection({ eyebrow: copy.whyEyebrow, h2: copy.whyH2, intro: copy.whyIntro, items: copy.whyItems, imagePng: 'hero_bg_apps.png', altBg: true })}

    <section class="feature-section">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.svcEyebrow)}</span>
          <h2>${esc(copy.svcH2)}</h2>
          <p>${copy.svcIntro}</p>
        </div>

        <div class="feature-row">
          <div class="feature-text">
            <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(copy.erpTag)}</span>
            <h2 style="margin-bottom:1.25rem;">${esc(copy.erpH2)}</h2>
            <p class="text-muted" style="margin-bottom:1rem;">${copy.erpDesc}</p>
            <ul style="list-style:none;margin-top:1.25rem;">
              ${copy.erpBullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
            </ul>
          </div>
          <div class="feature-image-wrapper">
            ${imgTag('feat_app_workflow.png', { alt: copy.erpH2, sizes: '(max-width:768px) 100vw, 560px' })}
          </div>
        </div>

        <div class="feature-row">
          <div class="feature-text">
            <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(copy.crmTag)}</span>
            <h2 style="margin-bottom:1.25rem;">${esc(copy.crmH2)}</h2>
            <p class="text-muted" style="margin-bottom:1rem;">${copy.crmDesc}</p>
            <ul style="list-style:none;margin-top:1.25rem;">
              ${copy.crmBullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
            </ul>
          </div>
          <div class="feature-image-wrapper">
            ${imgTag('feat_app_dash.png', { alt: copy.crmH2, sizes: '(max-width:768px) 100vw, 560px' })}
          </div>
        </div>

        <div class="feature-row">
          <div class="feature-text">
            <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(copy.calTag)}</span>
            <h2 style="margin-bottom:1.25rem;">${esc(copy.calH2)}</h2>
            <p class="text-muted" style="margin-bottom:1rem;">${copy.calDesc}</p>
            <ul style="list-style:none;margin-top:1.25rem;">
              ${copy.calBullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
            </ul>
          </div>
          <div class="feature-image-wrapper">
            ${imgTag('feat_app_portal.png', { alt: copy.calH2, sizes: '(max-width:768px) 100vw, 560px' })}
          </div>
        </div>

        <div class="feature-row">
          <div class="feature-text">
            <span class="uppercase text-gold" style="margin-bottom:0.5rem;display:block;">${esc(copy.intTag)}</span>
            <h2 style="margin-bottom:1.25rem;">${esc(copy.intH2)}</h2>
            <p class="text-muted" style="margin-bottom:1rem;">${copy.intDesc}</p>
            <ul style="list-style:none;margin-top:1.25rem;">
              ${copy.intBullets.map(b => `<li style="margin-bottom:0.5rem;color:var(--text-main);">✓ ${esc(b)}</li>`).join('')}
            </ul>
          </div>
          <div class="feature-image-wrapper">
            ${imgTag('feat_app_security.png', { alt: copy.intH2, sizes: '(max-width:768px) 100vw, 560px' })}
          </div>
        </div>
      </div>
    </section>

    <section class="ind-section ind-alt">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.procEyebrow)}</span>
          <h2>${esc(copy.procH2)}</h2>
          <p>${copy.procIntro}</p>
        </div>
        <ol class="ind-steps">
          ${copy.procSteps.map(st => `<li><h3>${esc(st.h3)}</h3><p>${esc(st.p)}</p></li>`).join('')}
        </ol>
        <div style="margin-top:2rem;">
          <a href="/rdv?lang=${lang}" class="btn-primary" style="margin-top:0;">${ICONS.calendar} ${esc(copy.procCta)}</a>
        </div>
      </div>
    </section>

    <section class="of-section" id="pricing">
      <div class="container">
        <div class="of-head ind-head">
          <span class="uppercase text-gold">${esc(copy.costEyebrow)}</span>
          <h2>${esc(copy.costH2)}</h2>
          <p>${copy.costIntro}</p>
        </div>
        <div data-offer="${offerKeys.join(' ')}">${renderOfferCards(offerKeys, lang)}</div>
        <p class="of-fine" data-offer-fine>${esc(OFFER_T[lang].fine)}</p>
        <p class="of-all"><a href="${ROUTES.pricing[lang]}" data-offer-all>${esc(OFFER_T[lang].all)}</a></p>
      </div>
    </section>

    <section class="ind-section ind-alt">
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${esc(copy.faqEyebrow)}</span>
          <h2>${esc(copy.faqH2)}</h2>
        </div>
        <div class="ind-faq">
          ${copy.faqs.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
        </div>
      </div>
    </section>

    ${renderRelatedServices('apps', lang)}
    ${renderContactSection(lang)}`;

  const schemas = [
    breadcrumbSchema(crumbs),
    {
      '@type': 'Service',
      name: serviceName,
      serviceType,
      description,
      provider: { '@id': `${BASE_URL}/#organization` },
      url: `${BASE_URL}${ROUTES.apps[lang]}`
    },
    {
      '@type': 'FAQPage',
      mainEntity: copy.faqs.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a }
      }))
    }
  ];

  return renderLayout({
    routeKey: 'apps',
    lang,
    title,
    description,
    ogImagePng: 'hero_bg_apps.png',
    preloadImg: webpUrl('hero_bg_apps.png'),
    needsOfferJs: true,
    schemas,
    mainHtml
  });
}

function main() {
  const homeOnly = process.argv.includes('--home-only');
  const seoGrowthOnly = process.argv.includes('--seo-growth-only');
  const websitesOnly = process.argv.includes('--websites-only');
  const marketingOnly = process.argv.includes('--marketing-only');
  const aiOnly = process.argv.includes('--ai-only');
  const appsOnly = process.argv.includes('--apps-only');
  const pricingOnly = process.argv.includes('--pricing-only');
  const realtorsOnly = process.argv.includes('--realtors-only');
  const lawFirmsOnly = process.argv.includes('--law-firms-only');
  const saveTimeOnly = process.argv.includes('--save-time-only');
  let count = 0;

  if (saveTimeOnly) {
    for (const lang of ['en', 'fr']) { writeOut(ROUTES.saveTime[lang === 'en' ? 'enFile' : 'frFile'], buildSaveTimePage(lang)); count++; }
    console.log(`BUILD_SEO_SITE_DONE: generated ${count} save-time pages only`);
    return;
  }

  if (lawFirmsOnly) {
    const lawInd = INDUSTRY_PAGES.find(i => i.key === 'law_firms');
    const realInd = INDUSTRY_PAGES.find(i => i.key === 'realtors');
    for (const lang of ['en', 'fr']) {
      const fileProp = lang === 'en' ? 'enFile' : 'frFile';
      writeOut(ROUTES.ind_law_firms[fileProp], buildIndustryPage(lawInd, lang)); count++;
      writeOut(ROUTES.ind_realtors[fileProp], buildIndustryPage(realInd, lang)); count++;
      writeOut(ROUTES.websites[fileProp], buildWebsitesPage(lang)); count++;
    }
    generateSitemap();
    console.log(`BUILD_SEO_SITE_DONE: generated ${count} pages (law-firms + realtors + websites EN/FR internal links) + sitemap.xml`);
    return;
  }

  if (realtorsOnly) {
    const ind = INDUSTRY_PAGES.find(i => i.key === 'realtors');
    for (const lang of ['en', 'fr']) {
      const fileProp = lang === 'en' ? 'enFile' : 'frFile';
      writeOut(ROUTES.ind_realtors[fileProp], buildIndustryPage(ind, lang)); count++;
      writeOut(ROUTES.websites[fileProp], buildWebsitesPage(lang)); count++;
    }
    generateSitemap();
    console.log(`BUILD_SEO_SITE_DONE: generated ${count} pages (realtors EN/FR + websites EN/FR internal links) + sitemap.xml`);
    return;
  }

  if (pricingOnly) {
    for (const lang of ['en', 'fr']) {
      const fileProp = lang === 'en' ? 'enFile' : 'frFile';
      writeOut(ROUTES.pricing[fileProp], buildPricingPage(lang)); count++;
    }
    console.log(`BUILD_SEO_SITE_DONE: generated ${count} pricing pages only (pricing.html & fr/tarifs.html)`);
    return;
  }

  if (appsOnly) {
    for (const lang of ['en', 'fr']) {
      const fileProp = lang === 'en' ? 'enFile' : 'frFile';
      writeOut(ROUTES.apps[fileProp], buildAppsPage(lang)); count++;
    }
    console.log(`BUILD_SEO_SITE_DONE: generated ${count} apps pages only (apps.html & fr/applications.html)`);
    return;
  }

  if (aiOnly) {
    for (const lang of ['en', 'fr']) {
      const fileProp = lang === 'en' ? 'enFile' : 'frFile';
      writeOut(ROUTES.ai[fileProp], buildAiPage(lang)); count++;
    }
    console.log(`BUILD_SEO_SITE_DONE: generated ${count} ai pages only (ai.html & fr/ia.html)`);
    return;
  }

  if (marketingOnly) {
    for (const lang of ['en', 'fr']) {
      const fileProp = lang === 'en' ? 'enFile' : 'frFile';
      writeOut(ROUTES.marketing[fileProp], buildMarketingPage(lang)); count++;
    }
    console.log(`BUILD_SEO_SITE_DONE: generated ${count} marketing pages only (marketing.html & fr/marketing.html)`);
    return;
  }

  if (websitesOnly) {
    for (const lang of ['en', 'fr']) {
      const fileProp = lang === 'en' ? 'enFile' : 'frFile';
      writeOut(ROUTES.websites[fileProp], buildWebsitesPage(lang)); count++;
    }
    console.log(`BUILD_SEO_SITE_DONE: generated ${count} websites pages only (websites.html & fr/sites-web.html)`);
    return;
  }

  if (seoGrowthOnly) {
    for (const lang of ['en', 'fr']) {
      const fileProp = lang === 'en' ? 'enFile' : 'frFile';
      writeOut(ROUTES.seoGrowth[fileProp], buildSeoGrowthPage(lang)); count++;
    }
    generateSitemap();
    console.log(`BUILD_SEO_SITE_DONE: generated ${count} seo-growth pages (seo-growth.html & fr/refonte-seo.html) + sitemap.xml`);
    return;
  }

  for (const lang of ['en', 'fr']) {
    const fileProp = lang === 'en' ? 'enFile' : 'frFile';
    writeOut(ROUTES.home[fileProp], buildHomePage(lang)); count++;
    if (homeOnly) continue;
    writeOut(ROUTES.pricing[fileProp], buildPricingPage(lang)); count++;
    writeOut(ROUTES.saveTime[fileProp], buildSaveTimePage(lang)); count++;
    writeOut(ROUTES.quebecAgency[fileProp], buildQuebecAgencyPage(lang)); count++;
    writeOut(ROUTES.about[fileProp], buildAboutPage(lang)); count++;
    writeOut(ROUTES.clients[fileProp], buildClientsPage(lang)); count++;
    writeOut(ROUTES.privacy[fileProp], buildLegalPage('privacy', lang)); count++;
    writeOut(ROUTES.terms[fileProp], buildLegalPage('terms', lang)); count++;

    for (const sp of SERVICE_PAGES) {
      if (sp.routeKey === 'websites') {
        writeOut(ROUTES.websites[fileProp], buildWebsitesPage(lang)); count++;
        continue;
      }
      if (sp.routeKey === 'seoGrowth') {
        writeOut(ROUTES.seoGrowth[fileProp], buildSeoGrowthPage(lang)); count++;
        continue;
      }
      if (sp.routeKey === 'marketing') {
        writeOut(ROUTES.marketing[fileProp], buildMarketingPage(lang)); count++;
        continue;
      }
      if (sp.routeKey === 'ai') {
        writeOut(ROUTES.ai[fileProp], buildAiPage(lang)); count++;
        continue;
      }
      if (sp.routeKey === 'apps') {
        writeOut(ROUTES.apps[fileProp], buildAppsPage(lang)); count++;
        continue;
      }
      writeOut(ROUTES[sp.routeKey][fileProp], buildServicePage({
        routeKey: sp.routeKey,
        lang,
        title: sp.title[lang],
        description: sp.description[lang],
        serviceName: sp.serviceName[lang],
        serviceType: sp.serviceType[lang],
        heroBgPng: sp.heroBgPng,
        heroData: sp.heroData,
        featuresList: sp.features,
        offerKeys: sp.offerKeys,
        offerHead: sp.offerHead
      }));
      count++;
    }
  }

  if (homeOnly) {
    console.log(`BUILD_SEO_SITE_DONE: generated ${count} home pages only (index.html & fr/index.html)`);
    return;
  }

  for (const lang of ['en', 'fr']) {
    for (const ind of INDUSTRY_PAGES) {
      writeOut(ROUTES[`ind_${ind.key}`][lang === 'en' ? 'enFile' : 'frFile'], buildIndustryPage(ind, lang)); count++;
    }
  }

  writeOut('404.html', build404Page());
  generateSitemap();
  console.log(`BUILD_SEO_SITE_DONE: generated ${count} bilingual EN/FR HTML pages + 404.html + sitemap.xml`);
}

main();
