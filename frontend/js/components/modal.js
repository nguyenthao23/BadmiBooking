/* Modal Component */

export function openModal(target) {
  const dialog = typeof target === 'string' ? document.getElementById(target) : target;
  if (dialog && typeof dialog.showModal === 'function') {
    dialog.showModal();
  }
}

export function closeModal(target) {
  const dialog = typeof target === 'string' ? document.getElementById(target) : target;
  if (dialog && typeof dialog.close === 'function') {
    dialog.close();
  }
}

export function initModals(root = document) {
  root.addEventListener('click', (e) => {
    const openTrigger = e.target.closest('[data-modal-open]');
    if (openTrigger) {
      const modalId = openTrigger.dataset.modalOpen;
      openModal(modalId);
      return;
    }

    const closeTrigger = e.target.closest('[data-modal-close]');
    if (closeTrigger) {
      const dialog = closeTrigger.closest('dialog');
      if (dialog) dialog.close();
      return;
    }

    // Click outside to close native dialog
    if (e.target.tagName === 'DIALOG' && e.target.classList.contains('modal')) {
      const rect = e.target.getBoundingClientRect();
      const isInDialog = (
        rect.top <= e.clientY && e.clientY <= rect.top + rect.height &&
        rect.left <= e.clientX && e.clientX <= rect.left + rect.width
      );
      if (!isInDialog) {
        e.target.close();
      }
    }
  });
}

function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ensureConfirmModal() {
  let modal = document.getElementById('modal-confirm-action');
  if (!modal) {
    modal = document.createElement('dialog');
    modal.id = 'modal-confirm-action';
    modal.className = 'modal modal-confirm-dialog';
    modal.setAttribute('aria-labelledby', 'confirm-modal-title');
    modal.style.cssText = 'max-width: 480px; width: calc(100% - 32px); border-radius: 14px; border: 1px solid #cbd5e1; padding: 0; background: #ffffff; color: #0f172a; box-shadow: 0 20px 25px -5px rgba(15, 23, 42, 0.15), 0 8px 10px -6px rgba(15, 23, 42, 0.1); overflow: hidden;';

    modal.innerHTML = `
      <div class="modal__header" style="padding: 16px 20px; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; background: #ffffff;">
        <div style="display: flex; align-items: center; gap: 10px;">
          <div id="confirm-modal-icon-wrap" style="width: 38px; height: 38px; border-radius: 10px; display: flex; align-items: center; justify-content: center; background: #fef2f2; flex-shrink: 0;">
            <span class="material-symbols-outlined" id="confirm-modal-icon" style="color: #ef4444; font-size: 22px;">warning</span>
          </div>
          <h3 class="modal__title" id="confirm-modal-title" style="margin: 0; font-size: 1.125rem; font-weight: 700; color: #0f172a; line-height: 1.3;">Xác nhận thao tác</h3>
        </div>
        <button type="button" class="modal__close" data-modal-close aria-label="Đóng" title="Đóng" style="width: 36px; height: 36px; min-width: 36px; min-height: 36px; border-radius: 9999px; border: none; background: transparent; color: #64748b; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.15s ease;">
          <span class="material-symbols-outlined" style="font-size: 20px;">close</span>
        </button>
      </div>
      <div class="modal__body" id="confirm-modal-body" style="padding: 20px; font-size: 14.5px; color: #1e293b; line-height: 1.55;">
        <div id="confirm-modal-message"></div>
        <div id="confirm-modal-input-container" style="display: none; margin-top: 14px;">
          <input type="text" id="confirm-modal-input" style="width: 100%; box-sizing: border-box; padding: 10px 14px; border-radius: 8px; border: 1px solid #cbd5e1; font-size: 14px; outline: none; font-family: inherit;" />
        </div>
      </div>
      <div class="modal__actions" style="padding: 14px 20px; background: #f8fafc; border-top: 1px solid #e2e8f0; display: flex; justify-content: flex-end; gap: 10px; align-items: center;">
        <button type="button" class="btn" id="confirm-modal-btn-cancel" data-modal-close style="cursor: pointer;">Hủy bỏ</button>
        <button type="button" class="btn btn--danger" id="confirm-modal-btn-ok" style="cursor: pointer;">
          <span id="confirm-modal-ok-text">Xác nhận</span>
        </button>
      </div>
    `;
    document.body.appendChild(modal);
  }
  return modal;
}

export function showConfirmModal({
  title = 'Xác nhận thao tác',
  message = '',
  note = '',
  confirmText = 'Xác nhận',
  cancelText = 'Hủy bỏ',
  isDanger = false,
  icon = 'warning'
} = {}) {
  return new Promise((resolve) => {
    const modal = ensureConfirmModal();
    const titleEl = document.getElementById('confirm-modal-title');
    const msgEl = document.getElementById('confirm-modal-message');
    const inputContainer = document.getElementById('confirm-modal-input-container');
    const okBtn = document.getElementById('confirm-modal-btn-ok');
    const okTextEl = document.getElementById('confirm-modal-ok-text');
    const cancelBtn = document.getElementById('confirm-modal-btn-cancel');
    const iconEl = document.getElementById('confirm-modal-icon');
    const iconWrap = document.getElementById('confirm-modal-icon-wrap');

    if (inputContainer) inputContainer.style.display = 'none';
    if (cancelBtn) cancelBtn.style.display = '';

    if (titleEl) titleEl.textContent = title;

    let mainText = message;
    let noteText = note;
    if (!noteText && typeof message === 'string') {
      const noteMatch = message.match(/(.*?)\s*\((lưu ý:[^)]+)\)/i);
      if (noteMatch) {
        mainText = noteMatch[1].trim();
        noteText = noteMatch[2].trim().replace(/^lưu ý:\s*/i, '');
      } else {
        const questionMatch = message.match(/^([^?]+\?)\s*(.+)$/);
        if (questionMatch) {
          mainText = questionMatch[1].trim();
          noteText = questionMatch[2].trim();
        }
      }
    }

    if (msgEl) {
      let html = `<div style="font-size: 14.5px; font-weight: 500; color: #1e293b; line-height: 1.55;">${escapeHtml(mainText).replace(/\n/g, '<br>')}</div>`;
      if (noteText) {
        const bg = isDanger ? '#fef2f2' : '#eff6ff';
        const border = isDanger ? '#fee2e2' : '#dbeafe';
        const textCol = isDanger ? '#991b1b' : '#1e40af';
        const iconCol = isDanger ? '#ef4444' : '#2563eb';
        html += `
          <div style="background: ${bg}; border: 1px solid ${border}; border-radius: 10px; padding: 12px 14px; font-size: 13px; color: ${textCol}; display: flex; gap: 8px; align-items: flex-start; line-height: 1.5; margin-top: 12px;">
            <span class="material-symbols-outlined" style="font-size: 18px; color: ${iconCol}; flex-shrink: 0; margin-top: 1px;">info</span>
            <span>${escapeHtml(noteText).replace(/\n/g, '<br>')}</span>
          </div>
        `;
      }
      msgEl.innerHTML = html;
    }

    if (okTextEl) okTextEl.textContent = confirmText;
    if (cancelBtn) cancelBtn.textContent = cancelText;

    if (iconEl) {
      iconEl.textContent = icon;
      iconEl.style.color = isDanger ? '#ef4444' : 'var(--accent, #0284c7)';
    }
    if (iconWrap) {
      iconWrap.style.background = isDanger ? '#fef2f2' : '#f0f9ff';
    }

    if (okBtn) {
      okBtn.className = isDanger ? 'btn btn--danger' : 'btn btn--primary';
    }

    let isResolved = false;
    const cleanup = () => {
      okBtn?.removeEventListener('click', handleOk);
      cancelBtn?.removeEventListener('click', handleCancel);
      modal.removeEventListener('close', handleModalClose);
    };

    const handleOk = (e) => {
      e?.preventDefault();
      if (isResolved) return;
      isResolved = true;
      cleanup();
      closeModal(modal);
      resolve(true);
    };

    const handleCancel = (e) => {
      e?.preventDefault();
      if (isResolved) return;
      isResolved = true;
      cleanup();
      closeModal(modal);
      resolve(false);
    };

    const handleModalClose = () => {
      if (isResolved) return;
      isResolved = true;
      cleanup();
      resolve(false);
    };

    okBtn?.addEventListener('click', handleOk);
    cancelBtn?.addEventListener('click', handleCancel);
    modal.addEventListener('close', handleModalClose);

    openModal(modal);
  });
}

export function showAlertModal({
  title = 'Thông báo',
  message = '',
  note = '',
  confirmText = 'Đã hiểu',
  icon = 'info'
} = {}) {
  return new Promise((resolve) => {
    const modal = ensureConfirmModal();
    const titleEl = document.getElementById('confirm-modal-title');
    const msgEl = document.getElementById('confirm-modal-message');
    const inputContainer = document.getElementById('confirm-modal-input-container');
    const okBtn = document.getElementById('confirm-modal-btn-ok');
    const okTextEl = document.getElementById('confirm-modal-ok-text');
    const cancelBtn = document.getElementById('confirm-modal-btn-cancel');
    const iconEl = document.getElementById('confirm-modal-icon');
    const iconWrap = document.getElementById('confirm-modal-icon-wrap');

    if (inputContainer) inputContainer.style.display = 'none';
    if (cancelBtn) cancelBtn.style.display = 'none';

    if (titleEl) titleEl.textContent = title;
    if (msgEl) {
      let html = `<div style="font-size: 14.5px; font-weight: 500; color: #1e293b; line-height: 1.55;">${escapeHtml(message).replace(/\n/g, '<br>')}</div>`;
      if (note) {
        html += `
          <div style="background: #eff6ff; border: 1px solid #dbeafe; border-radius: 10px; padding: 12px 14px; font-size: 13px; color: #1e40af; display: flex; gap: 8px; align-items: flex-start; line-height: 1.5; margin-top: 12px;">
            <span class="material-symbols-outlined" style="font-size: 18px; color: #2563eb; flex-shrink: 0; margin-top: 1px;">info</span>
            <span>${escapeHtml(note).replace(/\n/g, '<br>')}</span>
          </div>
        `;
      }
      msgEl.innerHTML = html;
    }

    if (okTextEl) okTextEl.textContent = confirmText;
    if (iconEl) {
      iconEl.textContent = icon;
      iconEl.style.color = 'var(--accent, #0284c7)';
    }
    if (iconWrap) {
      iconWrap.style.background = '#f0f9ff';
    }
    if (okBtn) {
      okBtn.className = 'btn btn--primary';
    }

    let isResolved = false;
    const cleanup = () => {
      okBtn?.removeEventListener('click', handleOk);
      modal.removeEventListener('close', handleModalClose);
    };

    const handleOk = (e) => {
      e?.preventDefault();
      if (isResolved) return;
      isResolved = true;
      cleanup();
      closeModal(modal);
      resolve();
    };

    const handleModalClose = () => {
      if (isResolved) return;
      isResolved = true;
      cleanup();
      resolve();
    };

    okBtn?.addEventListener('click', handleOk);
    modal.addEventListener('close', handleModalClose);

    openModal(modal);
  });
}

export function showPromptModal({
  title = 'Nhập thông tin',
  message = '',
  placeholder = '',
  defaultValue = '',
  confirmText = 'Xác nhận',
  cancelText = 'Hủy bỏ',
  icon = 'edit'
} = {}) {
  return new Promise((resolve) => {
    const modal = ensureConfirmModal();
    const titleEl = document.getElementById('confirm-modal-title');
    const msgEl = document.getElementById('confirm-modal-message');
    const inputContainer = document.getElementById('confirm-modal-input-container');
    const inputEl = document.getElementById('confirm-modal-input');
    const okBtn = document.getElementById('confirm-modal-btn-ok');
    const okTextEl = document.getElementById('confirm-modal-ok-text');
    const cancelBtn = document.getElementById('confirm-modal-btn-cancel');
    const iconEl = document.getElementById('confirm-modal-icon');
    const iconWrap = document.getElementById('confirm-modal-icon-wrap');

    if (inputContainer) inputContainer.style.display = 'block';
    if (inputEl) {
      inputEl.placeholder = placeholder;
      inputEl.value = defaultValue;
    }
    if (cancelBtn) cancelBtn.style.display = '';

    if (titleEl) titleEl.textContent = title;
    if (msgEl) {
      msgEl.innerHTML = `<div style="font-size: 14.5px; font-weight: 500; color: #1e293b; line-height: 1.55;">${escapeHtml(message).replace(/\n/g, '<br>')}</div>`;
    }

    if (okTextEl) okTextEl.textContent = confirmText;
    if (cancelBtn) cancelBtn.textContent = cancelText;

    if (iconEl) {
      iconEl.textContent = icon;
      iconEl.style.color = 'var(--accent, #0284c7)';
    }
    if (iconWrap) {
      iconWrap.style.background = '#f0f9ff';
    }
    if (okBtn) {
      okBtn.className = 'btn btn--primary';
    }

    let isResolved = false;
    const cleanup = () => {
      okBtn?.removeEventListener('click', handleOk);
      cancelBtn?.removeEventListener('click', handleCancel);
      inputEl?.removeEventListener('keydown', handleKeyDown);
      modal.removeEventListener('close', handleModalClose);
    };

    const handleOk = (e) => {
      e?.preventDefault();
      if (isResolved) return;
      isResolved = true;
      const val = inputEl?.value || '';
      cleanup();
      closeModal(modal);
      resolve(val);
    };

    const handleCancel = (e) => {
      e?.preventDefault();
      if (isResolved) return;
      isResolved = true;
      cleanup();
      closeModal(modal);
      resolve(null);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleOk();
      }
    };

    const handleModalClose = () => {
      if (isResolved) return;
      isResolved = true;
      cleanup();
      resolve(null);
    };

    okBtn?.addEventListener('click', handleOk);
    cancelBtn?.addEventListener('click', handleCancel);
    inputEl?.addEventListener('keydown', handleKeyDown);
    modal.addEventListener('close', handleModalClose);

    openModal(modal);
    setTimeout(() => {
      inputEl?.focus();
      inputEl?.select();
    }, 50);
  });
}

if (typeof window !== 'undefined') {
  window.showConfirmModal = showConfirmModal;
  window.showAlertModal = showAlertModal;
  window.showPromptModal = showPromptModal;
}
