import assert from 'node:assert/strict';
import test from 'node:test';

test('Chinese launcher declares its language and sends one credential-free play event after iframe load', async (t) => {
  const fixtures = [
    { stats: null, expect: 0 },
    { stats: 'https://stats.example.org', expect: 1 },
    { stats: 'https://stats.example.org/unsafe-path', expect: 0 },
  ];
  for (const [index, { stats, expect }] of fixtures.entries()) {
    await t.test(String(stats), async (test) => {
      const nodes = new Map();
      function element() {
        const attributes = new Map();
        return Object.assign(new EventTarget(), {
          setAttribute(name, value) { attributes.set(name, value); },
          getAttribute(name) { return attributes.get(name); },
          append() {},
        });
      }
      let frame;
      const document = {
        documentElement: {},
        querySelector(key) {
          if (!nodes.has(key)) nodes.set(key, element());
          return nodes.get(key);
        },
        createElement: element,
        body: { append(value) { frame = value; } },
      };
      const globals = {
        document,
        location: new URL('https://hub.example.org/hub/play/pond/?lang=zh-CN'),
      };
      for (const [key, value] of Object.entries(globals)) {
        Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
        test.after(() => { delete globalThis[key]; });
      }
      const events = [];
      test.mock.method(globalThis, 'fetch', async (url, options) => {
        if (url === './launch.json') return Response.json({
          id: 'pond', entry: 'https://pond.play.example.net/game/index.html', titles: { en: 'Pond', 'zh-CN': '池塘' },
          locales: ['en', 'zh-CN'], defaultLocale: 'en', stats,
        });
        events.push({ url: url.href, options });
        throw new Error('stats service unavailable');
      });
      await import(`../../../gamehub/play.mjs?test=${index}`);
      assert.equal(document.documentElement.lang, 'zh-CN');
      assert.equal(document.querySelector('#language').getAttribute('aria-label'), '游戏语言');
      assert.equal(events.length, 0);
      assert.equal(frame.src, 'https://pond.play.example.net/game/index.html?lang=zh-CN');
      frame.dispatchEvent(new Event('load'));
      frame.dispatchEvent(new Event('load'));
      assert.equal(document.querySelector('#status').hidden, true);
      assert.equal(events.length, expect);
      if (expect) {
        assert.equal(events[0].url, 'https://stats.example.org/event');
        assert.equal(events[0].options.method, 'POST');
        assert.equal(events[0].options.credentials, 'omit');
        assert.deepEqual(JSON.parse(events[0].options.body), { game: 'pond', kind: 'play' });
      }
    });
  }
});
