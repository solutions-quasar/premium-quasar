/**
 * Loads the US National Do Not Call Registry (FTC files) into Firestore, for the SMS gate (dnc-service.js).
 *
 *   node scripts/import-dnc.js status                        loaded area codes and their age
 *   node scripts/import-dnc.js missing                       area codes of US leads with a phone that are not loaded / stale
 *   node scripts/import-dnc.js load <file>... [--date YYYY-MM-DD]
 *        <file>: a FULL area-code file downloaded from telemarketing.donotcall.gov (one number per line,
 *        any format: 2125551234, 212,5551234, 212-555-1234). Each area code found replaces its previous load.
 *        --date: the date the FTC file was downloaded (default today). Reload at least every 31 days (FTC rule).
 *
 * Run from erp/backend (same credentials as the server). Only writes the dnc_* collections.
 */
require('dotenv').config();
const fs = require('fs');
const readline = require('readline');
const { db } = require('../firebase-admin');
const dnc = require('../dnc-service');

async function readNumbers(file) {
    const out = [];
    let bad = 0;
    const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
    for await (const line of rl) {
        if (!line.trim()) continue;
        const ten = dnc.parseLine(line);
        if (ten) out.push(ten); else bad++;
    }
    return { numbers: out, bad };
}

async function load(files, registryDate) {
    if (!files.length) throw new Error('Give at least one file.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(registryDate)) throw new Error('--date must be YYYY-MM-DD.');
    const all = [];
    for (const f of files) {
        const { numbers, bad } = await readNumbers(f);
        console.log(`${f}: ${numbers.length} numbers${bad ? `, ${bad} lines ignored (header or unreadable)` : ''}`);
        all.push(...numbers);
    }
    const { byNpa } = dnc.buildBuckets(all);
    for (const [npa, exchanges] of byNpa) {
        const r = await dnc.saveAreaCode(npa, exchanges, { registryDate, source: files.map(f => require('path').basename(f)).join(', ') });
        console.log(`  ${npa}: ${r.count} registered numbers in ${r.exchanges} exchanges (registry ${registryDate})`);
    }
}

async function status() {
    const rows = await dnc.status();
    if (!rows.length) return console.log('No area code loaded: no US number is checked yet (SMS still go out).');
    for (const r of rows) console.log(`${r.npa}  ${r.fresh ? 'OK   ' : 'STALE'}  registry ${r.registryDate} (${r.ageDays} d)  ${r.count} numbers`);
}

async function missing() {
    const loaded = new Map((await dnc.status()).map(r => [r.npa, r]));
    const need = new Map();
    for (const col of ['leads', 'crm_leads']) {
        const snap = await db.collection(col).select('phone', 'phone_number', 'smsOptOut', 'doNotContact').get();
        snap.forEach(d => {
            const l = d.data();
            if (l.smsOptOut || l.doNotContact) return;
            const npa = dnc.usAreaCode(l.phone || l.phone_number);
            if (npa) need.set(npa, (need.get(npa) || 0) + 1);
        });
    }
    const rows = [...need].filter(([npa]) => !loaded.get(npa)?.fresh).sort((a, b) => b[1] - a[1]);
    if (!rows.length) return console.log('Every US area code with leads is loaded and fresh.');
    console.log('Area codes to download from the FTC (leads):');
    for (const [npa, n] of rows) console.log(`  ${npa}  ${n} leads  ${loaded.has(npa) ? `(stale: ${loaded.get(npa).registryDate})` : '(not loaded)'}`);
    console.log(rows.map(r => r[0]).join(','));
}

(async () => {
    const [cmd, ...rest] = process.argv.slice(2);
    const dateIdx = rest.indexOf('--date');
    const registryDate = dateIdx >= 0 ? rest[dateIdx + 1] : new Date().toISOString().slice(0, 10);
    const files = dateIdx >= 0 ? rest.filter((_, i) => i !== dateIdx && i !== dateIdx + 1) : rest;
    if (cmd === 'load') await load(files, registryDate);
    else if (cmd === 'status') await status();
    else if (cmd === 'missing') await missing();
    else console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]);
    process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
