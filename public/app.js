/*
 * Progressive enhancements: safe form handling, accessible display controls and quick navigation.
 * All server actions remain ordinary forms; the demo build intercepts submissions separately.
 */
(() => {
  'use strict';
  const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

  // The same HTTPS URL serves every stakeholder; each person signs in to their own role.
  // The static sample-data demo is not an installable app and must not register a root service worker.
  if (!document.querySelector('[data-demo-banner]')) {
  const installButton = document.querySelector('[data-install-app]');
  const shareButton = document.querySelector('[data-share-app]');
  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    if (installButton) installButton.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    if (installButton) installButton.textContent = 'App installed';
  });
  if (installButton) {
    installButton.addEventListener('click', async () => {
      if (!installPrompt) {
        window.alert('To add ClearBlock on iPhone/iPad: open the Share menu in Safari and choose “Add to Home Screen”. On Android, use the browser menu and choose “Install app” or “Add to Home screen”.');
        return;
      }
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
    });
  }
  if (shareButton) {
    shareButton.addEventListener('click', async () => {
      const shareData = { title: 'ClearBlock', text: 'Open ClearBlock — secure society operations for your assigned role.', url: window.location.origin + '/login' };
      try {
        if (navigator.share) await navigator.share(shareData);
        else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareData.url);
          shareButton.textContent = 'Link copied';
        } else {
          window.prompt('Copy the ClearBlock sign-in link:', shareData.url);
        }
      } catch (error) {
        if (error?.name !== 'AbortError') window.prompt('Copy the ClearBlock sign-in link:', shareData.url);
      }
    });
  }
  if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/service-worker.js', { scope: '/' }).catch(() => {
        // Installation is an enhancement; ordinary secure sign-in remains available.
      });
    });
  }
  }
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
  let language = 'mr';
  root.lang = 'mr';
  const translations = [...document.querySelectorAll('[data-en][data-mr]')];
  for (const node of translations) node.textContent = node.dataset.mr;
  if (languageButton) languageButton.textContent = 'English';
  if (search) search.placeholder = 'पृष्ठ शोधा… ( / दाबा )';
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
  if (languageButton) languageButton.addEventListener('click', () => {
    language = language === 'en' ? 'mr' : 'en';
    root.lang = language === 'mr' ? 'mr' : 'en';
    for (const node of translations) node.textContent = node.dataset[language];
    languageButton.textContent = language === 'en' ? 'मराठी' : 'English';
    languageButton.setAttribute('aria-label', language === 'mr' ? 'भाषा बदला' : 'Switch language');
    paintSimpleMode();
    paintSoundToggle();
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

  const scenarioLab = document.querySelector('[data-scenario-lab]');
  if (scenarioLab) {
    const scenarioInput = (name) => scenarioLab.querySelector('[data-scenario-input="' + name + '"]');
    const scenarioOutput = (name) => scenarioLab.querySelector('[data-scenario-output="' + name + '"]');
    const scenarioBar = (name) => scenarioLab.querySelector('[data-scenario-bar="' + name + '"]');
    const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
    const numeric = (name) => Number(scenarioInput(name)?.value ?? 0) || 0;
    const show = (name, value) => { const node = scenarioOutput(name); if (node) node.textContent = value; };
    const calculateScenario = () => {
      const charge = Math.max(0, Math.min(100000, numeric('charge')));
      const flats = Math.max(0, Math.min(10000, Math.floor(numeric('flats'))));
      const realization = Math.max(0, Math.min(100, numeric('realization')));
      const baseline = Math.max(0, Math.min(1000000000, numeric('cost')));
      const uplift = Math.max(-50, Math.min(200, numeric('uplift')));
      const other = Math.max(0, Math.min(1000000000, numeric('other')));
      const receipts = charge * flats * 12 * realization / 100;
      const projectedCost = baseline * (1 + uplift / 100);
      const balance = receipts + other - projectedCost;
      const denominator = flats * 12 * realization / 100;
      const breakEven = denominator > 0 ? Math.max(0, (projectedCost - other) / denominator) : null;
      const perFlat = flats > 0 ? projectedCost / (flats * 12) : null;
      show('receipts', money.format(receipts));
      show('cost', money.format(projectedCost));
      show('other', money.format(other));
      show('balance', money.format(balance));
      show('breakEven', breakEven === null ? 'Enter contributing flats and a positive collection rate' : money.format(breakEven));
      show('perFlat', perFlat === null ? '—' : money.format(perFlat));
      const maximum = Math.max(receipts, projectedCost, 1);
      for (const name of ['receipts', 'cost']) {
        const bar = scenarioBar(name);
        if (bar) bar.style.width = Math.max(0, Math.min(100, (name === 'receipts' ? receipts : projectedCost) / maximum * 100)) + '%';
      }
      const status = scenarioLab.querySelector('[data-scenario-status]');
      if (status) {
        status.textContent = balance >= 0
          ? 'Projected annual surplus: ' + money.format(balance)
          : 'Projected annual funding gap: ' + money.format(Math.abs(balance));
        status.dataset.tone = balance >= 0 ? 'good' : 'warn';
      }
    };
    scenarioLab.addEventListener('input', (event) => {
      if (event.target instanceof HTMLInputElement && event.target.matches('[data-scenario-input]')) calculateScenario();
    });
    calculateScenario();
  }


  // Delightful, optional micro-feedback for navigation and primary controls.
  const soundToggle = document.querySelector('[data-sound-toggle]');
  let soundEnabled = (() => {
    try { return localStorage.getItem('clearblock-ui-sound') !== 'off'; } catch { return true; }
  })();
  let audioContext = null;
  const paintSoundToggle = () => {
    if (!soundToggle) return;
    soundToggle.textContent = language === 'mr' ? (soundEnabled ? '♪ ध्वनी सुरू' : '♪ ध्वनी बंद') : (soundEnabled ? '♪ Sound on' : '♪ Sound off');
    soundToggle.setAttribute('aria-pressed', String(soundEnabled));
    soundToggle.setAttribute('aria-label', soundEnabled ? 'Turn interface sounds off' : 'Turn interface sounds on');
  };
  const playUiClick = () => {
    if (!soundEnabled) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audioContext ||= new Audio();
      if (audioContext.state === 'suspended') audioContext.resume();
      const now = audioContext.currentTime;
      // A clearer two-part chime with a stronger, still short and comfortable envelope.
      const voice = (type, startHz, endHz, peak, delay = 0) => {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(startHz, now + delay);
        oscillator.frequency.exponentialRampToValueAtTime(endHz, now + delay + .085);
        gain.gain.setValueAtTime(.0001, now + delay);
        gain.gain.exponentialRampToValueAtTime(peak, now + delay + .009);
        gain.gain.exponentialRampToValueAtTime(.0001, now + delay + .14);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(now + delay);
        oscillator.stop(now + delay + .15);
      };
      voice('triangle', 880, 660, .12);
      voice('sine', 1320, 990, .045, .012);
    } catch { /* Audio is an enhancement; navigation never depends on it. */ }
  };
  if (soundToggle) {
    paintSoundToggle();
    soundToggle.addEventListener('click', () => {
      soundEnabled = !soundEnabled;
      try { localStorage.setItem('clearblock-ui-sound', soundEnabled ? 'on' : 'off'); } catch {}
      paintSoundToggle();
      if (soundEnabled) playUiClick();
    });
  }
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element
      ? event.target.closest('.nav a, .mobile-dock a, .brand-logo-link, .tool-btn, button, .button')
      : null;
    if (!target || target.matches('[data-sound-toggle]')) return;
    if (target.matches('.nav a, .mobile-dock a, .brand-logo-link, .tool-btn')) playUiClick();
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const bounds = target.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'cb-tap-ripple';
    ripple.style.left = (event.clientX - bounds.left) + 'px';
    ripple.style.top = (event.clientY - bounds.top) + 'px';
    target.classList.add('cb-tap-feedback');
    target.append(ripple);
    window.setTimeout(() => ripple.remove(), 650);
  });

})();
