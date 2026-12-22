/*
 * Progressive enhancements: safe form handling, accessible display controls and quick navigation.
 * All server actions remain ordinary forms; the demo build intercepts submissions separately.
 */
(() => {
  'use strict';
  const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
  const setSubmitButtons = (form, disabled) => {
    for (const button of form.querySelectorAll('button[type="submit"]')) button.disabled = disabled;
  };
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const message = event.submitter?.dataset.confirm ?? form.dataset.confirm;
    if (message && !window.confirm(message)) { event.preventDefault(); return; }
    setTimeout(() => setSubmitButtons(form, true), 0);
  });
  window.addEventListener('pageshow', () => { for (const form of document.forms) setSubmitButtons(form, false); });
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-print]') : null;
    if (target) window.print();
  });
  document.addEventListener('change', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'file') return;
    const file = input.files && input.files[0];
    if (file && file.size > MAX_UPLOAD_BYTES) {
      window.alert('This file is larger than 15 MB. Save it as a smaller PDF or photo, then upload it again.');
      input.value = '';
    }
  });

  const root = document.documentElement;
  const themeButton = document.querySelector('[data-theme-toggle]');
  const languageButton = document.querySelector('[data-language-toggle]');
  const simpleButton = document.querySelector('[data-simple-toggle]');
  const search = document.querySelector('#nav-search');
  const navLinks = [...document.querySelectorAll('.nav a[href]')];
  const savedTheme = (() => { try { return localStorage.getItem('aura-theme'); } catch { return null; } })();
  const savedNavigation = (() => { try { return localStorage.getItem('aura-navigation-mode'); } catch { return null; } })();
  let language = 'en';
  document.body.dataset.simpleMode = savedNavigation === 'all' ? 'false' : 'true';
  const paintSimpleMode = () => {
    if (!simpleButton) return;
    const simple = document.body.dataset.simpleMode === 'true';
    const suffix = language === 'mr' ? 'Mr' : 'En';
    simpleButton.textContent = simple ? simpleButton.dataset['simple' + suffix] : simpleButton.dataset['expanded' + suffix];
    simpleButton.setAttribute('aria-pressed', String(simple));
    simpleButton.setAttribute('aria-label', simple
      ? (language === 'mr' ? 'सर्व साधने दाखवा' : 'Show all navigation tools')
      : (language === 'mr' ? 'सुलभ नेव्हिगेशन दाखवा' : 'Show simple navigation'));
  };
  if (simpleButton) {
    paintSimpleMode();
    simpleButton.addEventListener('click', () => {
      const enabled = document.body.dataset.simpleMode !== 'true';
      document.body.dataset.simpleMode = enabled ? 'true' : 'false';
      try { localStorage.setItem('aura-navigation-mode', enabled ? 'simple' : 'all'); } catch {}
      paintSimpleMode();
    });
  }

  if (savedTheme === 'light' || savedTheme === 'dark') root.dataset.theme = savedTheme;
  if (themeButton) {
    const paint = () => { themeButton.textContent = root.dataset.theme === 'light' ? '☾ Dark' : '☼ Light'; };
    paint();
    themeButton.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
      try { localStorage.setItem('aura-theme', root.dataset.theme); } catch {}
      paint();
    });
  }
  const translations = [...document.querySelectorAll('[data-en][data-mr]')];
  if (languageButton) languageButton.addEventListener('click', () => {
    language = language === 'en' ? 'mr' : 'en';
    root.lang = language === 'mr' ? 'mr' : 'en';
    for (const node of translations) node.textContent = node.dataset[language];
    languageButton.textContent = language === 'en' ? 'मराठी' : 'English';
    paintSimpleMode();
    if (search) search.placeholder = language === 'en' ? 'Find a page… (press /)' : 'पृष्ठ शोधा… ( / दाबा )';
  });
  if (search) {
    search.addEventListener('input', () => {
      const q = search.value.trim().toLocaleLowerCase();
      document.body.dataset.searching = q ? 'true' : 'false';
      for (const link of navLinks) link.hidden = !!q && !link.textContent.toLocaleLowerCase().includes(q);
    });
    search.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        const first = navLinks.find((link) => !link.hidden);
        if (first) window.location.assign(first.href);
      }
      if (event.key === 'Escape') { search.value = ''; search.dispatchEvent(new Event('input')); search.blur(); }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '') && !event.ctrlKey && !event.metaKey) {
        event.preventDefault(); search.focus();
      }
    });
  }
})();
