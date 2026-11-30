// Premium Quasar ERP - UI Service: the ERP's own dialogs. Never the browser's confirm/alert/prompt.
import { t } from './translationService.js';

const isEnUi = () => localStorage.getItem('erp_lang') === 'en';
// Plain text keeps its line breaks; HTML is used as given
const bodyHtml = (m) => { const s = String(m ?? ''); return /<[a-z][\s\S]*>/i.test(s) ? s : s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(/\n/g, '<br>'); };

export function erpConfirm(message, title = null) {
    return new Promise((resolve) => {
        const modalId = 'erp-confirm-' + Date.now();
        const backdrop = document.createElement('div');
        backdrop.className = 'erp-modal-backdrop';
        backdrop.id = modalId;

        const defaultTitle = t('sales_number') ? 'Confirm' : 'Confirmation'; // Fallback check or use common key

        backdrop.innerHTML = `
            <div class="erp-modal-card">
                <div class="erp-modal-title">
                    <span class="material-icons">help_outline</span>
                    ${title || 'Confirmation'}
                </div>
                <div class="erp-modal-body">
                    ${bodyHtml(message)}
                </div>
                <div class="erp-modal-actions">
                    <button class="btn btn-secondary" id="${modalId}-cancel">${isEnUi() ? 'Cancel' : 'Annuler'}</button>
                    <button class="btn btn-primary" id="${modalId}-confirm">${isEnUi() ? 'Confirm' : 'Confirmer'}</button>
                </div>
            </div>
        `;

        document.body.appendChild(backdrop);

        // Transition in
        setTimeout(() => backdrop.classList.add('show'), 10);

        const cleanup = (result) => {
            backdrop.classList.remove('show');
            setTimeout(() => {
                backdrop.remove();
                resolve(result);
            }, 200);
        };

        document.getElementById(`${modalId}-cancel`).addEventListener('click', () => cleanup(false));
        document.getElementById(`${modalId}-confirm`).addEventListener('click', () => cleanup(true));
        setTimeout(() => document.getElementById(`${modalId}-confirm`)?.focus(), 30);
        // Escape cancels, Enter confirms
        const onKey = (e) => { if (!document.getElementById(modalId)) return document.removeEventListener('keydown', onKey, true); if (e.key === 'Escape') { e.stopPropagation(); cleanup(false); } };
        document.addEventListener('keydown', onKey, true);

        // Close on backdrop click (cancel)
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) cleanup(false);
        });
    });
}

export function erpAlert(message, title = null) {
    return new Promise((resolve) => {
        const modalId = 'erp-alert-' + Date.now();
        const backdrop = document.createElement('div');
        backdrop.className = 'erp-modal-backdrop';
        backdrop.id = modalId;

        backdrop.innerHTML = `
            <div class="erp-modal-card">
                <div class="erp-modal-title">
                    <span class="material-icons">info_outline</span>
                    ${title || 'Notification'}
                </div>
                <div class="erp-modal-body">
                    ${bodyHtml(message)}
                </div>
                <div class="erp-modal-actions">
                    <button class="btn btn-primary" id="${modalId}-ok">OK</button>
                </div>
            </div>
        `;

        document.body.appendChild(backdrop);

        // Transition in
        setTimeout(() => backdrop.classList.add('show'), 10);

        const cleanup = () => {
            backdrop.classList.remove('show');
            setTimeout(() => {
                backdrop.remove();
                resolve();
            }, 200);
        };

        document.getElementById(`${modalId}-ok`).addEventListener('click', () => cleanup());

        // Close on backdrop click
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) cleanup();
        });
    });
}

// Every module can use them without importing (and never falls back to the browser's dialogs)
window.erpConfirm = erpConfirm;
window.erpAlert = erpAlert;
