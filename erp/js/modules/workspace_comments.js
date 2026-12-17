// Premium Quasar ERP - Notion Workspace Comments & Threaded Discussions
import { db, auth } from '../firebase-config.js';
import { erpConfirm } from '../services/uiService.js';
import {
    collection, doc, setDoc, updateDoc, deleteDoc,
    query, orderBy, onSnapshot, runTransaction
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const MAX_COMMENT_LENGTH = 4000;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

let commentsUnsubscribe = null;
let activePageId = null;
let threads = [];
let isPanelOpen = false;
let filterMode = 'open';       // 'open' | 'resolved' | 'all'
let focusedBlockId = null;     // when set, filters panel to this block (with quick "Voir tout")
let composerTarget = null;     // null | { targetType: 'block' | 'page', blockId: string | null }
let editingMsgKey = null;      // `${threadId}:${messageId}` or null
let busyThreadIds = new Set();

// Host hooks provided by workspace.js
let host = {
    getCurrentUserInfo: () => ({ uid: '', name: 'Admin', email: '', color: '#DFA53A', initials: 'AD' }),
    getBlockById: () => null,
    getPageTitle: () => 'Page sans titre',
    clearSelectedBlocks: () => {}
};

// Local draft storage (in-memory across real-time snapshot re-renders)
const draftMap = new Map();

function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeColor(color) {
    return typeof color === 'string' && HEX_COLOR_RE.test(color.trim()) ? color.trim() : '#DFA53A';
}

function formatCommentBody(rawText) {
    const escaped = escapeHtml(rawText || '');
    // Preserve line breaks cleanly
    return escaped.replace(/\n/g, '<br>');
}

function formatRelativeTime(ts) {
    const num = Number(ts);
    if (!num || !isFinite(num)) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - num) / 1000));
    if (diffSec < 45) return "À l'instant";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Il y a ${diffMin} min`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `Il y a ${diffHr} h`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay === 1) {
        const d = new Date(num);
        return `Hier à ${d.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' })}`;
    }
    const d = new Date(num);
    return d.toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' }) +
        ' · ' + d.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
}

function getBlockSnippet(block) {
    if (!block) return '';
    const text = (block.content || '').trim();
    if (text) return text.length > 110 ? text.slice(0, 110) + '…' : text;
    const typeLabels = {
        h1: 'Titre 1',
        h2: 'Titre 2',
        h3: 'Titre 3',
        to_do: 'Tâche à faire',
        bullet: 'Élément de liste',
        number: 'Élément numéroté',
        callout: 'Encadré',
        image: block.properties?.caption ? `Image : ${block.properties.caption}` : 'Bloc image',
        file: block.properties?.fileName ? `Fichier : ${block.properties.fileName}` : 'Document joint',
        bookmark: block.properties?.title || block.properties?.url || 'Signet Web',
        code: 'Bloc de code',
        quote: 'Citation',
        subpage: 'Sous-page',
        divider: 'Séparateur',
        text: 'Bloc vide'
    };
    return typeLabels[block.type || 'text'] || 'Élément de la page';
}

function makeMessageId() {
    return `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function autoResizeTextarea(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(200, Math.max(38, ta.scrollHeight)) + 'px';
}

/**
 * Configure host callbacks from workspace.js
 */
export function initWorkspaceComments(callbacks = {}) {
    host = { ...host, ...callbacks };
    renderCommentsPanel();
}

/**
 * Subscribe in real time to comment threads for a specific page
 */
export function loadCommentsForPage(pageId) {
    if (commentsUnsubscribe) {
        commentsUnsubscribe();
        commentsUnsubscribe = null;
    }

    activePageId = pageId || null;
    threads = [];
    focusedBlockId = null;
    composerTarget = null;
    editingMsgKey = null;
    draftMap.clear();

    updateTopCommentsBadge();
    decorateBlocksWithComments();
    renderPageCommentsBar();
    renderCommentsPanel();

    if (!activePageId || activePageId.startsWith('local_')) return;

    try {
        const colRef = collection(db, 'workspace_pages', activePageId, 'comment_threads');
        const q = query(colRef, orderBy('createdAt', 'asc'));

        commentsUnsubscribe = onSnapshot(q, (snapshot) => {
            const loaded = [];
            snapshot.forEach(docSnap => {
                loaded.push({ id: docSnap.id, ...docSnap.data() });
            });
            threads = loaded;

            updateTopCommentsBadge();
            decorateBlocksWithComments();
            renderPageCommentsBar();
            if (isPanelOpen) {
                renderCommentsPanel();
            }
        }, (err) => {
            console.warn('[Workspace Comments] Realtime listener error:', err.message);
        });
    } catch (err) {
        console.warn('[Workspace Comments] Failed to subscribe:', err.message);
    }
}

/**
 * Unsubscribe & reset on module teardown
 */
export function cleanupWorkspaceComments() {
    if (commentsUnsubscribe) {
        commentsUnsubscribe();
        commentsUnsubscribe = null;
    }
    activePageId = null;
    threads = [];
    isPanelOpen = false;
    focusedBlockId = null;
    composerTarget = null;
    editingMsgKey = null;
    draftMap.clear();
}

/**
 * Open or close the right-hand Comments panel
 */
export function toggleCommentsPanel(forceState) {
    isPanelOpen = typeof forceState === 'boolean' ? forceState : !isPanelOpen;
    if (!isPanelOpen) {
        focusedBlockId = null;
        composerTarget = null;
        editingMsgKey = null;
    }
    syncPanelVisibility();
    decorateBlocksWithComments();
    if (isPanelOpen) {
        renderCommentsPanel();
    }
}

/**
 * Open comments for a specific block (shows existing threads + ready composer)
 */
export function openCommentComposerForBlock(blockId, { forceNewThread = false } = {}) {
    if (!blockId) return;
    host.clearSelectedBlocks?.();

    focusedBlockId = blockId;
    const openForBlock = threads.filter(t => t.targetType === 'block' && t.blockId === blockId && !t.resolved);

    // If no open thread exists on this block (or user clicked "+ Nouveau fil"), open the composer directly
    if (forceNewThread || openForBlock.length === 0) {
        composerTarget = { targetType: 'block', blockId };
    } else {
        composerTarget = null;
    }

    if (filterMode === 'resolved' && openForBlock.length > 0) {
        filterMode = 'open';
    }

    isPanelOpen = true;
    syncPanelVisibility();
    decorateBlocksWithComments();
    renderCommentsPanel();

    // Focus the appropriate textarea (new thread composer or first thread reply box)
    setTimeout(() => {
        if (composerTarget) {
            const ta = document.getElementById('notion-new-comment-input');
            ta?.focus();
        } else if (openForBlock.length > 0) {
            const firstReply = document.querySelector(`.notion-reply-input[data-thread-id="${openForBlock[0].id}"]`);
            firstReply?.focus();
        }
    }, 60);
}

/**
 * Open page-level comment composer
 */
export function openPageCommentComposer() {
    host.clearSelectedBlocks?.();
    focusedBlockId = null;
    composerTarget = { targetType: 'page', blockId: null };
    if (filterMode === 'resolved') filterMode = 'open';
    isPanelOpen = true;
    syncPanelVisibility();
    decorateBlocksWithComments();
    renderCommentsPanel();

    setTimeout(() => {
        document.getElementById('notion-new-comment-input')?.focus();
    }, 60);
}

function syncPanelVisibility() {
    const panel = document.getElementById('notion-comments-panel');
    const toggleBtn = document.getElementById('notion-btn-toggle-comments');
    if (panel) {
        panel.classList.toggle('open', isPanelOpen);
    }
    if (toggleBtn) {
        toggleBtn.classList.toggle('active', isPanelOpen);
    }
}

/**
 * Updates the top-bar comments button count badge
 */
function updateTopCommentsBadge() {
    const badge = document.getElementById('notion-comments-top-badge');
    const btn = document.getElementById('notion-btn-toggle-comments');
    const openCount = threads.filter(t => !t.resolved).length;

    if (badge) {
        if (openCount > 0) {
            badge.textContent = String(openCount);
            badge.style.display = 'inline-flex';
        } else {
            badge.style.display = 'none';
        }
    }
    if (btn) {
        btn.title = openCount > 0
            ? `Commentaires (${openCount} fil${openCount > 1 ? 's' : ''} ouvert${openCount > 1 ? 's' : ''})`
            : 'Commentaires de la page';
    }
}

/**
 * Renders the Notion-style compact page-level comment bar right under the page header
 */
function renderPageCommentsBar() {
    const bar = document.getElementById('notion-page-comments-bar');
    if (!bar) return;

    const openPageThreads = threads.filter(t => t.targetType === 'page' && !t.resolved);
    const totalOpen = threads.filter(t => !t.resolved).length;
    const totalPageMessages = openPageThreads.reduce((acc, t) => acc + (Array.isArray(t.messages) ? t.messages.length : 0), 0);

    // Collect distinct authors on open page threads for stacked mini-avatars
    const seenUids = new Set();
    const authors = [];
    openPageThreads.forEach(t => {
        (t.messages || []).forEach(m => {
            if (m.authorUid && !seenUids.has(m.authorUid)) {
                seenUids.add(m.authorUid);
                authors.push({
                    name: m.authorName || 'Admin',
                    initials: m.authorInitials || 'AD',
                    color: safeColor(m.authorColor)
                });
            }
        });
    });

    bar.innerHTML = `
        <div class="notion-page-comments-strip">
            <button type="button" class="notion-page-comment-action" id="notion-btn-add-page-comment">
                <span class="material-icons" style="font-size:15px;">add_comment</span>
                <span>Ajouter un commentaire</span>
            </button>
            ${openPageThreads.length > 0 ? `
                <button type="button" class="notion-page-comment-summary" id="notion-btn-open-page-comments">
                    <span class="notion-comment-mini-stack">
                        ${authors.slice(0, 3).map(a => `<span class="notion-comment-mini-avatar" style="background:${a.color};" title="${escapeHtml(a.name)}">${escapeHtml(a.initials)}</span>`).join('')}
                    </span>
                    <span>${totalPageMessages} commentaire${totalPageMessages > 1 ? 's' : ''} sur la page</span>
                </button>
            ` : (totalOpen > 0 ? `
                <button type="button" class="notion-page-comment-summary" id="notion-btn-open-all-comments">
                    <span class="material-icons" style="font-size:14px; color:var(--gold);">forum</span>
                    <span>${totalOpen} fil${totalOpen > 1 ? 's' : ''} actif${totalOpen > 1 ? 's' : ''} sur les éléments</span>
                </button>
            ` : '')}
        </div>
    `;

    bar.querySelector('#notion-btn-add-page-comment')?.addEventListener('click', (e) => {
        e.stopPropagation();
        openPageCommentComposer();
    });
    bar.querySelector('#notion-btn-open-page-comments')?.addEventListener('click', (e) => {
        e.stopPropagation();
        focusedBlockId = null;
        composerTarget = null;
        filterMode = 'open';
        toggleCommentsPanel(true);
    });
    bar.querySelector('#notion-btn-open-all-comments')?.addEventListener('click', (e) => {
        e.stopPropagation();
        focusedBlockId = null;
        composerTarget = null;
        filterMode = 'open';
        toggleCommentsPanel(true);
    });
}

/**
 * Decorates all rendered .notion-block-row elements with their comment trigger / live count badge
 * Safe to call on every renderBlocks() or comments snapshot update without touching contenteditable DOM!
 */
export function decorateBlocksWithComments() {
    // Group open threads by blockId
    const byBlock = new Map();
    threads.forEach(t => {
        if (t.targetType !== 'block' || !t.blockId || t.resolved) return;
        if (!byBlock.has(t.blockId)) byBlock.set(t.blockId, []);
        byBlock.get(t.blockId).push(t);
    });

    document.querySelectorAll('.notion-block-row').forEach(row => {
        const blockId = row.dataset.id;
        if (!blockId) return;

        let rail = row.querySelector('.notion-block-comment-rail');
        if (!rail) {
            rail = document.createElement('div');
            rail.className = 'notion-block-comment-rail';
            rail.dataset.blockId = blockId;
            row.appendChild(rail);
        }

        const blockThreads = byBlock.get(blockId) || [];
        const hasOpen = blockThreads.length > 0;
        const msgCount = blockThreads.reduce((sum, t) => sum + (Array.isArray(t.messages) ? t.messages.length : 0), 0);

        row.classList.toggle('has-comments', hasOpen);
        row.classList.toggle('comment-focused', isPanelOpen && focusedBlockId === blockId);

        if (hasOpen) {
            rail.innerHTML = `
                <button type="button" class="notion-block-comment-badge" data-block-id="${escapeHtml(blockId)}" title="${msgCount} commentaire${msgCount > 1 ? 's' : ''} (${blockThreads.length} fil${blockThreads.length > 1 ? 's' : ''}) — Cliquer pour ouvrir">
                    <span class="material-icons" style="font-size:13px;">chat_bubble</span>
                    <span>${msgCount}</span>
                </button>
            `;
        } else {
            rail.innerHTML = `
                <button type="button" class="notion-block-comment-trigger" data-block-id="${escapeHtml(blockId)}" title="Commenter cet élément">
                    <span class="material-icons" style="font-size:15px;">add_comment</span>
                </button>
            `;
        }

        const btn = rail.querySelector('button');
        if (btn) {
            btn.onmousedown = (e) => e.stopPropagation();
            btn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                openCommentComposerForBlock(blockId);
            };
        }
    });
}

/**
 * Smoothly scrolls the page canvas to a block and flashes a Notion-style gold highlight
 */
function scrollToBlockAndPulse(blockId) {
    if (!blockId) return;
    const row = document.getElementById(blockId);
    if (!row) {
        window.showToast?.("Cet élément a été déplacé ou supprimé de la page.", "info");
        return;
    }
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.remove('notion-comment-pulse');
    void row.offsetWidth; // trigger reflow to restart animation
    row.classList.add('notion-comment-pulse');
    setTimeout(() => row.classList.remove('notion-comment-pulse'), 1800);
}

/**
 * Capture active textarea drafts & focus before re-rendering panel on real-time updates
 */
function capturePanelFocusState() {
    const panel = document.getElementById('notion-comments-panel');
    if (!panel) return null;

    panel.querySelectorAll('textarea[data-draft-key]').forEach(ta => {
        draftMap.set(ta.dataset.draftKey, ta.value);
    });

    const active = document.activeElement;
    if (active && panel.contains(active) && active.dataset?.draftKey) {
        return {
            draftKey: active.dataset.draftKey,
            selStart: active.selectionStart,
            selEnd: active.selectionEnd
        };
    }
    return null;
}

function restorePanelFocusState(focusState) {
    if (!focusState?.draftKey) return;
    const panel = document.getElementById('notion-comments-panel');
    if (!panel) return;
    const ta = panel.querySelector(`textarea[data-draft-key="${CSS.escape(focusState.draftKey)}"]`);
    if (ta) {
        ta.focus();
        try {
            ta.setSelectionRange(focusState.selStart ?? ta.value.length, focusState.selEnd ?? ta.value.length);
        } catch (_) { }
        autoResizeTextarea(ta);
    }
}

/**
 * Renders the full Notion-style right Comments Sidebar Panel
 */
function renderCommentsPanel() {
    const panel = document.getElementById('notion-comments-panel');
    if (!panel) return;

    syncPanelVisibility();
    if (!isPanelOpen) return;

    const focusState = capturePanelFocusState();
    const me = host.getCurrentUserInfo();

    const openAllCount = threads.filter(t => !t.resolved).length;
    const resolvedAllCount = threads.filter(t => t.resolved).length;

    // Filter threads according to tab & optional focused block
    let visibleThreads = threads.filter(t => {
        if (filterMode === 'open' && t.resolved) return false;
        if (filterMode === 'resolved' && !t.resolved) return false;
        if (focusedBlockId && (t.targetType !== 'block' || t.blockId !== focusedBlockId)) return false;
        return true;
    });

    // Sort open threads by latest activity desc, resolved by resolvedAt desc
    visibleThreads = [...visibleThreads].sort((a, b) => {
        const aTime = a.updatedAt || a.createdAt || 0;
        const bTime = b.updatedAt || b.createdAt || 0;
        return bTime - aTime;
    });

    const focusedBlock = focusedBlockId ? host.getBlockById(focusedBlockId) : null;
    const focusedSnippet = focusedBlockId
        ? (focusedBlock ? getBlockSnippet(focusedBlock) : 'Élément ciblé')
        : '';

    panel.innerHTML = `
        <div class="notion-comments-header">
            <div class="notion-comments-title-row">
                <div class="notion-comments-title">
                    <span class="material-icons" style="font-size:18px; color:var(--gold);">forum</span>
                    <span>Commentaires</span>
                    ${openAllCount > 0 ? `<span class="notion-comments-count-pill">${openAllCount}</span>` : ''}
                </div>
                <div style="display:flex; align-items:center; gap:4px;">
                    <button type="button" class="notion-action-mini-btn" id="notion-comments-new-page-btn" title="Nouveau commentaire sur la page">
                        <span class="material-icons" style="font-size:17px; color:var(--gold);">add_comment</span>
                    </button>
                    <button type="button" class="notion-action-mini-btn" id="notion-comments-close-btn" title="Fermer le panneau">
                        <span class="material-icons" style="font-size:18px;">close</span>
                    </button>
                </div>
            </div>

            <div class="notion-comments-tabs">
                <button type="button" class="notion-comments-tab ${filterMode === 'open' ? 'active' : ''}" data-filter="open">
                    Ouverts <span>${openAllCount}</span>
                </button>
                <button type="button" class="notion-comments-tab ${filterMode === 'resolved' ? 'active' : ''}" data-filter="resolved">
                    Résolus <span>${resolvedAllCount}</span>
                </button>
                <button type="button" class="notion-comments-tab ${filterMode === 'all' ? 'active' : ''}" data-filter="all">
                    Tous <span>${threads.length}</span>
                </button>
            </div>

            ${focusedBlockId ? `
                <div class="notion-comments-focus-banner">
                    <div class="notion-comments-focus-info" id="notion-focus-jump-btn" title="Aller à cet élément">
                        <span class="material-icons" style="font-size:14px; color:var(--gold); flex-shrink:0;">my_location</span>
                        <span class="notion-comments-focus-text">${escapeHtml(focusedSnippet)}</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
                        ${!composerTarget ? `
                            <button type="button" class="notion-comments-focus-btn primary" id="notion-btn-new-block-thread" title="Démarrer un nouveau fil sur cet élément">
                                <span class="material-icons" style="font-size:13px;">add</span> Fil
                            </button>
                        ` : ''}
                        <button type="button" class="notion-comments-focus-btn" id="notion-btn-clear-block-focus" title="Voir tous les commentaires de la page">
                            Tout voir
                        </button>
                    </div>
                </div>
            ` : ''}
        </div>

        <div class="notion-comments-body" id="notion-comments-body">
            ${composerTarget ? renderNewThreadComposerHtml(composerTarget, me) : ''}
            ${visibleThreads.length > 0
                ? visibleThreads.map(t => renderThreadCardHtml(t, me)).join('')
                : (!composerTarget ? renderEmptyCommentsHtml() : '')
            }
        </div>
    `;

    bindCommentsPanelEvents(panel);
    restorePanelFocusState(focusState);
}

function renderNewThreadComposerHtml(target, me) {
    const isBlock = target.targetType === 'block' && target.blockId;
    const block = isBlock ? host.getBlockById(target.blockId) : null;
    const label = isBlock ? getBlockSnippet(block) : `Page : ${host.getPageTitle() || 'Page sans titre'}`;
    const draftKey = isBlock ? `new:block:${target.blockId}` : 'new:page';
    const draftVal = draftMap.get(draftKey) || '';

    return `
        <div class="notion-comment-composer-card">
            <div class="notion-comment-anchor-quote ${isBlock ? 'clickable' : ''}" ${isBlock ? `data-jump-block="${escapeHtml(target.blockId)}"` : ''}>
                <span class="notion-anchor-bar"></span>
                <span class="notion-anchor-text">${escapeHtml(label)}</span>
            </div>
            <div class="notion-comment-input-row">
                <div class="notion-comment-avatar" style="background:${safeColor(me.color)};">${escapeHtml(me.initials)}</div>
                <div class="notion-comment-input-col">
                    <textarea
                        id="notion-new-comment-input"
                        class="notion-comment-textarea"
                        data-draft-key="${escapeHtml(draftKey)}"
                        rows="2"
                        maxlength="${MAX_COMMENT_LENGTH}"
                        placeholder="${isBlock ? 'Ajouter un commentaire sur cet élément...' : 'Ajouter un commentaire sur cette page...'}"
                    >${escapeHtml(draftVal)}</textarea>
                    <div class="notion-comment-composer-actions">
                        <span class="notion-comment-hint">Entrée pour publier · Maj+Entrée pour ligne</span>
                        <div style="display:flex; gap:6px;">
                            <button type="button" class="notion-cbtn ghost" id="notion-cancel-new-comment">Annuler</button>
                            <button type="button" class="notion-cbtn primary" id="notion-submit-new-comment">
                                <span class="material-icons" style="font-size:14px;">send</span> Publier
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function renderThreadCardHtml(thread, me) {
    const messages = Array.isArray(thread.messages) ? thread.messages : [];
    const isBlock = thread.targetType === 'block' && thread.blockId;
    const liveBlock = isBlock ? host.getBlockById(thread.blockId) : null;
    const anchorText = isBlock
        ? (liveBlock ? getBlockSnippet(liveBlock) : (thread.targetSnippet || 'Élément supprimé'))
        : 'Commentaire sur la page';
    const isOrphanedBlock = isBlock && !liveBlock;
    const isBusy = busyThreadIds.has(thread.id);
    const replyDraftKey = `reply:${thread.id}`;
    const replyDraft = draftMap.get(replyDraftKey) || '';
    const replyCount = Math.max(0, messages.length - 1);

    return `
        <article class="notion-comment-thread ${thread.resolved ? 'is-resolved' : ''} ${focusedBlockId && thread.blockId === focusedBlockId ? 'is-focused' : ''}" data-thread-id="${escapeHtml(thread.id)}">
            <div class="notion-thread-head">
                <button type="button" class="notion-thread-anchor ${isBlock ? 'is-block' : 'is-page'}" ${isBlock ? `data-jump-block="${escapeHtml(thread.blockId)}"` : ''} title="${isBlock ? 'Cliquer pour localiser cet élément sur la page' : 'Commentaire général de la page'}">
                    <span class="notion-anchor-bar"></span>
                    <span class="notion-anchor-text">
                        ${escapeHtml(anchorText)}
                        ${isOrphanedBlock ? '<em class="notion-orphan-tag">(supprimé)</em>' : ''}
                    </span>
                </button>
                <div class="notion-thread-controls">
                    <button type="button" class="notion-thread-icon-btn btn-toggle-resolve" data-thread-id="${escapeHtml(thread.id)}" title="${thread.resolved ? 'Rouvrir le fil de discussion' : 'Résoudre le fil de discussion'}" ${isBusy ? 'disabled' : ''}>
                        <span class="material-icons" style="font-size:16px;">${thread.resolved ? 'replay' : 'check_circle_outline'}</span>
                    </button>
                    <button type="button" class="notion-thread-icon-btn danger btn-delete-thread" data-thread-id="${escapeHtml(thread.id)}" title="Supprimer ce fil de discussion" ${isBusy ? 'disabled' : ''}>
                        <span class="material-icons" style="font-size:16px;">delete_outline</span>
                    </button>
                </div>
            </div>

            ${thread.resolved ? `
                <div class="notion-thread-resolved-banner">
                    <span class="material-icons" style="font-size:13px;">check_circle</span>
                    <span>Résolu par ${escapeHtml(thread.resolvedBy?.name || 'un membre')} ${thread.resolvedAt ? `· ${formatRelativeTime(thread.resolvedAt)}` : ''}</span>
                </div>
            ` : ''}

            <div class="notion-thread-messages">
                ${messages.map((msg, idx) => renderMessageHtml(thread, msg, idx, me)).join('')}
            </div>

            ${replyCount > 0 ? `<div class="notion-thread-meta-count">${replyCount} réponse${replyCount > 1 ? 's' : ''}</div>` : ''}

            ${!thread.resolved ? `
                <div class="notion-reply-box">
                    <div class="notion-comment-avatar sm" style="background:${safeColor(me.color)};">${escapeHtml(me.initials)}</div>
                    <div class="notion-reply-input-wrap">
                        <textarea
                            class="notion-comment-textarea notion-reply-input"
                            data-thread-id="${escapeHtml(thread.id)}"
                            data-draft-key="${escapeHtml(replyDraftKey)}"
                            rows="1"
                            maxlength="${MAX_COMMENT_LENGTH}"
                            placeholder="Répondre..."
                            ${isBusy ? 'disabled' : ''}
                        >${escapeHtml(replyDraft)}</textarea>
                        <button type="button" class="notion-reply-send-btn" data-thread-id="${escapeHtml(thread.id)}" title="Envoyer la réponse (Entrée)" ${isBusy ? 'disabled' : ''}>
                            <span class="material-icons" style="font-size:15px;">arrow_upward</span>
                        </button>
                    </div>
                </div>
            ` : ''}
        </article>
    `;
}

function renderMessageHtml(thread, msg, idx, me) {
    const isRoot = idx === 0;
    const isMine = Boolean(me.uid && msg.authorUid === me.uid);
    const msgKey = `${thread.id}:${msg.id}`;
    const isEditing = editingMsgKey === msgKey;
    const editDraftKey = `edit:${msgKey}`;
    const editVal = draftMap.has(editDraftKey) ? draftMap.get(editDraftKey) : (msg.text || '');

    return `
        <div class="notion-comment-msg ${isRoot ? 'is-root' : 'is-reply'}" data-thread-id="${escapeHtml(thread.id)}" data-msg-id="${escapeHtml(msg.id)}">
            <div class="notion-comment-msg-gutter">
                <div class="notion-comment-avatar ${isRoot ? '' : 'sm'}" style="background:${safeColor(msg.authorColor)};" title="${escapeHtml(msg.authorEmail || msg.authorName)}">
                    ${escapeHtml(msg.authorInitials || 'AD')}
                </div>
                <div class="notion-thread-line"></div>
            </div>
            <div class="notion-comment-msg-main">
                <div class="notion-comment-msg-meta">
                    <span class="notion-comment-author">${escapeHtml(msg.authorName || 'Membre')}</span>
                    <span class="notion-comment-time" title="${msg.createdAt ? new Date(msg.createdAt).toLocaleString('fr-CA') : ''}">${formatRelativeTime(msg.createdAt)}</span>
                    ${msg.editedAt ? '<span class="notion-comment-edited">(modifié)</span>' : ''}
                    ${isMine && !isEditing ? `
                        <div class="notion-msg-actions">
                            <button type="button" class="notion-msg-action-btn btn-edit-msg" data-thread-id="${escapeHtml(thread.id)}" data-msg-id="${escapeHtml(msg.id)}" title="Modifier">
                                <span class="material-icons" style="font-size:13px;">edit</span>
                            </button>
                            <button type="button" class="notion-msg-action-btn danger btn-delete-msg" data-thread-id="${escapeHtml(thread.id)}" data-msg-id="${escapeHtml(msg.id)}" title="Supprimer">
                                <span class="material-icons" style="font-size:13px;">delete</span>
                            </button>
                        </div>
                    ` : ''}
                </div>
                ${isEditing ? `
                    <div class="notion-msg-edit-wrap">
                        <textarea
                            class="notion-comment-textarea notion-edit-msg-input"
                            data-thread-id="${escapeHtml(thread.id)}"
                            data-msg-id="${escapeHtml(msg.id)}"
                            data-draft-key="${escapeHtml(editDraftKey)}"
                            rows="2"
                            maxlength="${MAX_COMMENT_LENGTH}"
                        >${escapeHtml(editVal)}</textarea>
                        <div style="display:flex; justify-content:flex-end; gap:6px; margin-top:6px;">
                            <button type="button" class="notion-cbtn ghost btn-cancel-edit">Annuler</button>
                            <button type="button" class="notion-cbtn primary btn-save-edit" data-thread-id="${escapeHtml(thread.id)}" data-msg-id="${escapeHtml(msg.id)}">Enregistrer</button>
                        </div>
                    </div>
                ` : `
                    <div class="notion-comment-msg-body">${formatCommentBody(msg.text)}</div>
                `}
            </div>
        </div>
    `;
}

function renderEmptyCommentsHtml() {
    if (filterMode === 'resolved') {
        return `
            <div class="notion-comments-empty">
                <span class="material-icons" style="font-size:32px; color:#475569;">task_alt</span>
                <p>Aucun fil de discussion résolu sur cette page.</p>
            </div>
        `;
    }
    return `
        <div class="notion-comments-empty">
            <span class="material-icons" style="font-size:34px; color:rgba(223,165,58,0.65);">chat_bubble_outline</span>
            <p style="color:#CBD5E1; font-weight:600; margin:6px 0 4px;">Aucun commentaire ouvert</p>
            <p>Survolez n'importe quel élément de la page et cliquez sur <strong>💬</strong> pour lancer une discussion, ou commentez toute la page.</p>
            <button type="button" class="notion-cbtn primary" id="notion-empty-add-comment" style="margin-top:10px;">
                <span class="material-icons" style="font-size:15px;">add_comment</span>
                Commenter cette page
            </button>
        </div>
    `;
}

function bindCommentsPanelEvents(panel) {
    // Close & top actions
    panel.querySelector('#notion-comments-close-btn')?.addEventListener('click', () => toggleCommentsPanel(false));
    panel.querySelector('#notion-comments-new-page-btn')?.addEventListener('click', () => openPageCommentComposer());
    panel.querySelector('#notion-empty-add-comment')?.addEventListener('click', () => openPageCommentComposer());

    // Filter tabs
    panel.querySelectorAll('.notion-comments-tab').forEach(tab => {
        tab.onclick = () => {
            filterMode = tab.dataset.filter || 'open';
            renderCommentsPanel();
        };
    });

    // Block focus banner actions
    panel.querySelector('#notion-focus-jump-btn')?.addEventListener('click', () => {
        if (focusedBlockId) scrollToBlockAndPulse(focusedBlockId);
    });
    panel.querySelector('#notion-btn-clear-block-focus')?.addEventListener('click', () => {
        focusedBlockId = null;
        composerTarget = null;
        decorateBlocksWithComments();
        renderCommentsPanel();
    });
    panel.querySelector('#notion-btn-new-block-thread')?.addEventListener('click', () => {
        if (focusedBlockId) openCommentComposerForBlock(focusedBlockId, { forceNewThread: true });
    });

    // Jump-to-block quotes
    panel.querySelectorAll('[data-jump-block]').forEach(el => {
        el.onclick = () => scrollToBlockAndPulse(el.dataset.jumpBlock);
    });

    // New thread composer
    const newTa = panel.querySelector('#notion-new-comment-input');
    if (newTa) {
        autoResizeTextarea(newTa);
        newTa.oninput = () => {
            draftMap.set(newTa.dataset.draftKey, newTa.value);
            autoResizeTextarea(newTa);
        };
        newTa.onkeydown = (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submitNewThread(newTa);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                composerTarget = null;
                renderCommentsPanel();
            }
        };
    }
    panel.querySelector('#notion-cancel-new-comment')?.addEventListener('click', () => {
        if (newTa) draftMap.delete(newTa.dataset.draftKey);
        composerTarget = null;
        renderCommentsPanel();
    });
    panel.querySelector('#notion-submit-new-comment')?.addEventListener('click', () => {
        if (newTa) submitNewThread(newTa);
    });

    // Reply inputs & buttons
    panel.querySelectorAll('.notion-reply-input').forEach(ta => {
        autoResizeTextarea(ta);
        ta.oninput = () => {
            draftMap.set(ta.dataset.draftKey, ta.value);
            autoResizeTextarea(ta);
        };
        ta.onkeydown = (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submitReply(ta.dataset.threadId, ta);
            }
        };
    });
    panel.querySelectorAll('.notion-reply-send-btn').forEach(btn => {
        btn.onclick = () => {
            const tid = btn.dataset.threadId;
            const ta = panel.querySelector(`.notion-reply-input[data-thread-id="${CSS.escape(tid)}"]`);
            if (ta) submitReply(tid, ta);
        };
    });

    // Resolve / Reopen thread
    panel.querySelectorAll('.btn-toggle-resolve').forEach(btn => {
        btn.onclick = () => toggleResolveThread(btn.dataset.threadId);
    });

    // Delete entire thread
    panel.querySelectorAll('.btn-delete-thread').forEach(btn => {
        btn.onclick = () => deleteThread(btn.dataset.threadId);
    });

    // Edit message
    panel.querySelectorAll('.btn-edit-msg').forEach(btn => {
        btn.onclick = () => {
            const tid = btn.dataset.threadId;
            const mid = btn.dataset.msgId;
            editingMsgKey = `${tid}:${mid}`;
            renderCommentsPanel();
            setTimeout(() => {
                const editTa = panel.querySelector(`.notion-edit-msg-input[data-msg-id="${CSS.escape(mid)}"]`);
                if (editTa) {
                    editTa.focus();
                    editTa.setSelectionRange(editTa.value.length, editTa.value.length);
                    autoResizeTextarea(editTa);
                }
            }, 30);
        };
    });

    panel.querySelectorAll('.notion-edit-msg-input').forEach(ta => {
        autoResizeTextarea(ta);
        ta.oninput = () => {
            draftMap.set(ta.dataset.draftKey, ta.value);
            autoResizeTextarea(ta);
        };
        ta.onkeydown = (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                saveEditedMessage(ta.dataset.threadId, ta.dataset.msgId, ta);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                draftMap.delete(ta.dataset.draftKey);
                editingMsgKey = null;
                renderCommentsPanel();
            }
        };
    });

    panel.querySelectorAll('.btn-cancel-edit').forEach(btn => {
        btn.onclick = () => {
            if (editingMsgKey) draftMap.delete(`edit:${editingMsgKey}`);
            editingMsgKey = null;
            renderCommentsPanel();
        };
    });

    panel.querySelectorAll('.btn-save-edit').forEach(btn => {
        btn.onclick = () => {
            const tid = btn.dataset.threadId;
            const mid = btn.dataset.msgId;
            const ta = panel.querySelector(`.notion-edit-msg-input[data-msg-id="${CSS.escape(mid)}"]`);
            if (ta) saveEditedMessage(tid, mid, ta);
        };
    });

    // Delete single message
    panel.querySelectorAll('.btn-delete-msg').forEach(btn => {
        btn.onclick = () => deleteMessageFromThread(btn.dataset.threadId, btn.dataset.msgId);
    });
}

// =========================================================================
// FIRESTORE CRUD OPERATIONS (Transactional for thread replies/edits)
// =========================================================================

async function submitNewThread(textarea) {
    if (!activePageId || activePageId.startsWith('local_') || !composerTarget) return;
    const text = (textarea.value || '').trim();
    if (!text) return;
    if (text.length > MAX_COMMENT_LENGTH) {
        window.showToast?.(`Le commentaire dépasse ${MAX_COMMENT_LENGTH} caractères.`, 'error');
        return;
    }

    const me = host.getCurrentUserInfo();
    const realUid = auth.currentUser?.uid;
    if (!realUid) {
        window.showToast?.('Session expirée : reconnectez-vous pour commenter.', 'error');
        return;
    }

    const isBlock = composerTarget.targetType === 'block' && composerTarget.blockId;
    const block = isBlock ? host.getBlockById(composerTarget.blockId) : null;
    const now = Date.now();

    const newThread = {
        pageId: activePageId,
        targetType: isBlock ? 'block' : 'page',
        blockId: isBlock ? composerTarget.blockId : null,
        targetSnippet: isBlock ? getBlockSnippet(block) : '',
        resolved: false,
        resolvedBy: null,
        resolvedAt: null,
        createdBy: {
            uid: realUid,
            name: me.name,
            email: me.email,
            color: safeColor(me.color),
            initials: me.initials
        },
        createdAt: now,
        updatedAt: now,
        messages: [
            {
                id: makeMessageId(),
                authorUid: realUid,
                authorName: me.name,
                authorEmail: me.email,
                authorColor: safeColor(me.color),
                authorInitials: me.initials,
                text,
                createdAt: now,
                editedAt: null
            }
        ]
    };

    textarea.disabled = true;
    try {
        const docRef = doc(collection(db, 'workspace_pages', activePageId, 'comment_threads'));
        await setDoc(docRef, newThread);
        draftMap.delete(textarea.dataset.draftKey);
        composerTarget = null;
        if (filterMode === 'resolved') filterMode = 'open';
        renderCommentsPanel();
        window.showToast?.('Commentaire publié', 'success');
    } catch (err) {
        console.error('[Workspace Comments] Failed to create thread:', err);
        textarea.disabled = false;
        window.showToast?.(`Impossible de publier le commentaire : ${err.message}`, 'error');
    }
}

async function submitReply(threadId, textarea) {
    if (!activePageId || !threadId || busyThreadIds.has(threadId)) return;
    const text = (textarea.value || '').trim();
    if (!text) return;
    if (text.length > MAX_COMMENT_LENGTH) {
        window.showToast?.(`La réponse dépasse ${MAX_COMMENT_LENGTH} caractères.`, 'error');
        return;
    }

    const me = host.getCurrentUserInfo();
    const realUid = auth.currentUser?.uid;
    if (!realUid) {
        window.showToast?.('Session expirée : reconnectez-vous pour répondre.', 'error');
        return;
    }

    const now = Date.now();
    const reply = {
        id: makeMessageId(),
        authorUid: realUid,
        authorName: me.name,
        authorEmail: me.email,
        authorColor: safeColor(me.color),
        authorInitials: me.initials,
        text,
        createdAt: now,
        editedAt: null
    };

    busyThreadIds.add(threadId);
    textarea.disabled = true;

    try {
        const threadRef = doc(db, 'workspace_pages', activePageId, 'comment_threads', threadId);
        await runTransaction(db, async (tx) => {
            const snap = await tx.get(threadRef);
            if (!snap.exists()) throw new Error('Ce fil de discussion a été supprimé.');
            const data = snap.data();
            const msgs = Array.isArray(data.messages) ? [...data.messages] : [];
            if (msgs.length >= 200) throw new Error('Limite de 200 messages atteinte sur ce fil.');
            msgs.push(reply);
            tx.update(threadRef, {
                messages: msgs,
                updatedAt: now
            });
        });
        draftMap.delete(textarea.dataset.draftKey);
    } catch (err) {
        console.error('[Workspace Comments] Failed to post reply:', err);
        window.showToast?.(err.message || 'Erreur lors de la réponse.', 'error');
    } finally {
        busyThreadIds.delete(threadId);
        renderCommentsPanel();
    }
}

async function saveEditedMessage(threadId, msgId, textarea) {
    if (!activePageId || !threadId || !msgId || busyThreadIds.has(threadId)) return;
    const text = (textarea.value || '').trim();
    if (!text) {
        window.showToast?.('Le commentaire ne peut pas être vide.', 'error');
        return;
    }

    const me = host.getCurrentUserInfo();
    const now = Date.now();
    busyThreadIds.add(threadId);

    try {
        const threadRef = doc(db, 'workspace_pages', activePageId, 'comment_threads', threadId);
        await runTransaction(db, async (tx) => {
            const snap = await tx.get(threadRef);
            if (!snap.exists()) throw new Error('Fil introuvable.');
            const data = snap.data();
            const msgs = Array.isArray(data.messages) ? [...data.messages] : [];
            const idx = msgs.findIndex(m => m.id === msgId);
            if (idx === -1) throw new Error('Commentaire introuvable.');
            if (msgs[idx].authorUid !== me.uid) throw new Error('Vous ne pouvez modifier que vos propres commentaires.');
            msgs[idx] = { ...msgs[idx], text, editedAt: now };
            tx.update(threadRef, { messages: msgs, updatedAt: now });
        });
        draftMap.delete(textarea.dataset.draftKey);
        editingMsgKey = null;
        window.showToast?.('Commentaire modifié', 'success');
    } catch (err) {
        console.error('[Workspace Comments] Edit failed:', err);
        window.showToast?.(err.message || 'Erreur lors de la modification.', 'error');
    } finally {
        busyThreadIds.delete(threadId);
        renderCommentsPanel();
    }
}

async function deleteMessageFromThread(threadId, msgId) {
    if (!activePageId || !threadId || !msgId || busyThreadIds.has(threadId)) return;
    const thread = threads.find(t => t.id === threadId);
    const msgsCount = thread?.messages?.length || 0;
    const confirmText = msgsCount <= 1
        ? 'Supprimer ce commentaire supprimera également le fil de discussion. Continuer ?'
        : 'Supprimer ce commentaire du fil de discussion ?';

    const confirmed = await erpConfirm(confirmText, 'Supprimer le commentaire');
    if (!confirmed) return;

    const me = host.getCurrentUserInfo();
    busyThreadIds.add(threadId);

    try {
        const threadRef = doc(db, 'workspace_pages', activePageId, 'comment_threads', threadId);
        await runTransaction(db, async (tx) => {
            const snap = await tx.get(threadRef);
            if (!snap.exists()) return;
            const data = snap.data();
            const msgs = Array.isArray(data.messages) ? [...data.messages] : [];
            const target = msgs.find(m => m.id === msgId);
            if (!target) return;
            if (target.authorUid !== me.uid) throw new Error('Vous ne pouvez supprimer que vos propres commentaires.');
            const remaining = msgs.filter(m => m.id !== msgId);
            if (remaining.length === 0) {
                tx.delete(threadRef);
            } else {
                tx.update(threadRef, { messages: remaining, updatedAt: Date.now() });
            }
        });
        if (editingMsgKey === `${threadId}:${msgId}`) editingMsgKey = null;
        window.showToast?.('Commentaire supprimé', 'info');
    } catch (err) {
        console.error('[Workspace Comments] Delete message failed:', err);
        window.showToast?.(err.message || 'Erreur lors de la suppression.', 'error');
    } finally {
        busyThreadIds.delete(threadId);
        renderCommentsPanel();
    }
}

async function toggleResolveThread(threadId) {
    if (!activePageId || !threadId || busyThreadIds.has(threadId)) return;
    const thread = threads.find(t => t.id === threadId);
    if (!thread) return;

    const me = host.getCurrentUserInfo();
    const nextResolved = !thread.resolved;
    const now = Date.now();
    busyThreadIds.add(threadId);

    try {
        const threadRef = doc(db, 'workspace_pages', activePageId, 'comment_threads', threadId);
        await updateDoc(threadRef, {
            resolved: nextResolved,
            resolvedBy: nextResolved ? { uid: me.uid, name: me.name, email: me.email } : null,
            resolvedAt: nextResolved ? now : null,
            updatedAt: now
        });
        window.showToast?.(nextResolved ? 'Fil marqué comme résolu ✓' : 'Fil rouvert', 'success');
    } catch (err) {
        console.error('[Workspace Comments] Resolve toggle failed:', err);
        window.showToast?.('Impossible de mettre à jour le fil.', 'error');
    } finally {
        busyThreadIds.delete(threadId);
        renderCommentsPanel();
    }
}

async function deleteThread(threadId) {
    if (!activePageId || !threadId || busyThreadIds.has(threadId)) return;
    const confirmed = await erpConfirm(
        'Supprimer définitivement ce fil de discussion et toutes ses réponses ?',
        'Supprimer le fil'
    );
    if (!confirmed) return;

    busyThreadIds.add(threadId);
    try {
        await deleteDoc(doc(db, 'workspace_pages', activePageId, 'comment_threads', threadId));
        window.showToast?.('Fil de discussion supprimé', 'info');
    } catch (err) {
        console.error('[Workspace Comments] Delete thread failed:', err);
        window.showToast?.('Erreur lors de la suppression du fil.', 'error');
    } finally {
        busyThreadIds.delete(threadId);
        renderCommentsPanel();
    }
}
