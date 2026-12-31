(() => {
  'use strict';

  let dlg = null;

  function ensureDialog() {
    if (dlg && dlg.isConnected) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'stream-confirm';
    dlg.setAttribute('aria-modal', 'true');
    dlg.innerHTML =
      '<div class="stream-confirm-body">' +
      '<h3 class="stream-confirm-title"></h3>' +
      '<p class="stream-confirm-msg"></p>' +
      '<div class="stream-confirm-actions">' +
      '<button type="button" class="stream-confirm-cancel"></button>' +
      '<button type="button" class="stream-confirm-ok primary"></button>' +
      '</div></div>';
    document.body.append(dlg);
    return dlg;
  }

  let pending = null;

  window.StreamConfirm = function StreamConfirm(message, opts = {}) {
    if (pending) {
      try { pending(false); } catch {}
      pending = null;
    }
    const d = ensureDialog();
    const titleEl = d.querySelector('.stream-confirm-title');
    const msgEl = d.querySelector('.stream-confirm-msg');
    const cancelBtn = d.querySelector('.stream-confirm-cancel');
    const okBtn = d.querySelector('.stream-confirm-ok');

    titleEl.textContent = opts.title || 'Подтверждение';
    msgEl.textContent = String(message || '');
    cancelBtn.textContent = opts.cancelLabel || 'Отмена';
    okBtn.textContent = opts.okLabel || 'Подтвердить';
    okBtn.classList.toggle('is-danger', Boolean(opts.danger));

    return new Promise((resolve) => {
      const done = (val) => {
        if (pending !== done) return;
        pending = null;
        cleanup();
        if (d.open) {
          try { d.close(); } catch {}
        }
        resolve(Boolean(val));
      };
      pending = done;

      const onCancel = (e) => {
        e.preventDefault();
        done(false);
      };
      const onClickBackdrop = (e) => {
        if (e.target === d) done(false);
      };
      const onOk = () => done(true);
      const onCancelBtn = () => done(false);
      const onKey = (e) => {
        if (e.key === 'Enter' && document.activeElement !== cancelBtn) {
          e.preventDefault();
          done(true);
        }
      };

      const cleanup = () => {
        d.removeEventListener('cancel', onCancel);
        d.removeEventListener('click', onClickBackdrop);
        d.removeEventListener('keydown', onKey);
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancelBtn);
      };

      d.addEventListener('cancel', onCancel);
      d.addEventListener('click', onClickBackdrop);
      d.addEventListener('keydown', onKey);
      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancelBtn);

      if (!d.open) d.showModal();
      setTimeout(() => {
        try { (opts.danger ? cancelBtn : okBtn).focus(); } catch {}
      }, 0);
    });
  };
})();
