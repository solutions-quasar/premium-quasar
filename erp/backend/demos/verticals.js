/**
 * Industry templates on the server (SMS and batch demos), same file as the ERP and the demo site:
 * /demo/verticals/funeral-preset.js. Local: read from the repo. Cloud Function: that folder is not deployed with
 * the functions, so it is fetched once from the hosting site, saved in /tmp and imported from there.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const LOCAL = path.join(__dirname, '..', '..', '..', 'demo', 'verticals', 'funeral-preset.js');
const REMOTE = 'https://solutionsquasar.ca/demo/verticals/funeral-preset.js';
let loading = null;

async function load() {
    if (fs.existsSync(LOCAL)) return import(pathToFileURL(LOCAL).href);
    const res = await fetch(REMOTE, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`modèle funéraire HTTP ${res.status}`);
    const file = path.join(os.tmpdir(), `funeral-preset-${Date.now()}.mjs`);
    fs.writeFileSync(file, await res.text());
    return import(pathToFileURL(file).href);
}
const preset = () => (loading ||= load().catch(e => { loading = null; throw e; }));

/** Funeral home → the funeral master template (its pages replace the offer pages). Returns null otherwise. */
async function applyVertical(demo) {
    const m = await preset();
    if (!m.isFuneralIndustry(demo)) return null;
    return m.applyFuneralTemplate(demo, { pages: true });
}

module.exports = { applyVertical };
