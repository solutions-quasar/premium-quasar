/**
 * Export of a demo as the client's own website, ready for a new Firebase project (ERP › demo › "Exporter le site").
 *
 *   POST /api/demos/:id/export (staff) { design: index in the demo's designs (0 = recommended), email? }
 *   → ZIP in Storage (exports/<demoId>/…) { url, name, size, files, images, warnings }
 *
 * The ZIP: index.html + site.json (the demo's content, one design) + the site's scripts and styles (fetched from
 * solutionsquasar.ca, current versions) + the photos downloaded into assets/img/ + firebase.json + .firebaserc +
 * LISEZMOI.md. It runs with no Quasar database: the loader's export mode (window.QUASAR_SITE) reads site.json, shows
 * that one design, and the contact form opens an email to the business. No demo AI agent, no tracking.
 */
const zlib = require('zlib');
const crypto = require('crypto');
const axios = require('axios');
const { admin, db } = require('../firebase-admin');

const PUBLIC = process.env.DEMO_PUBLIC_SITE || 'https://solutionsquasar.ca';
const BUCKET = process.env.DEMO_IMAGE_BUCKET || 'quasar-erp-b26d5.firebasestorage.app';
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Site files taken from the live site (their current version)
const HEROES = ['catalog'];   // one design only ("Classique immersif"): just its settings
const FILES = ['demo/template-loader.js', 'demo/site.css', 'demo/agent-chat.js', 'demo/voice-call.js', 'demo/quasar-cta.js', 'demo/offer-price.js', 'demo/track.js', 'demo/sections.js', 'demo/verticals/funeral.js', ...HEROES.map(h => `demo/heroes/${h}.js`)];
// What the client's site shows (no ERP data, no tracking, no video…)
const CONTENT = ['clinicName', 'industry', 'lang', 'lang2', 'websiteUrl', 'theme', 'style', 'headingFont', 'primaryColor', 'secondaryColor', 'bgColor', 'btnRadius', 'cardRadius', 'imgRadius', 'logoUrl', 'logoMobileUrl', 'logo', 'nav', 'pages', 'widget', 'heroImage', 'heroImageMobile', 'heroVideo', 'heroVideoBrightness', 'heroVideoOpacity', 'aboutImage', 'heroHeadline', 'heroHeadline_fr', 'heroSubhead', 'heroSubhead_fr', 'heroCta', 'heroCta_fr', 'aboutText', 'aboutText_fr', 'services', 'team', 'reviews', 'gallery', 'copy', 'email', 'phone', 'address', 'hours', 'hours_fr', 'social', 'google', 'altDesign', 'slug', 'customSections', 'faviconUrl', 'customCss', 'vertical', 'funeral'];

// ---------- ZIP (deflate, no dependency) ----------
function zip(entries) {
    const parts = [], central = [];
    let offset = 0;
    const dosTime = (d) => ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff;
    const dosDate = (d) => (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;
    const now = new Date();
    for (const { name, data } of entries) {
        const raw = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
        const crc = zlib.crc32(raw) >>> 0;
        const def = zlib.deflateRawSync(raw, { level: 9 });
        const stored = def.length >= raw.length;               // images: already compressed
        const body = stored ? raw : def;
        const fname = Buffer.from(name, 'utf8');
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(stored ? 0 : 8, 8);
        local.writeUInt16LE(dosTime(now), 10); local.writeUInt16LE(dosDate(now), 12); local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(body.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(fname.length, 26); local.writeUInt16LE(0, 28);
        parts.push(local, fname, body);
        const c = Buffer.alloc(46);
        c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(stored ? 0 : 8, 10);
        c.writeUInt16LE(dosTime(now), 12); c.writeUInt16LE(dosDate(now), 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(raw.length, 24);
        c.writeUInt16LE(fname.length, 28); c.writeUInt32LE(offset, 42);
        central.push(c, fname);
        offset += 30 + fname.length + body.length;
    }
    const cd = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat([...parts, cd, end]);
}

// ---------- pieces of the site ----------
const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm' };
async function download(url) {
    const r = await axios.get(url, { responseType: 'arraybuffer', timeout: 20000, maxContentLength: 12e6, headers: { 'User-Agent': 'Mozilla/5.0 (Quasar site export)' } });
    const type = String(r.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!EXT[type]) throw new Error(`type ${type || '?'}`);
    return { data: Buffer.from(r.data), ext: EXT[type] };
}

/** Every photo URL of the site → its own copy in assets/img/ (the URL is kept when a copy fails). */
async function localImages(site) {
    const urls = new Set();
    const add = (u) => { if (typeof u === 'string' && /^https:\/\//.test(u)) urls.add(u); };
    ['logoUrl', 'logoMobileUrl', 'faviconUrl', 'heroImage', 'heroImageMobile', 'heroVideo', 'aboutImage'].forEach(k => add(site[k]));
    (site.gallery || []).forEach(add);
    (site.pages || []).forEach(p => add(p.heroImage));
    (site.services || []).forEach(s => add(s.image));
    (site.team || []).forEach(m => add(m?.photo));
    (site.designs || []).forEach(x => add(x.params?.image));
    const map = new Map(), files = [], warnings = [];
    (site.customSections || []).forEach(s => Object.values(s.images || {}).forEach(add));
    const list = [...urls];
    let n = 0;
    for (let i = 0; i < list.length; i += 6) {
        await Promise.all(list.slice(i, i + 6).map(async (u) => {
            try { const f = await download(u); const name = `assets/img/${String(++n).padStart(2, '0')}.${f.ext}`; files.push({ name, data: f.data }); map.set(u, `/${name}`); }
            catch (e) { warnings.push(`Image non copiée (lien conservé) : ${u.slice(0, 90)} — ${e.message}`); }
        }));
    }
    const swap = (u) => (map.get(u) || u);
    site.logoUrl = swap(site.logoUrl); site.logoMobileUrl = swap(site.logoMobileUrl); site.faviconUrl = swap(site.faviconUrl); site.heroImage = swap(site.heroImage); site.heroImageMobile = swap(site.heroImageMobile); site.heroVideo = swap(site.heroVideo); site.aboutImage = swap(site.aboutImage);
    site.gallery = (site.gallery || []).map(swap);
    if (site.pages) site.pages = site.pages.map(p => ({ ...p, heroImage: swap(p.heroImage) }));
    site.services = (site.services || []).map(s => ({ ...s, image: swap(s.image) }));
    if (Array.isArray(site.team)) site.team = site.team.map(m => ({ ...m, photo: swap(m.photo) }));
    site.designs = (site.designs || []).map(x => ({ ...x, params: x.params?.image ? { ...x.params, image: swap(x.params.image) } : x.params }));
    if (site.customSections) site.customSections = site.customSections.map(s => ({ ...s, images: Object.fromEntries(Object.entries(s.images || {}).map(([k, u]) => [k, swap(u)])) }));
    return { files, warnings };
}

function indexHtml(site, email) {
    const fr = site.lang === 'fr';
    const title = `${site.clinicName || ''}${(fr ? site.heroHeadline_fr : site.heroHeadline) ? ` — ${fr ? site.heroHeadline_fr || site.heroHeadline : site.heroHeadline || site.heroHeadline_fr}` : ''}`;
    const desc = (fr ? site.heroSubhead_fr || site.heroSubhead : site.heroSubhead || site.heroSubhead_fr) || '';
    const icon = site.faviconUrl || site.logoUrl || '';
    return `<!DOCTYPE html>
<html lang="${fr ? 'fr' : 'en'}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(desc)}">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(desc)}">
    ${/^\/assets\//.test(site.heroImage || '') ? `<meta property="og:image" content="${esc(site.heroImage)}">` : ''}
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Inter+Tight:wght@500;600;700&display=swap" rel="stylesheet">
    <link href="https://fonts.googleapis.com/icon?family=Material+Icons+Round" rel="stylesheet">
    <link rel="stylesheet" href="/demo/site.css">
    ${icon ? `<link rel="icon" href="${esc(icon)}" id="demo-favicon">` : '<link rel="icon" href="data:," id="demo-favicon">'}
    <script>window.QUASAR_SITE = ${JSON.stringify({ data: '/site.json', email: email || site.email || '' })};</script>
</head>
<body>
    <div id="app" aria-live="polite"></div>
    <div id="demo-loader"><div class="loader-ring"></div></div>
    <div id="lightbox" hidden><button class="lb-close" aria-label="Fermer"><span class="material-icons-round">close</span></button><img alt=""></div>
    <script type="module" src="/demo/template-loader.js"></script>
</body>
</html>
`;
}

const firebaseJson = () => JSON.stringify({
    hosting: {
        public: '.',
        ignore: ['firebase.json', '.firebaserc', 'LISEZMOI.md', '**/.*'],
        cleanUrls: true,
        headers: [
            { source: '**/*.@(html|json)', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
            { source: '**/*.@(js|css)', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }] },
            { source: 'assets/**', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }
        ]
    }
}, null, 2);

const readme = (site, design, warnings) => `# Site de ${site.clinicName}

Exporté depuis la démo Quasar le ${new Date().toISOString().slice(0, 10)} · design : ${design}.
Site statique prêt pour Firebase Hosting : aucune base de données, aucun serveur.

## Mettre en ligne dans un nouveau projet Firebase

1. Créez le projet : https://console.firebase.google.com → « Ajouter un projet » (Google Analytics facultatif).
   Dans le projet : Build → Hosting → « Commencer » (les étapes de la console peuvent être passées).
2. Sur l'ordinateur (une fois) : \`npm install -g firebase-tools\` puis \`firebase login\`.
3. Dans ce dossier : remplacez \`CHANGER-MOI\` dans \`.firebaserc\` par l'identifiant du projet
   (ou lancez \`firebase use --add\`).
4. \`firebase deploy --only hosting\` → le site est en ligne sur https://<identifiant>.web.app
5. Nom de domaine du client : Hosting → « Ajouter un domaine personnalisé », puis les enregistrements DNS indiqués.

## Modifier le contenu

- Textes, services, avis, couleurs : \`site.json\` (mêmes champs que la démo).
- Design : \`site.json\` → \`designs\` (un seul design, avec ses réglages).
- Photos : \`assets/img/\`.
- Le formulaire de contact ouvre un courriel adressé à : ${site.email || '(aucun courriel : à ajouter dans index.html → window.QUASAR_SITE.email)'}

## Pas inclus (à brancher au besoin)

- L'assistant IA de la démo (clavardage et appel) : il fonctionne sur les serveurs de Quasar.
- L'envoi du formulaire sans logiciel de courriel (ex. Firebase Functions, Formspree).
- Statistiques de visite (ex. Google Analytics).
${warnings.length ? `\n## À vérifier\n\n${warnings.map(w => `- ${w}`).join('\n')}\n` : ''}`;

async function exportSite(demoId, user, { design = 0, email = '' } = {}) {
    const ref = db.collection('demos').doc(String(demoId));
    const snap = await ref.get();
    if (!snap.exists) throw err('Démo introuvable.', 404);
    const d = snap.data();
    // The design kept: one of the demo's designs, or one of the two classic ones
    const chosen = Array.isArray(d.designs) && d.designs.length ? d.designs : null;
    const i = Math.max(0, Math.min((chosen ? chosen.length : 2) - 1, Math.round(Number(design) || 0)));
    const style1 = d.style || (d.theme === 'full' ? 'immersive' : 'editorial');
    const classic = [style1, style1 === 'immersive' ? 'editorial' : 'immersive'];
    const pickDesign = chosen ? { hero: chosen[i].hero, params: chosen[i].params || {} } : { hero: `classic-${classic[i]}`, params: {} };

    const site = Object.fromEntries(CONTENT.filter(k => d[k] !== undefined).map(k => [k, d[k]]));
    site.id = d.slug || demoId;
    site.designs = [pickDesign];
    if (Array.isArray(site.customSections)) site.customSections = site.customSections.filter(s => s && !s.hidden);

    const [{ files: images, warnings }, code] = await Promise.all([
        localImages(site),
        Promise.all(FILES.map(async (f) => {
            const r = await axios.get(`${PUBLIC}/${f}`, { responseType: 'text', timeout: 20000, transformResponse: x => x });
            return { name: f, data: String(r.data) };
        }))
    ]);
    const mail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '') ? email : '';
    const entries = [
        { name: 'index.html', data: indexHtml(site, mail) },
        { name: 'site.json', data: JSON.stringify(site, null, 2) },
        // The loader imports the Quasar database setup: none here (the exported site reads site.json)
        { name: 'erp/js/firebase-config.js', data: '// Exported site: no database (content in /site.json)\nexport const db = null;\nexport const auth = null;\nexport const storage = null;\n' },
        ...code, ...images,
        { name: 'firebase.json', data: firebaseJson() },
        { name: '.firebaserc', data: JSON.stringify({ projects: { default: 'CHANGER-MOI' } }, null, 2) },
        { name: 'LISEZMOI.md', data: readme(site, pickDesign.hero, warnings) }
    ];
    const buf = zip(entries);
    const name = `${d.slug || demoId}-site-${new Date().toISOString().slice(0, 10)}.zip`;
    const dest = `exports/${demoId}/${Date.now()}-${name}`;
    const token = crypto.randomUUID();
    await admin.storage().bucket(BUCKET).file(dest).save(buf, { resumable: false, metadata: { contentType: 'application/zip', contentDisposition: `attachment; filename="${name}"`, metadata: { firebaseStorageDownloadTokens: token } } });
    const url = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`;
    const at = new Date().toISOString();
    await ref.set({ lastExport: { at, by: user?.email || null, design: pickDesign.hero, url, size: buf.length } }, { merge: true });
    return { url, name, size: buf.length, files: entries.length, images: images.length, design: pickDesign.hero, warnings };
}

module.exports = { exportSite, _zip: zip, _localImages: localImages, _CONTENT: CONTENT };
