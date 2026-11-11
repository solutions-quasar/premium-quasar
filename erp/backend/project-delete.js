/**
 * Deletes a client project and everything attached to it (ERP staff only).
 *
 * Refused while a Stripe subscription is still running (live or test): cancel it first,
 * so the client is never billed for a project that no longer exists.
 *
 * Removed / detached:
 *   - phone number: detached from Vapi (the number itself stays in your Vapi/Twilio account)
 *   - agents (ai_agents) and their Vapi assistants
 *   - messaging channels (mp_channels) and widget keys (mp_embed_keys)
 *   - portal access: client accounts of this project lose their access and are signed out
 *   - pending invitations (ai_invitations)
 *   - the project and its sub-collections (conversations, usage, calls, appointments…)
 */
const axios = require('axios');
const admin = require('firebase-admin');
const { db } = require('./firebase-admin');

const RUNNING = ['active', 'trialing', 'past_due', 'unpaid', 'incomplete'];

async function deleteWhere(collection, projectId) {
    const snap = await db.collection(collection).where('projectId', '==', projectId).get();
    await Promise.all(snap.docs.map(d => d.ref.delete()));
    return snap.docs;
}

async function deleteProject(projectId, { voiceModule }) {
    if (!projectId || voiceModule.isHouse(projectId)) throw Object.assign(new Error('Ce projet interne ne peut pas être supprimé.'), { status: 400 });
    const ref = db.collection('ai_projects').doc(projectId);
    const snap = await ref.get();
    if (!snap.exists) throw Object.assign(new Error('Projet introuvable.'), { status: 404 });
    const project = snap.data();

    for (const [field, mode] of [['billing', ''], ['billingTest', ' (mode test)']]) {
        if (RUNNING.includes(project[field]?.status)) {
            throw Object.assign(new Error(`Ce client a un abonnement en cours${mode}. Annulez-le d'abord dans l'onglet Forfait, puis supprimez le projet.`), { status: 409, code: 'subscription_active' });
        }
    }

    const done = [];
    if (project.voice?.vapiPhoneNumberId) {
        await voiceModule.unlinkNumber(projectId);
        done.push('numéro de téléphone détaché');
    }

    const agents = await deleteWhere('ai_agents', projectId);
    const vapiKey = process.env.VAPI_PRIVATE_KEY;
    for (const a of agents) {
        const id = a.data().vapiAssistantId;
        if (id && vapiKey) {
            await axios.delete(`https://api.vapi.ai/assistant/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${vapiKey}` } })
                .catch(e => console.warn(`[Project delete] Vapi assistant ${id}:`, e.response?.data?.message || e.message));
        }
    }
    done.push(`${agents.length} agent(s)`);
    done.push(`${(await deleteWhere('mp_channels', projectId)).length} canal(aux)`);
    await deleteWhere('mp_embed_keys', projectId);
    await deleteWhere('ai_invitations', projectId);

    // Portal accounts of this project keep their login but lose all access
    let page;
    let clients = 0;
    do {
        page = await admin.auth().listUsers(1000, page?.pageToken);
        for (const u of page.users) {
            if (u.customClaims?.role === 'client' && u.customClaims?.projectId === projectId) {
                await admin.auth().setCustomUserClaims(u.uid, null);
                await admin.auth().revokeRefreshTokens(u.uid);
                clients++;
            }
        }
    } while (page.pageToken);
    if (clients) done.push(`${clients} accès portail retiré(s)`);

    await db.recursiveDelete(ref);
    console.log(`[Project delete] ${projectId} (${project.name || ''}): ${done.join(', ')}`);
    return { deleted: projectId, done };
}

module.exports = { deleteProject };
