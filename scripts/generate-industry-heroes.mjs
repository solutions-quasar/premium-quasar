// Hero photos of the industry landing pages, made with OpenAI images (same model list as erp/backend/demos/images.js).
//   node scripts/generate-industry-heroes.mjs plumbers        → one trade
//   node scripts/generate-industry-heroes.mjs --missing       → every trade that has no image yet
// Writes <root>/hero_bg_ind_<key>.png; then run scripts/optimize-images.mjs (WebP + manifest) and build-seo-site.mjs.
// Costs money (about 0.17 $ per image in high quality): never run it in a loop or on a schedule.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { INDUSTRY_PAGES } from './industry-pages.mjs';

const ROOT = path.resolve('d:/Antigravity projects/Premium-Quasar');
const req = createRequire(path.join(ROOT, 'erp/backend/package.json'));
req('dotenv').config({ path: path.join(ROOT, 'erp/backend/.env') });
const OpenAI = req('openai');

const MODELS = [process.env.DEMO_IMAGE_MODEL, 'gpt-image-2', 'gpt-image-1.5', 'gpt-image-1'].filter(Boolean);

// The page puts the headline, the text and the button over the lower left of the photo, on the site's black and gold
const prompt = (scene) => `${scene}

Composition: wide landscape photo used full screen behind a website headline. The subject sits in the right half of the frame; the left half, and above all the lower left quarter, stays calm, dark and out of focus so white text stays readable over it.
Style: high-end editorial photography, photorealistic, low-key lighting with warm amber and golden highlights against deep charcoal and near-black shadows, shallow depth of field, subtle film grain, premium and trustworthy mood.
Strict rules: no visible faces or identifiable people (only hands, or a figure from behind); no text, letters, signs, logos, brand names or watermarks.`;

async function generate(text) {
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 120000, maxRetries: 0 });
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

const args = process.argv.slice(2);
if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY missing in erp/backend/.env');
const file = (ind) => path.join(ROOT, `hero_bg_ind_${ind.key}.png`);
const list = args.includes('--missing')
  ? INDUSTRY_PAGES.filter(i => !fs.existsSync(file(i)))
  : INDUSTRY_PAGES.filter(i => args.includes(i.key));
if (!list.length) throw new Error('Name a trade key (e.g. plumbers) or pass --missing');

for (const ind of list) {
  if (!ind.heroScene) throw new Error(`${ind.key}: heroScene missing`);
  const { buf, model } = await generate(prompt(ind.heroScene));
  fs.writeFileSync(file(ind), buf);
  console.log(`${ind.key}: ${path.basename(file(ind))} (${model}, ${Math.round(buf.length / 1024)} KB)`);
}
