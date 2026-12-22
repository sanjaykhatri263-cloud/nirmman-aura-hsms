/*
 * Small progressive enhancements. Every page works without this file. No inline scripts are used,
 * because the Content-Security-Policy allows only this file.
 */
(() => {
  'use strict';

  const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

  function setSubmitButtons(form, disabled) {
    for (const button of form.querySelectorAll('button[type="submit"]')) button.disabled = disabled;
  }

  // Ask before actions that change money or access (for example Verify, Approve or Deactivate).
  // The button's own message wins over the form's, so one form can hold several actions.
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const message = event.submitter?.dataset.confirm ?? form.dataset.confirm;
    if (message && !window.confirm(message)) {
      event.preventDefault();
      return;
    }
    // Stop double submits. The timeout lets the browser read the clicked button's name and value first.
    setTimeout(() => setSubmitButtons(form, true), 0);
  });

  // A page restored from the back-forward cache must not keep its buttons disabled.
  window.addEventListener('pageshow', () => {
    for (const form of document.forms) setSubmitButtons(form, false);
  });

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-print]') : null;
    if (target) window.print();
  });

  // Refuse oversized files before they are uploaded. The server checks again.
  document.addEventListener('change', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'file') return;
    const file = input.files && input.files[0];
    if (file && file.size > MAX_UPLOAD_BYTES) {
      window.alert('This file is larger than 15 MB. Save it as a smaller PDF or photo, then upload it again.');
      input.value = '';
    }
  });
})();
