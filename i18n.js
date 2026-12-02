(() => {
  'use strict';

  const dictionaries = window.portfolioLocales;
  const supportedLocales = ['en', 'de', 'zh-CN'];
  const storageKey = 'portfolio.language';
  const bindings = [
    ['data-i18n', null],
    ['data-i18n-aria-label', 'aria-label'],
    ['data-i18n-title', 'title'],
    ['data-i18n-content', 'content']
  ];
  let locale = 'en';

  function t(key) {
    return dictionaries[locale]?.[key] ?? dictionaries.en[key] ?? key;
  }

  function translate(root = document) {
    bindings.forEach(([binding, attribute]) => {
      root.querySelectorAll(`[${binding}]`).forEach(element => {
        const value = t(element.getAttribute(binding));
        if (attribute) element.setAttribute(attribute, value);
        else element.textContent = value;
      });
    });
  }

  function setLocale(next, persist = true) {
    if (!supportedLocales.includes(next) || !dictionaries[next]) return;
    const x = window.scrollX;
    const y = window.scrollY;
    // Avoid browser scroll anchoring while translated text changes its height.
    const root = document.documentElement;
    const previousAnchor = root.style.overflowAnchor;
    root.style.overflowAnchor = 'none';
    locale = next;
    root.lang = locale;
    translate();
    document.querySelectorAll('[data-locale]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.locale === locale));
    });
    document.dispatchEvent(new CustomEvent('localechange', { detail: { locale } }));
    if (persist) {
      try { window.localStorage.setItem(storageKey, locale); } catch { /* Storage may be disabled. */ }
    }
    // Force layout before restoring coordinates, including when smooth scrolling is enabled.
    window.scrollTo({ left: x, top: y, behavior: 'instant' });
    root.style.overflowAnchor = previousAnchor;
  }

  window.portfolioI18n = { t, translate, setLocale, get locale() { return locale; } };
  document.querySelectorAll('[data-locale]').forEach(button => {
    button.addEventListener('click', () => setLocale(button.dataset.locale));
  });
  let savedLocale;
  try { savedLocale = window.localStorage.getItem(storageKey); } catch { /* Keep English. */ }
  setLocale(supportedLocales.includes(savedLocale) ? savedLocale : 'en', false);
})();
