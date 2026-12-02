'use strict';

// Dependency-free contract and runtime tests. Run: node --test tests/i18n.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('index.html');
const app = read('app.js');
const runtime = read('i18n.js');
const locales = ['en', 'de', 'zh-CN'];
const dictionaryContext = vm.createContext({ window: {} });
for (const locale of locales) {
  vm.runInContext(read(`locales/${locale}.js`), dictionaryContext, { filename: `locales/${locale}.js` });
}
const dictionaries = dictionaryContext.window.portfolioLocales;
const decode = text => text.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, entity => ({
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'"
}[entity]));

// A deliberately small DOM fixture for this buildless site's text/attribute bindings.
// Real layout, animation and browser behavior are checked separately in a browser.
function elementsFromMarkup(markup) {
  return [...markup.matchAll(/<([a-z][\w:-]*)\b([^>]*?)>/gi)].map(match => {
    const attributes = Object.fromEntries([...match[2].matchAll(/([\w:-]+)="([^"]*)"/g)]
      .map(attribute => [attribute[1], decode(attribute[2])]));
    const end = markup.indexOf(`</${match[1]}>`, match.index + match[0].length);
    let content = end < 0 ? '' : decode(markup.slice(match.index + match[0].length, end));
    const listeners = new Map();
    return {
      tagName: match[1].toLowerCase(),
      attributes,
      dataset: { locale: attributes['data-locale'] },
      getAttribute: name => attributes[name] ?? null,
      setAttribute: (name, value) => { attributes[name] = String(value); },
      get textContent() { return content; },
      set textContent(value) { content = String(value); },
      addEventListener: (type, callback) => listeners.set(type, callback),
      click: () => listeners.get('click')?.()
    };
  });
}

function boot({ saved = null, readFails = false, writeFails = false, browserLanguage = 'de' } = {}) {
  const elements = elementsFromMarkup(html);
  const storage = new Map(saved === null ? [] : [['portfolio.language', saved]]);
  const writes = [];
  const events = [];
  const scrolls = [];
  const title = elements.find(element => element.tagName === 'title');
  const document = {
    documentElement: { lang: 'en', style: { overflowAnchor: 'auto' } },
    querySelectorAll(selector) {
      const attribute = selector.match(/^\[([\w-]+)\]$/)?.[1];
      assert.ok(attribute, `Unexpected selector in runtime fixture: ${selector}`);
      return elements.filter(element => Object.hasOwn(element.attributes, attribute));
    },
    dispatchEvent(event) { events.push(event); },
    get title() { return title.textContent; }
  };
  const window = {
    portfolioLocales: dictionaries,
    scrollX: 7,
    scrollY: 1234,
    localStorage: {
      getItem(key) { if (readFails) throw new Error('Storage disabled'); return storage.get(key) ?? null; },
      setItem(key, value) {
        if (writeFails) throw new Error('Storage disabled');
        writes.push([key, value]); storage.set(key, value);
      }
    },
    scrollTo(position) {
      scrolls.push({ ...position });
      window.scrollX = position.left; window.scrollY = position.top;
    }
  };
  const context = vm.createContext({
    window, document, navigator: { language: browserLanguage },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } }
  });
  vm.runInContext(runtime, context, { filename: 'i18n.js' });
  return { api: window.portfolioI18n, window, document, elements, storage, writes, events, scrolls };
}

test('all three dictionaries contain exactly the same nonempty, plain-text keys', () => {
  const keys = Object.keys(dictionaries.en).sort();
  assert.ok(keys.length > 100, 'The full portfolio must be covered');
  for (const locale of locales) {
    assert.deepEqual(Object.keys(dictionaries[locale]).sort(), keys, `${locale}: key parity`);
    for (const [key, value] of Object.entries(dictionaries[locale])) {
      assert.equal(typeof value, 'string', `${locale}.${key}`);
      assert.ok(value.trim(), `${locale}.${key}: empty translation`);
      assert.doesNotMatch(value, /<\/?[a-z][^>]*>/i, `${locale}.${key}: translations must be text`);
    }
  }
});

test('HTML and JavaScript translation keys are complete and dictionaries have no orphan keys', () => {
  const used = new Set([...`${html}\n${app}`.matchAll(/data-i18n(?:-[\w-]+)?="([^"]+)"/g)].map(match => match[1]));
  for (const call of app.matchAll(/\bt\(([^)]*)\)/g)) {
    for (const literal of call[1].matchAll(/['"]([\w.-]+)['"]/g)) used.add(literal[1]);
    for (const template of call[1].matchAll(/`([^`]+)`/g)) {
      assert.equal(template[1], 'code.${name}.label', 'Update coverage for a new dynamic key family');
      for (const code of ['cpp', 'ml', 'quant']) used.add(`code.${code}.label`);
    }
  }
  for (const key of used) {
    for (const locale of locales) assert.ok(Object.hasOwn(dictionaries[locale], key), `${locale}: missing ${key}`);
  }
  assert.deepEqual([...used].sort(), Object.keys(dictionaries.en).sort());
});

test('English fallback markup agrees with its dictionary, including metadata and accessible labels', () => {
  let checked = 0;
  for (const element of elementsFromMarkup(html)) {
    for (const [binding, key] of Object.entries(element.attributes)) {
      if (!binding.startsWith('data-i18n')) continue;
      const attribute = binding === 'data-i18n' ? null : binding.slice('data-i18n-'.length);
      const actual = attribute ? element.getAttribute(attribute) : element.textContent;
      assert.equal(actual, dictionaries.en[key], `${key}: fallback mismatch`);
      checked++;
    }
  }
  assert.ok(checked > 100);
});

test('links, local assets, anchor targets and the required LinkedIn URL remain valid', () => {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
  const references = [...html.matchAll(/\b(?:href|src)="([^"]+)"/g)].map(match => match[1]);
  for (const reference of references) {
    if (reference.startsWith('#')) assert.ok(ids.has(reference.slice(1)), `Missing anchor: ${reference}`);
    else if (reference.startsWith('./')) assert.ok(fs.existsSync(path.join(root, reference)), `Missing asset: ${reference}`);
    else assert.doesNotThrow(() => new URL(reference), `Malformed URL: ${reference}`);
  }
  const linkedin = references.filter(reference => reference.includes('linkedin.com'));
  assert.ok(linkedin.length > 0);
  assert.ok(linkedin.every(reference => reference === 'https://www.linkedin.com/in/tongxin-zhang'));
  assert.ok(references.includes('https://github.com/CuZn6666'));
  assert.ok(references.includes('https://github.com/CuZn6666/Product-Integration-Studio'));
});

test('translations preserve names, technical facts and achievement metrics', () => {
  for (const locale of locales) {
    const dict = dictionaries[locale];
    assert.match(dict['meta.title'], /Tongxin Zhang/);
    assert.match(dict['experience.industry.title'], /Cinemo/);
    for (const term of ['Python', 'Linux', 'Apple CarPlay', 'Android Auto']) {
      assert.ok(dict['experience.industry.description'].includes(term), `${locale}: ${term}`);
    }
    for (const term of ['CNN', 'FGSM', 'PGD', 'Grad-CAM', '200×', 'Conv2D']) {
      assert.ok(dict['projects.ml.description'].includes(term), `${locale}: ${term}`);
    }
    assert.match(dict['awards.sdoi'], /19/);
    assert.equal(dict['projects.studio.title'], 'Product Integration Studio');
  }
  assert.match(html, /15K<span>\+<\/span>/);
  assert.match(html, /~50<span>%<\/span>/);
  assert.match(html, /NOIP/);
  assert.match(html, /SDOI/);
  assert.match(html, /\/ 2026/);
});

test('a first visit defaults to English regardless of browser language without writing a preference', () => {
  for (const browserLanguage of ['de', 'zh-CN']) {
    const state = boot({ browserLanguage });
    assert.equal(state.api.locale, 'en');
    assert.equal(state.document.documentElement.lang, 'en');
    assert.equal(state.document.title, dictionaries.en['meta.title']);
    assert.equal(state.writes.length, 0);
  }
});

test('saved preferences survive fresh initialization and unsupported stored values fall back to English', () => {
  for (const saved of locales) assert.equal(boot({ saved }).api.locale, saved);
  for (const saved of ['fr', 'CN', 'undefined', '', '__proto__']) assert.equal(boot({ saved }).api.locale, 'en');
  const first = boot();
  first.api.setLocale('zh-CN');
  assert.equal(boot({ saved: first.storage.get('portfolio.language') }).api.locale, 'zh-CN');
});

test('language buttons update text, metadata, active states and persist the choice in place', () => {
  const state = boot();
  const originalElements = state.elements.slice();
  for (const locale of ['de', 'zh-CN', 'en']) {
    state.elements.find(element => element.dataset.locale === locale).click();
    assert.equal(state.api.locale, locale);
    assert.equal(state.document.documentElement.lang, locale);
    assert.equal(state.document.title, dictionaries[locale]['meta.title']);
    assert.equal(state.elements.find(element => element.attributes.name === 'description').getAttribute('content'), dictionaries[locale]['meta.description']);
    assert.equal(state.elements.find(element => element.attributes['data-i18n'] === 'nav.about').textContent, dictionaries[locale]['nav.about']);
    assert.equal(state.storage.get('portfolio.language'), locale);
    for (const button of state.elements.filter(element => element.dataset.locale)) {
      assert.equal(button.getAttribute('aria-pressed'), String(button.dataset.locale === locale));
      assert.equal(button.getAttribute('title'), dictionaries[locale][`language.${button.dataset.locale}`]);
    }
    assert.ok(state.elements.every((element, index) => element === originalElements[index]));
    assert.equal(state.events.at(-1).type, 'localechange');
    assert.equal(state.events.at(-1).detail.locale, locale);
    assert.deepEqual(state.scrolls.at(-1), { left: 7, top: 1234, behavior: 'instant' });
    assert.equal(state.document.documentElement.style.overflowAnchor, 'auto');
  }
});

test('blocked storage does not prevent rendering or switching languages', () => {
  const state = boot({ readFails: true, writeFails: true });
  assert.equal(state.api.locale, 'en');
  assert.doesNotThrow(() => state.api.setLocale('de'));
  assert.equal(state.document.documentElement.lang, 'de');
  assert.equal(state.document.title, dictionaries.de['meta.title']);
});

test('invalid locale changes have no side effects and missing keys have safe fallbacks', () => {
  const state = boot({ saved: 'de' });
  const eventCount = state.events.length;
  const scrollCount = state.scrolls.length;
  for (const locale of ['fr', '__proto__', null, undefined]) state.api.setLocale(locale);
  assert.equal(state.api.locale, 'de');
  assert.equal(state.events.length, eventCount);
  assert.equal(state.scrolls.length, scrollCount);
  assert.equal(state.writes.length, 0);
  assert.equal(state.api.t('missing.translation'), 'missing.translation');
  dictionaries.en['test.fallback'] = 'English fallback';
  try { assert.equal(state.api.t('test.fallback'), 'English fallback'); }
  finally { delete dictionaries.en['test.fallback']; }
});
