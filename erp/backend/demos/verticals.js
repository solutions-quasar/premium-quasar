/**
 * Industry templates on the server (SMS and batch demos), same file as the ERP and the demo site:
 * /demo/verticals/<name>-preset.js. Local: read from the repo. Cloud Function: that folder is not deployed with
 * the functions, so it is fetched once from the hosting site, saved in /tmp and imported from there.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const DIR = path.join(__dirname, '..', '..', '..', 'demo', 'verticals');
const loading = {};

async function load(name) {
    const local = path.join(DIR, `${name}.js`);
    if (fs.existsSync(local)) return import(pathToFileURL(local).href);
    const res = await fetch(`https://solutionsquasar.ca/demo/verticals/${name}.js`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`modèle ${name} HTTP ${res.status}`);
    const file = path.join(os.tmpdir(), `${name}-${Date.now()}.mjs`);
    fs.writeFileSync(file, await res.text());
    return import(pathToFileURL(file).href);
}
const preset = (name = 'funeral-preset') => (loading[name] ||= load(name).catch(e => { delete loading[name]; throw e; }));

/** Funeral home → the funeral master template (its pages replace the offer pages). Returns null otherwise. */
async function applyVertical(demo) {
    const m = await preset('funeral-preset');
    if (!m.isFuneralIndustry(demo)) return null;
    return m.applyFuneralTemplate(demo, { pages: true });
}

/** Plumber master (/demo/verticals/plumber-preset.js): its pages, services, sample reviews and ERP demo data. */
async function applyPlumber(demo) {
    const m = await preset('plumber-preset');
    return m.applyPlumberTemplate(demo, { pages: true });
}

module.exports = { applyVertical, applyPlumber };
