# Cyber Snow portfolio

Live website: https://cuzn6666.github.io

A buildless HTML, CSS and JavaScript portfolio, served by GitHub Pages from the
root of `main`. No install or build step is required.

## Languages

The header offers **DE | EN | CN**. English is the first-visit default regardless
of browser language; explicit choices persist as `portfolio.language` in
`localStorage`. Disabled storage falls back to English on the next visit while
in-page switching still works.

- `locales/en.js`, `locales/de.js`, `locales/zh-CN.js`: separate flat locale dictionaries.
- `index.html`: English fallback content and `data-i18n` bindings.
- `i18n.js`: synchronous text/attribute updates, HTML language, metadata, active
  buttons, preference persistence and scroll restoration.
- `app.js`: localized menu, snow and code-example labels. Existing DOM nodes,
  selected code tab and animation state survive a language change. Snow canvas
  resizing ignores content-height changes.
- `styles.css`: existing Cyber Snow theme plus compact language controls,
  translated-text wrapping and Chinese system-font fallbacks.

Add a semantic key to all three dictionaries and bind it with `data-i18n` (plain
text), `data-i18n-aria-label`, `data-i18n-title` or `data-i18n-content`. Keep styled
fragments in their existing elements; translations never insert HTML. Dynamic
controls use `portfolioI18n.t()` and the `localechange` event. Preserve factual
claims, metrics, names and external links when editing translations.

## Checks

Run dependency-free unit/content checks with Node 18 or newer:

```sh
node --test tests/i18n.test.cjs
```

Serve the repository, then open the browser suite:

```sh
python3 -m http.server 8000
```

Visit `http://localhost:8000/tests/browser.html`. It checks all three locales at
1440, 1024, 768, 390 and 320px, including DOM/metadata translations, overflow,
menu and code-tab interactions, saved preferences, scroll coordinates, paused
snow pixels and running animations. It restores the prior language preference
and offers a viewport preview for visual inspection. The same test page can be
opened on GitHub Pages to test the actual deployed assets.

Before deployment, also visually inspect desktop and mobile layouts, keyboard
focus and reduced-motion behavior. There was no pre-existing test suite.

Push a reviewed commit to `main`, wait for the **pages build and deployment**
workflow to succeed, and verify https://cuzn6666.github.io in a browser.
