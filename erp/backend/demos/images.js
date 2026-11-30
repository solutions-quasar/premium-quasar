/**
 * AI images for a demo website (staff only): one image per call, so each request stays well under the 60 s proxy limit.
 *
 *   POST /api/demos/:id/images  { slot: 'hero' | 'about' | 'service:<index>' | 'gallery' }  → { url, slot }
 *
 * Images show places, objects, materials and work in progress: never identifiable faces, fake staff, fake customers,
 * fake results or text. Stored in Firebase Storage (demos/ai/<id>/…) with a download token, then written on the demo.
 */
const crypto = require('crypto');
const OpenAI = require('openai');
const { admin, db } = require('../firebase-admin');

const BUCKET = process.env.DEMO_IMAGE_BUCKET || 'quasar-erp-b26d5.firebasestorage.app';
// First available model wins (names change over time; override with DEMO_IMAGE_MODEL)
const MODELS = [process.env.DEMO_IMAGE_MODEL, 'gpt-image-2', 'gpt-image-1.5', 'gpt-image-1'].filter(Boolean);
let workingModel = null;

const t = (v, max = 400) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

function subjectOf(d, slot) {
    const biz = t(d.clinicName, 120);
    const industry = t(d.industry, 60);
    const city = t(String(d.address || '').split(',').slice(-2, -1)[0], 60);
    const about = t(d.aboutText || d.aboutText_fr, 500);
    if (slot === 'hero') return `Hero image for the website of ${biz}, a ${industry}${city ? ` in ${city}` : ''}. Show the most inviting, premium view of the place or of the work this business does (for example its welcoming interior, its workspace, its finished work or its setting). It is shown full width with the headline over its lower part: keep the lower third calm and slightly darker, the subject in the upper two thirds. ${about ? `Context: ${about}` : ''}`;
    if (slot === 'about') return `Image for the "About us" section of ${biz} (${industry}): a calm, authentic detail of the place or the craft — tools, materials, a corner of the workspace, natural light. ${about ? `Context: ${about}` : ''}`;
    if (slot === 'gallery') return `Atmosphere image for ${biz} (${industry}): an elegant detail of the place, the materials or the work.`;
    const i = Number(String(slot).split(':')[1]);
    const s = (d.services || [])[i];
    if (!s) throw err('Service introuvable.', 404);
    // Vary the framing so the service cards don't all show the same room
    const framing = ['a close-up macro detail of the specific tools or materials of this service', 'a still life of the objects that symbolize this service, on a clean surface', 'a medium shot of the equipment specific to this service, with depth', 'an overhead flat-lay of the materials of this service', 'an abstract, soft-focus detail evoking the result of this service', 'a wide, airy view of the space where this service happens'][i % 6];
    return `Image illustrating the service "${t(s.title || s.title_fr, 100)}" offered by ${biz} (${industry}). ${t(s.description || s.description_fr, 400)} Composition: ${framing}. Show the service through the setting, the equipment, the materials or the result — not through a person posing.`;
}

function promptFor(d, slot) {
    const palette = [d.primaryColor, d.secondaryColor].filter(c => /^#[0-9a-f]{6}$/i.test(c || '')).join(' and ');
    return `${subjectOf(d, slot)}

Style: high-end editorial photography for a modern website in 2026, photorealistic, natural soft light, shallow depth of field, clean composition with negative space, subtle color grading${palette ? ` that harmonizes with the brand colors ${palette}` : ''}. Wide landscape framing.
Strict rules: no visible faces or identifiable people (if a person is needed, only hands or a figure from behind, out of focus); no text, letters, signs, logos or watermarks; no before/after or medical result; no brand names; nothing that pretends to be the real staff, customers or premises of this business.`;
}

// Measured with gpt-image-2 at 1536x1024: medium ≈ 1 370 image tokens (~0.04 $), low ≈ 160 (~0.005 $).
// The hero is shown full screen (medium); cards and sections look the same in low.
const qualityFor = (slot) => process.env.DEMO_IMAGE_QUALITY || (slot === 'hero' ? 'medium' : 'low');

async function generate(prompt, quality = 'low') {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 52000, maxRetries: 0 });
    const models = workingModel ? [workingModel] : MODELS;
    let last;
    for (const model of models) {
        try {
            const r = await openai.images.generate({ model, prompt, size: '1536x1024', quality, output_format: 'webp', output_compression: 82, n: 1 });
            const b64 = r.data?.[0]?.b64_json;
            if (!b64) throw err('Image vide.', 502);
            workingModel = model;
            return Buffer.from(b64, 'base64');
        } catch (e) {
            last = e;
            // Unknown model or unsupported option: try the next model
            if (!/model|not found|does not exist|unsupported|invalid/i.test(e.message || '') || e.status === 429) break;
        }
    }
    throw last || err('Génération impossible.', 502);
}

const store = (demoId, slot, buf) => storeAt(`demos/ai/${demoId}/${String(slot).replace(/[^a-z0-9]+/gi, '-')}-${Date.now()}.webp`, buf);
async function storeAt(path, buf, contentType = 'image/webp') {
    const token = crypto.randomUUID();
    await admin.storage().bucket(BUCKET).file(path).save(buf, {
        contentType, resumable: false,
        metadata: { cacheControl: 'public, max-age=31536000, immutable', metadata: { firebaseStorageDownloadTokens: token } }
    });
    return `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

async function generateImage(demoId, { slot } = {}) {
    if (!process.env.OPENAI_API_KEY) throw err('OPENAI_API_KEY manquant sur le serveur.', 500);
    slot = String(slot || '');
    if (!/^(hero|about|gallery|service:\d{1,2})$/.test(slot)) throw err('Emplacement invalide.');
    const ref = db.collection('demos').doc(String(demoId));
    const snap = await ref.get();
    if (!snap.exists) throw err('Démo introuvable.', 404);
    const d = snap.data();
    const url = await store(ref.id, slot, await generate(promptFor(d, slot), qualityFor(slot)));

    // Write it on the demo (read again: other slots may have been written in parallel)
    await db.runTransaction(async (tx) => {
        const cur = (await tx.get(ref)).data() || {};
        const ai = { ...(cur.aiImages || {}), [slot]: url };
        if (slot === 'hero') tx.update(ref, { heroImage: url, aiImages: ai });
        else if (slot === 'about') tx.update(ref, { aboutImage: url, aiImages: ai });
        else if (slot === 'gallery') tx.update(ref, { gallery: [...(cur.gallery || []), url].slice(-12), aiImages: ai });
        else {
            const i = Number(slot.split(':')[1]);
            const services = [...(cur.services || [])];
            if (!services[i]) throw err('Service introuvable.', 404);
            services[i] = { ...services[i], image: url };
            tx.update(ref, { services, aiImages: ai });
        }
    });
    return { slot, url, model: workingModel };
}

/**
 * Draft image for the demo open in the editor (ERP › demo › Photos IA): made from the form's current values and
 * returned without being written on the demo (the editor puts it in the form, the team saves).
 */
async function draftImage(demo, { slot } = {}) {
    if (!process.env.OPENAI_API_KEY) throw err('OPENAI_API_KEY manquant sur le serveur.', 500);
    const d = demo && typeof demo === 'object' ? demo : {};
    slot = String(slot || '');
    if (!/^(hero|about|gallery|service:\d{1,2})$/.test(slot)) throw err('Emplacement invalide.');
    if (!t(d.clinicName) && !t(d.industry)) throw err('Indiquez d’abord le nom et l’industrie de la démo.');
    const key = /^[\w-]{6,40}$/.test(String(d.id || '')) ? d.id : 'drafts';
    const url = await store(key, slot, await generate(promptFor(d, slot), qualityFor(slot)));
    return { slot, url, model: workingModel };
}

module.exports = { generateImage, draftImage, generate, storeAt, _promptFor: promptFor };

/**
 * An image asked in the demo assistant's chat ("a hero showing fit, healthy people training"): the assistant writes
 * the visual brief; same photographic style as the "Images IA" button. People may appear when the team asks for
 * them: generic models, never presented as the business's staff or customers. Not written on the demo (the editor
 * gets the URL and the team saves).
 */
async function imageFromBrief(d, { slot, brief, people = false, key = 'drafts' } = {}) {
    if (!process.env.OPENAI_API_KEY) throw err('OPENAI_API_KEY manquant sur le serveur.', 500);
    slot = String(slot || '');
    if (!/^(hero|about|gallery|service:\d{1,2})$/.test(slot)) throw err('Emplacement invalide.');
    const palette = [d.primaryColor, d.secondaryColor].filter(c => /^#[0-9a-f]{6}$/i.test(c || '')).join(' and ');
    const prompt = `${t(brief, 1200)}
Business: ${t(d.clinicName, 120)} (${t(d.industry, 60)}).

Style: high-end editorial photography for a modern website in 2026, photorealistic, natural soft light, shallow depth of field, clean composition with negative space${slot === 'hero' ? ' (room on one side for a headline)' : ''}, subtle color grading${palette ? ` that harmonizes with the brand colors ${palette}` : ''}. Wide landscape framing.
Strict rules: no text, letters, signs, logos or watermarks; no brand names; no before/after or medical result; ${people ? 'people may appear: diverse, natural-looking models in an authentic, aspirational moment (not posed stock smiles), never shown as identifiable real staff or customers of this business' : 'no visible faces or identifiable people (if a person is needed, only hands or a figure from behind, out of focus)'}.`;
    const url = await store(String(key).replace(/[^\w-]/g, '') || 'drafts', slot, await generate(prompt, qualityFor(slot)));
    return { slot, url };
}

module.exports.imageFromBrief = imageFromBrief;
