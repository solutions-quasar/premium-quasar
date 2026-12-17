// Public showcase demos linked from the industry landing pages ("See an example"): fictional companies copied from
// an industry master, with demo.showcase = true (visits not tracked, no prospect alerts).
//   node scripts/create-showcase-demo.mjs plumber            → creates the missing ones (writes to production Firestore)
//   node scripts/create-showcase-demo.mjs plumber --update   → rewrites them from the current master
// The master's photos must already be on solutionsquasar.ca (deploy hosting first).
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve('d:/Antigravity projects/Premium-Quasar');
const req = createRequire(path.join(ROOT, 'erp/backend/package.json'));
req('dotenv').config({ path: path.join(ROOT, 'erp/backend/.env') });
const admin = req('firebase-admin');
const { db } = req(path.join(ROOT, 'erp/backend/firebase-admin.js'));

const SHOWCASES = {
    plumber: {
        preset: 'demo/verticals/plumber-preset.js', apply: 'applyPlumberTemplate',
        demos: [
            // Quebec: French site with English as second language, ERP in French
            { slug: 'plomberie-exemple', clinicName: 'Plomberie Exemple', lang: 'fr', lang2: 'fr', phone: '418-555-0100', email: 'info@example.com', address: 'Québec, QC' },
            // USA: English site with Spanish as second language, ERP in English
            { slug: 'example-plumbing', clinicName: 'Example Plumbing', lang: 'en', lang2: 'es', phone: '512-555-0100', email: 'info@example.com', address: 'Austin, TX' }
        ]
    }
};

const [key, ...flags] = process.argv.slice(2);
const set = SHOWCASES[key];
if (!set) throw new Error(`Name a master: ${Object.keys(SHOWCASES).join(', ')}`);
const mod = await import(pathToFileURL(path.join(ROOT, set.preset)).href);

for (const base of set.demos) {
    const same = await db.collection('demos').where('slug', '==', base.slug).get();
    const mine = same.docs.find(d => d.data().showcase === true);
    if (same.size && !mine) { console.log(`${base.slug}: slug taken by another demo, skipped`); continue; }
    if (mine && !flags.includes('--update')) { console.log(`${base.slug}: exists (${mine.id})`); continue; }
    const demo = mod[set.apply]({ ...base }, { pages: true });
    const doc = { ...demo, showcase: true, masterKey: key, draft: false, source: 'showcase', buildMethod: `master:${key}`, updatedAt: new Date().toISOString() };
    if (mine) { await mine.ref.set(doc); console.log(`${base.slug}: updated (${mine.id})`); continue; }
    const ref = await db.collection('demos').add({ ...doc, createdAt: admin.firestore.FieldValue.serverTimestamp() });
    console.log(`${base.slug}: created (${ref.id}) → https://solutionsquasar.ca/d/${base.slug}`);
}
process.exit(0);
