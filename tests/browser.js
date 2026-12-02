/* Dependency-free integration checks. Run by opening tests/browser.html over HTTP. */
(async () => {
  'use strict';
  const frame = document.querySelector('iframe');
  const results = [];
  const errors = [];
  const originalPreference = localStorage.getItem('portfolio.language');
  let assertions = 0;
  function check(condition, message) {
    assertions++;
    if (!condition) throw new Error(message);
  }
  const settled = () => new Promise(resolve => setTimeout(resolve, 100));
  async function load() {
    await new Promise(resolve => {
      frame.onload = resolve;
      frame.src = '../?browser-check';
    });
    frame.contentWindow.addEventListener('error', event => errors.push(event.message));
    frame.contentWindow.addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
    await settled();
  }
  const attrs = [['data-i18n', null], ['data-i18n-aria-label', 'aria-label'], ['data-i18n-title', 'title'], ['data-i18n-content', 'content']];
  function verifyTranslations(doc, dictionary) {
    attrs.forEach(([binding, attribute]) => {
      doc.querySelectorAll(`[${binding}]`).forEach(element => {
        const key = element.getAttribute(binding);
        check(Object.hasOwn(dictionary, key), `Missing key: ${key}`);
        check((attribute ? element.getAttribute(attribute) : element.textContent) === dictionary[key], `Untranslated binding: ${key}`);
      });
    });
  }
  function verifyLayout(doc, width) {
    const nodes = doc.querySelectorAll('h1,h2,h3,p,.button,.language-switcher,.motion-toggle,.menu-toggle,.brand,.metric-row,.achievement,.toolkit-pills,.section-index');
    for (const node of nodes) {
      if (!node.getClientRects().length) continue;
      const rect = node.getBoundingClientRect();
      check(rect.left >= -1 && rect.right <= width + 1, `Outside viewport ${width}: ${node.className || node.tagName} (${rect.left}, ${rect.right})`);
      check(node.scrollWidth <= node.clientWidth + 2, `Text overflow ${width}: ${node.className || node.tagName}`);
    }
    const controls = [...doc.querySelectorAll('.brand, .header-actions > *')].filter(el => el.getClientRects().length);
    for (let i = 1; i < controls.length; i++) {
      check(controls[i - 1].getBoundingClientRect().right <= controls[i].getBoundingClientRect().left + 1, `Header overlap at ${width}`);
    }
  }
  try {
    localStorage.removeItem('portfolio.language');
    await load();
    check(frame.contentDocument.documentElement.lang === 'en', 'First visit must use English');
    for (const width of [1440, 1024, 768, 390, 320]) {
      frame.width = width;
      await settled();
      for (const locale of ['en', 'de', 'zh-CN']) {
        const w = frame.contentWindow;
        const doc = w.document;
        const dictionary = w.portfolioLocales[locale];
        const canvas = doc.getElementById('snowfield');
        const motion = doc.getElementById('motion-toggle');
        if (motion.getAttribute('aria-pressed') === 'true') motion.click();
        doc.querySelector('[data-code="ml"]').click();
        const editorNode = doc.querySelector('#editor-code .tok-keyword');
        const orbit = doc.querySelector('.hero__orbit').getAnimations()[0];
        const orbitTime = orbit?.currentTime;
        const staticSnow = canvas.toDataURL();
        const startTime = w.performance.timeOrigin;
        w.scrollTo({top: 500, behavior: 'instant'});
        const scroll = w.scrollY;
        doc.querySelector(`[data-locale="${locale}"]`).click();
        await settled();
        check(doc.documentElement.lang === locale, 'HTML language');
        check(doc.title === dictionary['meta.title'], 'Document title');
        check(doc.querySelector('meta[name="description"]').content === dictionary['meta.description'], 'Meta description');
        check(localStorage.getItem('portfolio.language') === locale, 'Persisted preference');
        check(doc.querySelectorAll('[data-locale][aria-pressed="true"]').length === 1, 'One active language');
        check(doc.querySelector('[data-locale][aria-pressed="true"]').dataset.locale === locale, 'Correct active language');
        check(w.scrollY === scroll, `Scroll changed at ${width}/${locale}: ${scroll} -> ${w.scrollY}`);
        check(w.performance.timeOrigin === startTime, 'Page reloaded');
        check(doc.getElementById('snowfield') === canvas, 'Canvas replaced');
        check(canvas.toDataURL() === staticSnow, 'Snow particles reset on translation');
        check(doc.querySelector('#editor-code .tok-keyword') === editorNode, 'Code DOM rebuilt on translation');
        check(doc.querySelector('[data-code="ml"]').getAttribute('aria-selected') === 'true', 'Code tab reset');
        check(!orbit || (doc.querySelector('.hero__orbit').getAnimations()[0] === orbit && orbit.currentTime >= orbitTime), 'Orbit animation reset');
        check(motion.getAttribute('aria-label') === dictionary['motion.resume'], 'Paused snow label');
        verifyTranslations(doc, dictionary);
        verifyLayout(doc, width);
        const menu = doc.getElementById('menu-toggle');
        if (width <= 1100) {
          menu.click();
          check(menu.getAttribute('aria-expanded') === 'true', 'Menu does not open');
          check(menu.getAttribute('aria-label') === dictionary['nav.close'], 'Menu close label');
          w.portfolioI18n.setLocale(locale);
          check(menu.getAttribute('aria-expanded') === 'true', 'Locale switch closed menu');
          w.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Escape'}));
          check(menu.getAttribute('aria-expanded') === 'false', 'Escape does not close menu');
        }
        doc.querySelector('[data-code="ml"]').dispatchEvent(new w.KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
        check(doc.querySelector('[data-code="quant"]').getAttribute('aria-selected') === 'true', 'Code keyboard navigation');
        verifyTranslations(doc, dictionary);
        motion.click();
        check(motion.title === dictionary['motion.pause'], 'Running snow tooltip');
        const runningSnow = canvas.toDataURL();
        await settled();
        check(canvas.toDataURL() !== runningSnow, 'Snow does not animate after resume');
        // Reload and reopen a fresh browsing document: localStorage must survive both.
        await load();
        check(frame.contentDocument.documentElement.lang === locale, 'Preference lost on reload');
        check(frame.contentDocument.getElementById('menu-toggle').getAttribute('aria-label') === dictionary['nav.open'], 'Initial translated menu label');
        results.push(`PASS ${width}px / ${locale}: translations, metadata, layout, state, animation, persistence`);
      }
    }
    localStorage.setItem('portfolio.language', 'unsupported');
    await load();
    check(frame.contentDocument.documentElement.lang === 'en', 'Invalid preference fallback');
    for (const link of frame.contentDocument.querySelectorAll('a[href^="#"]')) {
      check(!!frame.contentDocument.querySelector(link.getAttribute('href')), `Broken anchor ${link.getAttribute('href')}`);
    }
    for (const asset of frame.contentDocument.querySelectorAll('script[src],link[href^="./"]')) {
      const response = await fetch(asset.src || asset.href);
      check(response.ok, `Broken asset ${asset.src || asset.href}`);
    }
    check(errors.length === 0, `Browser errors: ${errors.join('; ')}`);
    results.push(`PASS invalid locale, anchors, assets; ${errors.length} runtime errors`);
    document.getElementById('status').textContent = `PASS — ${assertions} assertions; 15 language / viewport combinations`;
  } catch (error) {
    results.push(`FAIL ${error.stack || error}`);
    document.getElementById('status').textContent = `FAIL — ${error.message}`;
  } finally {
    if (originalPreference === null) localStorage.removeItem('portfolio.language');
    else localStorage.setItem('portfolio.language', originalPreference);
    document.getElementById('results').textContent = results.join('\n');
    window.browserTestResults = {status: document.getElementById('status').textContent, assertions, results, errors};
    // Optional local QA server records results; ordinary static hosting needs no endpoint.
    if (location.hostname === '127.0.0.1') fetch('/__test_results', {method: 'POST', body: JSON.stringify(window.browserTestResults)}).catch(() => {});
    frame.width = document.getElementById('width').value;
    frame.contentWindow.portfolioI18n?.setLocale('en', false);
    frame.contentWindow.scrollTo({top: 0, behavior: 'instant'});
  }
  document.getElementById('width').addEventListener('change', event => { frame.width = event.target.value; });
  document.querySelectorAll('[data-preview]').forEach(button => button.addEventListener('click', () => frame.contentWindow.portfolioI18n.setLocale(button.dataset.preview, false)));
})();
