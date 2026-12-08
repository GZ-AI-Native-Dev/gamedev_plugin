// Browser locale boot for a standalone package. Rules only emit stable message keys.
(() => {
  const requested = new URLSearchParams(location.search).get('lang');
  const lang = requested === 'zh-CN' ? 'zh-CN' : 'en';
  document.documentElement.lang = lang;

  window.GAI18n = fetch(new URL(`i18n/${lang}.json`, document.currentScript.src))
    .then((response) => {
      if (!response.ok) throw new Error(`Cannot load locale ${lang}: HTTP ${response.status}`);
      return response.json();
    })
    .then((table) => {
      function t(key, vars = {}) {
        if (!Object.hasOwn(table, key)) throw new Error(`Missing ${lang} translation: ${key}`);
        return table[key].replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`));
      }

      for (const element of document.querySelectorAll('[data-i18n]')) {
        element.textContent = t(element.dataset.i18n);
      }
      for (const element of document.querySelectorAll('[data-i18n-label]')) {
        element.setAttribute('aria-label', t(element.dataset.i18nLabel));
      }
      return t;
    });
})();
