// Photos of an industry master demo (shared by every demo copied from it), made with OpenAI images.
//   node scripts/generate-master-images.mjs plumber            → the missing photos of that master
//   node scripts/generate-master-images.mjs plumber --force    → redo all of them
// Writes demo/assets/verticals/<master>-<name>.webp (1536 px wide, WebP via ffmpeg).
// Costs money (about 0.17 $ per image in high quality): never run it in a loop or on a schedule.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve('d:/Antigravity projects/Premium-Quasar');
const OUT = path.join(ROOT, 'demo/assets/verticals');
const FFMPEG = path.join(ROOT, 'erp/backend/node_modules/ffmpeg-static/ffmpeg.exe');
const req = createRequire(path.join(ROOT, 'erp/backend/package.json'));
req('dotenv').config({ path: path.join(ROOT, 'erp/backend/.env') });
const OpenAI = req('openai');
const MODELS = [process.env.DEMO_IMAGE_MODEL, 'gpt-image-2', 'gpt-image-1.5', 'gpt-image-1'].filter(Boolean);

const STYLE = `Style: professional commercial photography for a local plumbing company website, photorealistic, natural daylight, clean and bright modern Canadian home, true-to-life colours, shallow depth of field.
Strict rules: no visible faces or identifiable people (only hands, forearms, or a figure from behind / cropped at the shoulders); no text, letters, numbers, signs, logos, brand names or watermarks anywhere, including on clothing, tools, vans and equipment.`;

const MASTERS = {
    plumber: {
        about: 'A tidy plumber’s work van parked in the driveway of a suburban house on a sunny morning, rear doors open showing neatly organised shelves of fittings, pipes and tools; a plumber in a navy work shirt seen from behind carries a toolbox toward the front door.',
        'svc-plumbing': 'A plumber’s hands installing a new chrome faucet on a white bathroom vanity sink in a bright, freshly renovated bathroom, open toolbag and adjustable wrench on a towel beside the sink.',
        'svc-water-heater': 'A plumber’s hands tightening a copper fitting on a brand-new white tank water heater in a clean, well-lit basement utility room, with an expansion tank and neat copper and PEX lines.',
        'svc-drain': 'A plumber’s gloved hands feeding a professional drain-cleaning cable into a floor drain in a clean laundry room, drum machine beside it, protective drop cloth on the floor.',
        'svc-sump-pump': 'A new sump pump being installed in a clean sump pit in a finished basement corner, with a white PVC discharge pipe and check valve, plumber’s hands and a level visible.',
        'svc-backflow': 'Close-up of a newly installed backflow valve (sewer backwater valve) with a clear inspection cover in a basement floor, plumber’s hands checking the cover, clean concrete and PVC piping.'
    }
};

async function generate(text) {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 150000, maxRetries: 0 });
    let last;
    for (const model of MODELS) {
        try {
            const r = await openai.images.generate({ model, prompt: text, size: '1536x1024', quality: 'high', output_format: 'png', n: 1 });
            const b64 = r.data?.[0]?.b64_json;
            if (!b64) throw new Error('empty image');
            return { buf: Buffer.from(b64, 'base64'), model };
        } catch (e) {
            last = e;
            if (!/model|not found|does not exist|unsupported|invalid/i.test(e.message || '') || e.status === 429) break;
        }
    }
    throw last;
}

const [master, ...flags] = process.argv.slice(2);
const set = MASTERS[master];
if (!set) throw new Error(`Name a master: ${Object.keys(MASTERS).join(', ')}`);
if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY missing in erp/backend/.env');
fs.mkdirSync(OUT, { recursive: true });

await Promise.all(Object.entries(set).map(async ([name, scene]) => {
    const out = path.join(OUT, `${master}-${name}.webp`);
    if (fs.existsSync(out) && !flags.includes('--force')) return console.log(`${name}: exists`);
    const { buf, model } = await generate(`${scene}\n\n${STYLE}`);
    const tmp = path.join(os.tmpdir(), `${master}-${name}-${Date.now()}.png`);
    fs.writeFileSync(tmp, buf);
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-c:v', 'libwebp', '-quality', '80', out]);
    fs.unlinkSync(tmp);
    console.log(`${name}: ${path.basename(out)} (${model}, ${Math.round(fs.statSync(out).size / 1024)} KB)`);
}));
