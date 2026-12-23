import fs from 'node:fs';
import path from 'node:path';
import { INDUSTRY_PAGES } from './industry-pages.mjs';

const ROOT = path.resolve('d:/Antigravity projects/Premium-Quasar');
const BASE_URL = 'https://solutionsquasar.ca';

const fb = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8'));
const rewrites = new Map((fb.hosting?.rewrites || []).map(r => [r.source, r.destination]));
const redirects = new Map((fb.hosting?.redirects || []).map(r => [r.source, r.destination]));

const sitemapXml = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const sitemapLocs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim());

function urlPathToFile(urlPath) {
  let clean = urlPath.split('#')[0].split('?')[0];
  if (rewrites.has(clean)) clean = rewrites.get(clean);
  if (redirects.has(clean)) clean = redirects.get(clean);
  if (clean === '/' || clean === '') return 'index.html';
  if (clean === '/fr' || clean === '/fr/') return 'fr/index.html';
  if (clean === '/erp' || clean === '/erp/') return 'erp/index.html';
  if (clean === '/rdv') return 'rdv.html';
  return clean.replace(/^\/+/, '');
}

const errors = [];
const titles = new Map();
const descs = new Map();
const stats = [];

const expectedFiles = [
  'index.html', 'websites.html', 'apps.html', 'ai.html', 'save-time.html', 'web-agency-quebec.html', 'marketing.html', 'seo-growth.html',
  'mobile.html', 'pricing.html', 'about.html', 'clients.html', 'privacy.html', 'terms.html',
  'fr/index.html', 'fr/sites-web.html', 'fr/applications.html', 'fr/ia.html', 'fr/gagner-du-temps.html', 'fr/agence-web-quebec.html', 'fr/marketing.html', 'fr/refonte-seo.html',
  'fr/mobile.html', 'fr/tarifs.html', 'fr/a-propos.html', 'fr/realisations.html', 'fr/confidentialite.html', 'fr/conditions.html',
  ...INDUSTRY_PAGES.flatMap(i => [`websites/${i.slug.en}.html`, `fr/sites-web/${i.slug.fr}.html`])
];

for (const rel of expectedFiles) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    errors.push(`MISSING FILE: ${rel}`);
    continue;
  }
  const html = fs.readFileSync(full, 'utf8');
  const langM = html.match(/<html\s+lang="([^"]+)"\s+data-ssr="1">/);
  if (!langM) errors.push(`${rel}: missing lang or data-ssr="1"`);
  const expectedLang = rel.startsWith('fr/') ? 'fr' : 'en';
  if (langM && langM[1] !== expectedLang) errors.push(`${rel}: wrong lang=${langM[1]}`);

  const title = (html.match(/<title>([^<]+)<\/title>/) || [])[1]?.trim() || '';
  const desc = (html.match(/<meta\s+name="description"\s+content="([^"]+)"/) || [])[1]?.trim() || '';
  const canonical = (html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/) || [])[1] || '';

  if (!title) errors.push(`${rel}: missing title`);
  else if (titles.has(title)) errors.push(`${rel}: duplicate title with ${titles.get(title)}: ${title}`);
  else titles.set(title, rel);

  if (!desc) errors.push(`${rel}: missing meta description`);
  else if (descs.has(desc)) errors.push(`${rel}: duplicate description with ${descs.get(desc)}`);
  else descs.set(desc, rel);

  if (!canonical.startsWith(BASE_URL)) errors.push(`${rel}: invalid canonical ${canonical}`);
  if (!sitemapLocs.includes(canonical)) errors.push(`${rel}: canonical not in sitemap.xml: ${canonical}`);

  // Hreflang check
  const hreflangs = Object.fromEntries(
    [...html.matchAll(/<link\s+rel="alternate"\s+hreflang="([^"]+)"\s+href="([^"]+)"/g)].map(m => [m[1], m[2]])
  );
  for (const hl of ['en', 'fr', 'x-default']) {
    if (!hreflangs[hl]) errors.push(`${rel}: missing hreflang=${hl}`);
    else {
      const targetRel = urlPathToFile(hreflangs[hl].replace(BASE_URL, ''));
      if (!fs.existsSync(path.join(ROOT, targetRel))) {
        errors.push(`${rel}: broken hreflang=${hl} -> ${hreflangs[hl]} (${targetRel})`);
      }
    }
  }

  // H1 check
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m => m[1].replace(/<[^>]+>/g, '').trim());
  if (h1s.length !== 1 || !h1s[0]) errors.push(`${rel}: expected exactly 1 non-empty H1, got ${h1s.length}`);

  // JSON-LD check
  const ldMatches = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
  if (ldMatches.length !== 1) errors.push(`${rel}: expected 1 JSON-LD block, got ${ldMatches.length}`);
  else {
    try {
      const parsed = JSON.parse(ldMatches[0][1]);
      if (!Array.isArray(parsed['@graph']) || !parsed['@graph'].some(n => n['@type'] === 'Organization')) {
        errors.push(`${rel}: JSON-LD missing Organization in @graph`);
      }
      if (JSON.stringify(parsed).includes('aggregateRating')) {
        errors.push(`${rel}: fabricated aggregateRating found!`);
      }
    } catch (e) {
      errors.push(`${rel}: JSON-LD parse error: ${e.message}`);
    }
  }

  // Image check
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
  for (const img of imgs) {
    const src = (img.match(/\bsrc="([^"]+)"/) || [])[1] || '';
    const w = (img.match(/\bwidth="([^"]+)"/) || [])[1];
    const h = (img.match(/\bheight="([^"]+)"/) || [])[1];
    const hasAlt = /\balt="/.test(img);
    if (!w || !h) errors.push(`${rel}: img missing width/height: ${src}`);
    if (!hasAlt) errors.push(`${rel}: img missing alt: ${src}`);
    if (src.startsWith('/')) {
      const imgFile = path.join(ROOT, src.replace(/^\/+/, ''));
      if (!fs.existsSync(imgFile)) errors.push(`${rel}: missing image file ${src}`);
    }
  }

  // Internal link check
  const anchors = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map(m => m[1]);
  let internalCount = 0;
  for (const href of anchors) {
    if (href === '#') errors.push(`${rel}: dead href="#" link found`);
    if (href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('#')) continue;
    if (href.startsWith('/d/')) continue;   // demo sites: served by a firebase.json rewrite, not files
    internalCount++;
    const targetFile = urlPathToFile(href);
    if (!fs.existsSync(path.join(ROOT, targetFile))) {
      errors.push(`${rel}: broken internal link ${href} -> ${targetFile}`);
    }
  }

  // Visible text word count (JS disabled)
  const body = html
    .replace(/<head\b[\s\S]*?<\/head>/gi, ' ')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const words = body.match(/[\p{L}\p{N}]+/gu) || [];

  stats.push({
    file: rel,
    lang: expectedLang,
    htmlKB: +(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1),
    wordsNoJs: words.length,
    h1Count: h1s.length,
    imgs: imgs.length,
    internalLinks: internalCount
  });
}

// Verify every sitemap.xml URL resolves to an existing file
for (const loc of sitemapLocs) {
  const rel = urlPathToFile(loc.replace(BASE_URL, ''));
  if (!fs.existsSync(path.join(ROOT, rel))) {
    errors.push(`sitemap.xml 404: ${loc} -> ${rel}`);
  }
}

// Check 404.html exists & has noindex
const html404 = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8');
if (!html404.includes('noindex')) errors.push('404.html missing noindex');

console.log(`VALIDATED ${stats.length} pages | sitemap URLs=${sitemapLocs.length} | ERRORS=${errors.length}`);
console.table(stats.slice(0, 12));
console.table(stats.slice(12));
if (errors.length) {
  console.error('VALIDATION ERRORS:\n' + errors.join('\n'));
  process.exit(1);
}
