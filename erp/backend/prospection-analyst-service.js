/**
 * Solutions Quasar Inc. — IA Analyste Prospection
 * Builds a verified factual snapshot (KPIs, sequences, real anonymized replies, pool caps),
 * runs strategic AI diagnostics with actionable 1-click recommendations, persists history,
 * applies confirmed changes safely, and supports contextual follow-up chat.
 */

const OpenAI = require('openai');
const { db } = require('./firebase-admin');
const prospectionStats = require('./prospection-stats-service');
const smsSequenceService = require('./sms-sequence-service');
const smsPool = require('./sms-pool-service');

const ALLOWED_MODELS = {
    'gpt-5.4': { label: 'Standard (gpt-5.4)', fallbacks: ['gpt-4.1', 'gpt-4o'] },
    'gpt-5.4-mini': { label: 'Rapide (gpt-5.4-mini)', fallbacks: ['gpt-4.1-mini', 'gpt-4o-mini'] },
    'o3': { label: 'Approfondi (o3)', fallbacks: ['gpt-5.4', 'gpt-4.1', 'gpt-4o'] }
};

function getOpenAI() {
    if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY manquante.');
    return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

async function callWithFallback(modelChoice, messages, { jsonMode = true } = {}) {
    const openai = getOpenAI();
    const spec = ALLOWED_MODELS[modelChoice] || ALLOWED_MODELS['gpt-5.4'];
    const primary = ALLOWED_MODELS[modelChoice] ? modelChoice : 'gpt-5.4';
    const chain = [primary, ...spec.fallbacks];
    let lastErr = null;

    for (const model of chain) {
        try {
            const req = {
                model,
                messages,
                ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
            };
            // Only pass temperature on non-reasoning 4.x models
            if (/^gpt-4/i.test(model)) {
                req.temperature = 0.4;
                req.max_tokens = 2600;
            } else {
                req.max_completion_tokens = /^o\d/i.test(model) ? 6000 : 3500;
            }
            const resp = await openai.chat.completions.create(req);
            const content = resp.choices?.[0]?.message?.content || '';
            if (content.trim()) return { model, content };
        } catch (err) {
            lastErr = err;
            console.warn(`[ProspectionAnalyst] Model ${model} failed (${err.message}), trying fallback...`);
        }
    }
    throw new Error(`Aucun modèle OpenAI n'a répondu : ${lastErr?.message || 'erreur inconnue'}`);
}

/**
 * Collects verified, anonymized real prospect replies (no internal/admin test phones).
 */
async function collectReplySample(limitCount = 25) {
    const snap = await db.collection('conversations').limit(350).get();
    const samples = [];
    for (const d of snap.docs) {
        if (!d.id.startsWith('sms_')) continue;
        if (d.id.includes('15062337006') || d.id.includes('18193002831')) continue; // exclude internal admin/sender phones
        const x = d.data();
        const msgs = Array.isArray(x.messages) ? x.messages : [];
        const inbound = msgs.filter(m => ['user', 'inbound', 'lead', 'client'].includes(String(m.role || m.sender || m.direction || '').toLowerCase()));
        if (!inbound.length) continue;
        const texts = inbound.map(m => String(m.text || m.body || m.content || '').trim()).filter(Boolean).slice(0, 3);
        if (!texts.length) continue;
        samples.push({
            status: x.leadStatus || (x.optedOut ? 'OPT_OUT' : 'REPLIED'),
            optedOut: !!x.optedOut,
            messages: texts.map(t => t.slice(0, 140))
        });
        if (samples.length >= limitCount) break;
    }
    return samples;
}

/**
 * Builds the complete verified context bundle for the AI Analyst.
 */
async function buildAnalystContext(filters = {}) {
    const [stats, sequences, settings, replySamples] = await Promise.all([
        prospectionStats.computeProspectionStats(filters),
        smsSequenceService.getSequences(),
        smsSequenceService.getSequenceSettings(),
        collectReplySample(25)
    ]);

    const compactSeqs = (sequences || []).map(s => ({
        id: s.id,
        name: s.name,
        targetCategory: s.targetCategory,
        targetCountry: s.targetCountry || 'ALL',
        active: s.active !== false,
        steps: (s.steps || []).slice(0, 5).map(st => ({
            stepNumber: st.stepNumber,
            channel: st.channel || 'sms',
            delayHours: st.delayHours,
            template_fr: String(st.template || '').slice(0, 220),
            template_en: String(st.template_en || '').slice(0, 220),
            variantsFrCount: Array.isArray(st.variants_fr) ? st.variants_fr.length : 0,
            variantsEnCount: Array.isArray(st.variants_en) ? st.variants_en.length : 0
        }))
    }));

    return {
        range: stats.range,
        totals: stats.totals,
        rates: stats.rates,
        forecastNext7d: (stats.forecast || []).slice(0, 7),
        bySequence: stats.bySequence,
        bySenderNumber: stats.bySenderNumber,
        poolSummary: {
            usGlobalDailyCap: stats.poolStats?.usGlobalDailyCap,
            usCapacityToday: stats.poolStats?.usCapacityToday,
            tmobileDailyCap: stats.poolStats?.tmobileDailyCap,
            byCarrierToday: stats.poolStats?.byCarrier,
            usPhonesCount: (stats.poolStats?.usPhones || []).filter(p => p.active !== false).length,
            caPhonesCount: (stats.poolStats?.caPhones || []).filter(p => p.active !== false).length
        },
        sequences: compactSeqs,
        replySamples,
        dryRun: settings.dryRun !== false
    };
}

/**
 * Runs a full AI strategic analysis and saves it to Firestore history.
 */
async function runAnalysis({ filters = {}, model = 'gpt-5.4', userEmail = null } = {}) {
    const ctx = await buildAnalystContext(filters);

    const systemPrompt = `Tu es un directeur senior en prospection B2B (SMS 10DLC USA/Canada, Cold Email, délivrabilité et conversion) pour Solutions Quasar (agence web, SEO et agents IA).
RÈGLES STRICTES :
1. Base-toi UNIQUEMENT sur les chiffres réels fournis dans le JSON. N'invente jamais un chiffre, un taux ou un nom de séquence.
2. Explique clairement, en français simple et orienté business (zéro jargon inutile).
3. Pour toute réécriture SMS ou variante proposée : STRICTEMENT <= 155 caractères, 100% GSM-7 (zéro emoji, zéro apostrophe courbe, zéro caractère Unicode hors GSM-7), conserve exactement les variables {{name}}, {{company}}, {{city}} si pertinentes.
4. Retourne UNIQUEMENT un objet JSON valide au format exact suivant :
{
  "healthScore": 0-100,
  "healthStatus": "Critique" | "À optimiser" | "Solide" | "Excellent",
  "summary": "Résumé exécutif clair en 3-4 phrases maximum.",
  "strengths": ["Point fort chiffré 1", "Point fort chiffré 2"],
  "recommendations": [
    {
      "id": "rec_1",
      "priority": "P0" | "P1" | "P2",
      "category": "Script SMS" | "Délivrabilité" | "Coût GSM-7" | "Ciblage" | "Pool & Quotas" | "Prévisions",
      "title": "Titre court et actionnable",
      "observation": "Fait chiffré observé dans les données",
      "simpleExplanation": "Explication en 1-2 phrases simples pour un dirigeant",
      "expectedImpact": "Impact concret attendu (ex. baisser le taux de STOP sous 2,5%)",
      "action": null | {
        "type": "update_step_template" | "add_step_variants" | "clean_gsm7_sequence" | "pause_sequence" | "update_caps",
        "label": "Texte court du bouton (ex. Appliquer le nouveau texte)",
        "sequenceId": "id exact de la séquence (si applicable)",
        "stepNumber": 1,
        "lang": "en" | "fr",
        "currentText": "Texte actuel de l'étape (si update_step_template)",
        "newTemplate": "Nouveau texte <= 155 car GSM-7 (si update_step_template)",
        "variants": ["var1", "var2", "var3"],
        "usGlobalDailyCap": 1000,
        "tmobileDailyCap": 1500
      }
    }
  ]
}
Propose entre 4 et 6 recommandations maximum, classées par priorité P0 → P1 → P2, avec au moins 2 actions applicables en 1 clic si des séquences ou réglages peuvent être améliorés.`;

    const { model: usedModel, content } = await callWithFallback(model, [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Voici les données réelles de prospection à analyser :\n${JSON.stringify(ctx)}` }
    ], { jsonMode: true });

    let parsed;
    try {
        parsed = JSON.parse(content);
    } catch (_) {
        throw new Error('Réponse IA invalide (JSON non lisible).');
    }

    const recommendations = (Array.isArray(parsed.recommendations) ? parsed.recommendations : []).slice(0, 8).map((r, i) => {
        const rec = {
            id: r.id || `rec_${i + 1}`,
            priority: ['P0', 'P1', 'P2'].includes(r.priority) ? r.priority : 'P1',
            category: String(r.category || 'Optimisation').slice(0, 40),
            title: String(r.title || '').slice(0, 140),
            observation: String(r.observation || '').slice(0, 500),
            simpleExplanation: String(r.simpleExplanation || '').slice(0, 500),
            expectedImpact: String(r.expectedImpact || '').slice(0, 300),
            action: r.action || null,
            applied: false
        };
        if (rec.action?.newTemplate) rec.action.newTemplate = smsPool.cleanForGsm7(rec.action.newTemplate);
        if (Array.isArray(rec.action?.variants)) rec.action.variants = rec.action.variants.map(v => smsPool.cleanForGsm7(v)).filter(Boolean);
        return rec;
    });

    const record = {
        createdAt: new Date().toISOString(),
        createdBy: userEmail || null,
        model: usedModel,
        range: ctx.range,
        snapshotTotals: ctx.totals,
        snapshotRates: ctx.rates,
        healthScore: Math.min(100, Math.max(0, parseInt(parsed.healthScore, 10) || 50)),
        healthStatus: String(parsed.healthStatus || 'À optimiser'),
        summary: String(parsed.summary || ''),
        strengths: (Array.isArray(parsed.strengths) ? parsed.strengths : []).slice(0, 5),
        recommendations
    };

    const ref = await db.collection('prospection_ai_analyses').add(record);
    return { id: ref.id, ...record };
}

async function listHistory(limitCount = 10) {
    const snap = await db.collection('prospection_ai_analyses').orderBy('createdAt', 'desc').limit(limitCount).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

/**
 * Safely executes ONE user-confirmed recommendation from an analysis.
 */
async function applyRecommendation({ analysisId, recId }) {
    if (!analysisId || !recId) throw new Error('analysisId et recId requis.');
    const docRef = db.collection('prospection_ai_analyses').doc(analysisId);
    const snap = await docRef.get();
    if (!snap.exists) throw new Error('Analyse introuvable.');
    const analysis = snap.data();
    const recs = Array.isArray(analysis.recommendations) ? [...analysis.recommendations] : [];
    const idx = recs.findIndex(r => r.id === recId);
    if (idx < 0) throw new Error('Recommandation introuvable.');
    const rec = recs[idx];
    const act = rec.action;
    if (!act || !act.type) throw new Error('Cette recommandation ne contient pas d\'action automatique.');

    let summaryMsg = '';

    if (['update_step_template', 'add_step_variants', 'clean_gsm7_sequence', 'pause_sequence'].includes(act.type)) {
        if (!act.sequenceId) throw new Error('sequenceId manquant dans la recommandation.');
        const seqRef = db.collection('sms_sequences').doc(act.sequenceId);
        const seqSnap = await seqRef.get();
        if (!seqSnap.exists) throw new Error(`Séquence "${act.sequenceId}" introuvable.`);
        const seq = seqSnap.data();
        const steps = Array.isArray(seq.steps) ? JSON.parse(JSON.stringify(seq.steps)) : [];

        if (act.type === 'pause_sequence') {
            await seqRef.set({ active: false, updatedAt: new Date().toISOString() }, { merge: true });
            summaryMsg = `Séquence "${seq.name || act.sequenceId}" mise en pause.`;
        } else if (act.type === 'clean_gsm7_sequence') {
            let cleaned = 0;
            steps.forEach(st => {
                if (st.channel === 'email') return;
                if (st.template) { const c = smsPool.cleanForGsm7(st.template); if (c !== st.template) { st.template = c; cleaned++; } }
                if (st.template_en) { const c = smsPool.cleanForGsm7(st.template_en); if (c !== st.template_en) { st.template_en = c; cleaned++; } }
                if (Array.isArray(st.variants_fr)) st.variants_fr = st.variants_fr.map(smsPool.cleanForGsm7);
                if (Array.isArray(st.variants_en)) st.variants_en = st.variants_en.map(smsPool.cleanForGsm7);
            });
            await seqRef.set({ steps, updatedAt: new Date().toISOString() }, { merge: true });
            summaryMsg = `Séquence "${seq.name || act.sequenceId}" nettoyée en GSM-7 (${cleaned} texte(s) optimisé(s)).`;
        } else if (act.type === 'update_step_template') {
            const sIdx = Math.max(0, (parseInt(act.stepNumber, 10) || 1) - 1);
            if (!steps[sIdx]) throw new Error(`Étape ${act.stepNumber} introuvable.`);
            const cleanTxt = smsPool.cleanForGsm7(act.newTemplate || '');
            if (!cleanTxt) throw new Error('Nouveau texte vide.');
            if (act.lang === 'fr') steps[sIdx].template = cleanTxt;
            else steps[sIdx].template_en = cleanTxt;
            await seqRef.set({ steps, updatedAt: new Date().toISOString() }, { merge: true });
            summaryMsg = `Étape ${sIdx + 1} (${(act.lang || 'en').toUpperCase()}) mise à jour dans "${seq.name || act.sequenceId}".`;
        } else if (act.type === 'add_step_variants') {
            const sIdx = Math.max(0, (parseInt(act.stepNumber, 10) || 1) - 1);
            if (!steps[sIdx]) throw new Error(`Étape ${act.stepNumber} introuvable.`);
            const newVars = (Array.isArray(act.variants) ? act.variants : []).map(smsPool.cleanForGsm7).filter(Boolean);
            if (!newVars.length) throw new Error('Aucune variante fournie.');
            const key = act.lang === 'fr' ? 'variants_fr' : 'variants_en';
            const existing = Array.isArray(steps[sIdx][key]) ? steps[sIdx][key] : [];
            steps[sIdx][key] = [...existing, ...newVars].slice(0, 8);
            await seqRef.set({ steps, updatedAt: new Date().toISOString() }, { merge: true });
            summaryMsg = `${newVars.length} variantes GSM-7 ajoutées à l'étape ${sIdx + 1} de "${seq.name || act.sequenceId}".`;
        }
    } else if (act.type === 'update_caps') {
        const patch = {};
        if (act.usGlobalDailyCap) patch.usGlobalDailyCap = parseInt(act.usGlobalDailyCap, 10);
        if (act.tmobileDailyCap) patch.tmobileDailyCap = parseInt(act.tmobileDailyCap, 10);
        await smsSequenceService.saveSequenceSettings(patch);
        summaryMsg = `Plafonds mis à jour (${JSON.stringify(patch)}).`;
    } else {
        throw new Error(`Type d'action non supporté : ${act.type}`);
    }

    recs[idx] = { ...rec, applied: true, appliedAt: new Date().toISOString() };
    await docRef.set({ recommendations: recs }, { merge: true });
    return { message: summaryMsg, recommendations: recs };
}

/**
 * Contextual follow-up chat with the AI Analyst.
 */
async function chatWithAnalyst({ question, history = [], filters = {}, model = 'gpt-5.4-mini' }) {
    if (!question || !String(question).trim()) throw new Error('Question requise.');
    const ctx = await buildAnalystContext(filters);
    const sys = `Tu es l'IA Analyste Prospection de Solutions Quasar. Réponds en français clair, concis et pragmatique, uniquement à partir des données réelles ci-dessous. Si tu proposes un SMS, garde-le <= 155 caractères en GSM-7 sans emoji.\n\nDONNÉES RÉELLES :\n${JSON.stringify({ range: ctx.range, totals: ctx.totals, rates: ctx.rates, forecastNext7d: ctx.forecastNext7d, bySequence: ctx.bySequence, poolSummary: ctx.poolSummary })}`;
    const msgs = [
        { role: 'system', content: sys },
        ...(Array.isArray(history) ? history.slice(-8).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 2000) })) : []),
        { role: 'user', content: String(question).trim().slice(0, 1500) }
    ];
    const { model: usedModel, content } = await callWithFallback(model, msgs, { jsonMode: false });
    return { model: usedModel, reply: content.trim() };
}

module.exports = {
    ALLOWED_MODELS,
    runAnalysis,
    listHistory,
    applyRecommendation,
    chatWithAnalyst
};
