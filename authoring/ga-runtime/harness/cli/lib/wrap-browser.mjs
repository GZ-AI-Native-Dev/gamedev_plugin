// Serialized into the wrapper page. Keep browser-side dependencies in this function.
export function installWrap({ html, adapter, randomForSeed }) {
  const { frameSkip, frameMs, warmupFrames, maxSteps, actions, audio } = adapter;
  const epoch = Date.UTC(2020, 0, 1);
  const view = document.querySelector('iframe[data-ga-wrap]');
  const makeRandom = (0, eval)('(' + randomForSeed + ')');
  const copy = (value) => JSON.parse(JSON.stringify(value, (_, item) => {
    if (item === undefined || typeof item === 'function' || typeof item === 'symbol'
      || (typeof item === 'number' && !Number.isFinite(item))) {
      throw new Error('Adapter values must be finite JSON');
    }
    return item;
  }));
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const idOf = (move) => typeof move === 'string' ? move : move?.id;

  let frame, w, doc, clock, seed, history, score, reward, outcome, pointerActive, capture;
  let readers;
  const keys = new Set();
  const faults = new Set();
  const check = () => assert(!faults.size, 'ga wrap cannot replay: ' + [...faults].join('; '));

  function prepare() {
    const oldFrame = frame ?? view;
    frame = view.cloneNode();
    oldFrame.replaceWith(frame);
    const current = frame;
    w = frame.contentWindow;
    doc = w.document;
    doc.open();
    pointerActive = false;
    capture = null;
    faults.clear();
    keys.clear();
    w.addEventListener('error', (event) => {
      if (current !== frame) return;
      if (event.message) faults.add(event.message);
      else if (event.target?.src || event.target?.href) faults.add('asset failed to load: ' + (event.target.src || event.target.href));
    }, true);
    w.addEventListener('unhandledrejection', (event) => {
      if (current === frame) faults.add(String(event.reason));
    });
    doc.addEventListener('securitypolicyviolation', (event) => {
      if (current === frame) faults.add('blocked resource: ' + event.blockedURI);
    });

    const timers = new Map(), rafs = new Map();
    let now = 0, handle = 0;
    w.Math.random = makeRandom(seed);
    const NativeDate = w.Date;
    w.Date = new Proxy(NativeDate, {
      apply: () => new NativeDate(epoch + now).toString(),
      construct: (target, args, receiver) => Reflect.construct(target, args.length ? args : [epoch + now], receiver),
      get: (target, prop, receiver) => prop === 'now' ? () => Math.floor(epoch + now) : Reflect.get(target, prop, receiver),
    });
    Object.defineProperties(w.performance, {
      now: { value: () => now },
      timeOrigin: { value: epoch },
    });
    const schedule = (repeat) => (fn, delay, ...args) => {
      assert(typeof fn === 'function', 'String timer handlers are unsupported');
      const interval = Math.max(1, Number(delay) || 0);
      timers.set(++handle, { fn, args, due: now + interval, repeat, interval });
      return handle;
    };
    w.setTimeout = schedule(false);
    w.setInterval = schedule(true);
    w.clearTimeout = w.clearInterval = (id) => timers.delete(Number(id));
    w.requestAnimationFrame = (fn) => { rafs.set(++handle, fn); return handle; };
    w.cancelAnimationFrame = (id) => rafs.delete(Number(id));
    clock = () => {
      const end = now + frameMs;
      let count = 0;
      for (;;) {
        let next;
        for (const [id, timer] of timers) {
          if (timer.due <= end && (!next || timer.due < next[1].due)) next = [id, timer];
        }
        if (!next) break;
        assert(++count <= 10000, 'Timer callback budget exceeded in one frame');
        const [id, timer] = next;
        now = timer.due;
        if (timer.repeat) timer.due += timer.interval;
        else timers.delete(id);
        timer.fn.apply(w, timer.args);
      }
      now = end;
      for (const id of [...rafs.keys()]) {
        const fn = rafs.get(id);
        rafs.delete(id);
        fn?.call(w, now);
      }
      check();
    };

    function unsupported(name) {
      return () => {
        faults.add(name + ' is unsupported');
        check();
      };
    }
    function replace(object, name, value) {
      if (object && name in object) Object.defineProperty(object, name, { value, configurable: true });
    }
    for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'RTCPeerConnection',
      'webkitRTCPeerConnection', 'Worker', 'SharedWorker', 'BroadcastChannel', 'OffscreenCanvas',
      'requestIdleCallback', 'Audio', 'open']) {
      const fail = unsupported(name);
      replace(w, name, function () { return fail(); });
    }
    for (const name of ['localStorage', 'sessionStorage']) {
      const storage = new Map();
      replace(w, name, {
        get length() { return storage.size; },
        key: (index) => [...storage.keys()][index] ?? null,
        getItem: (key) => storage.get(String(key)) ?? null,
        setItem: (key, value) => { storage.set(String(key), String(value)); },
        removeItem: (key) => { storage.delete(String(key)); },
        clear: () => storage.clear(),
      });
    }
    for (const name of ['indexedDB', 'caches']) {
      if (name in w) Object.defineProperty(w, name, { get: unsupported(name), configurable: true });
    }
    for (const name of ['serviceWorker', 'mediaDevices', 'storage', 'geolocation', 'gpu']) {
      if (name in w.navigator) Object.defineProperty(w.navigator, name, { get: unsupported(name), configurable: true });
    }
    replace(w.navigator, 'sendBeacon', unsupported('sendBeacon'));
    replace(w.crypto, 'getRandomValues', unsupported('crypto.getRandomValues'));
    replace(w.crypto, 'randomUUID', unsupported('crypto.randomUUID'));
    Object.defineProperty(doc, 'cookie', { get: unsupported('cookies'), set: unsupported('cookies') });
    for (const name of ['AudioContext', 'webkitAudioContext', 'OfflineAudioContext', 'webkitOfflineAudioContext']) {
      replace(w, name, audio === 'disabled' ? undefined : function () { return unsupported('WebAudio')(); });
    }
    const getContext = w.HTMLCanvasElement.prototype.getContext;
    replace(w.HTMLCanvasElement.prototype, 'getContext', function (kind, ...args) {
      if (String(kind).toLowerCase() !== '2d') return unsupported('non-2D canvas (WebGL/WebGPU or shader clocks)')();
      return getContext.call(this, kind, ...args);
    });
    replace(w.HTMLCanvasElement.prototype, 'transferControlToOffscreen', unsupported('OffscreenCanvas'));
    replace(w.Element.prototype, 'animate', unsupported('Web Animations'));
    replace(w.Element.prototype, 'setPointerCapture', function (id) {
      if (id === 1 && pointerActive) capture = this;
    });
    replace(w.Element.prototype, 'hasPointerCapture', function (id) { return id === 1 && capture === this; });
    replace(w.Element.prototype, 'releasePointerCapture', function (id) {
      if (id === 1 && capture === this) capture = null;
    });
    const drawImage = w.CanvasRenderingContext2D.prototype.drawImage;
    replace(w.CanvasRenderingContext2D.prototype, 'drawImage', function (source, ...args) {
      if (source instanceof w.HTMLVideoElement || (source instanceof w.HTMLImageElement && !source.naturalWidth)) {
        return unsupported('video or image drawn before synchronous availability')();
      }
      return drawImage.call(this, source, ...args);
    });

    // Synchronous boot cannot wait for native document lifecycle delivery.
    for (const [target, type] of [[doc, 'DOMContentLoaded'], [w, 'load']]) {
      target.addEventListener(type, (event) => {
        if (event.isTrusted && (event.target === doc || event.target === w)) event.stopImmediatePropagation();
      }, true);
    }
    const nativeAdd = w.EventTarget.prototype.addEventListener;
    w.EventTarget.prototype.addEventListener = function (type, listener, ...args) {
      if (/^(?:animation|transition)(?:start|end|cancel|run|iteration)$/.test(type) && listener) {
        return unsupported('CSS animation or transition events')();
      }
      if (/^key(?:down|up|press)$/.test(type) && listener) {
        const source = String(typeof listener === 'object' ? listener.handleEvent : listener);
        if (source.length < 20000 && keys.size < 80) keys.add(source);
      }
      return nativeAdd.call(this, type, listener, ...args);
    };
    doc.write(html);
    doc.close();
    assert(w.__gaWrapParsed === true, 'Game boot did not finish synchronously');
    doc.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
    w.dispatchEvent(new w.Event('load'));
    for (let i = 0; i < warmupFrames; i++) clock();
    check();
    readers = Object.fromEntries(['state', 'score', 'done', 'win'].map((key) => {
      const read = adapter[key];
      if (!read) return [key, () => null];
      if (read.expression) return [key, w.eval('() => (' + read.expression + '\n)')];
      return [key, () => {
        const el = doc.querySelector(read.selector);
        if (read.attribute) return el?.getAttribute(read.attribute) ?? null;
        if (key === 'done' || key === 'win') return Boolean(el);
        assert(el, key + ' selector matched no element: ' + read.selector);
        if (key !== 'score') return el.textContent.trim();
        const direct = [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join('');
        const value = direct.trim() || el.textContent.trim();
        return /^-?\d[\d,]*(?:\.\d+)?$/.test(value) ? Number(value.replaceAll(',', '')) : NaN;
      }];
    }));
  }

  function readOutcome() {
    const terminal = readers.done();
    assert(!adapter.done || typeof terminal === 'boolean', 'Adapter done must return a boolean');
    if (terminal) {
      const won = readers.win();
      assert(!adapter.win || typeof won === 'boolean', 'Adapter win must return a boolean');
      return won ? 'won' : 'lost';
    }
    return history.length >= maxSteps ? 'horizon' : 'playing';
  }
  function readScore() {
    const value = adapter.score ? readers.score() : 0;
    assert(Number.isFinite(value), 'Adapter score must be a finite number');
    return value;
  }
  function state() {
    check();
    assert(doc.getAnimations().length === 0, 'Native CSS or Web Animations cannot advance on the wrap clock');
    assert(readScore() === score && readOutcome() === outcome, 'Game score or outcome advanced outside a wrap step');
    const sample = { score, reward, status: status(), outcome, turn: history.length };
    if (adapter.state) sample.state = copy(readers.state());
    if (adapter.canvas) {
      const source = doc.querySelector(adapter.canvas.selector);
      assert(source instanceof w.HTMLCanvasElement && source.width > 0 && source.height > 0, 'Canvas observation needs a nonempty canvas');
      const target = document.createElement('canvas');
      target.width = adapter.canvas.width;
      target.height = adapter.canvas.height;
      const ctx = target.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(source, 0, 0, target.width, target.height);
      sample.pixels = { width: target.width, height: target.height, data: target.toDataURL('image/png').split(',')[1] };
    }
    check();
    return sample;
  }

  function send(event) {
    const { type } = event;
    const declared = event.target === 'window' ? w : event.target === 'document' || !event.target
      ? doc : doc.querySelector(event.target);
    assert(declared, 'Action target matched no element: ' + event.target);
    const init = { bubbles: true, cancelable: true, composed: true };
    let delivered;
    if (type.startsWith('key')) {
      const aliases = { ' ': ['Space', 32], Enter: ['Enter', 13], Escape: ['Escape', 27],
        ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40] };
      const key = event.key;
      const [code, legacy] = aliases[key] ?? (/^[a-z]$/i.test(key) ? ['Key' + key.toUpperCase(), key.toUpperCase().charCodeAt(0)]
        : /^[0-9]$/.test(key) ? ['Digit' + key, key.charCodeAt(0)] : ['', 0]);
      delivered = new w.KeyboardEvent(type, { ...init, key, code: event.code ?? code });
      for (const name of ['which', 'keyCode']) Object.defineProperty(delivered, name, { value: event.keyCode ?? legacy });
    } else {
      assert(typeof declared.getBoundingClientRect === 'function', type + ' needs an element selector');
      const box = declared.getBoundingClientRect();
      assert(box.width > 0 && box.height > 0, 'Action target has no displayed area: ' + event.target);
      const clientX = box.left + (event.x ?? 0.5) * box.width;
      const clientY = box.top + (event.y ?? 0.5) * box.height;
      if (type.startsWith('touch')) {
        const touch = new w.Touch({ identifier: 1, target: declared, clientX, clientY,
          pageX: clientX + w.scrollX, pageY: clientY + w.scrollY });
        const touches = type === 'touchend' || type === 'touchcancel' ? [] : [touch];
        delivered = new w.TouchEvent(type, { ...init, touches, targetTouches: touches, changedTouches: [touch] });
      } else if (type.startsWith('pointer')) {
        if (type === 'pointerdown') pointerActive = true;
        delivered = new w.PointerEvent(type, { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true,
          clientX, clientY, buttons: pointerActive && type !== 'pointerup' && type !== 'pointercancel' ? 1 : 0 });
      } else {
        delivered = new w.MouseEvent(type, { ...init, clientX, clientY, buttons: type === 'mousedown' ? 1 : 0 });
      }
    }
    Object.defineProperty(delivered, 'timeStamp', { value: w.performance.now() });
    const target = type.startsWith('pointer') && type !== 'pointerdown' ? capture ?? declared : declared;
    target.dispatchEvent(delivered);
    if (type === 'pointerup' || type === 'pointercancel') {
      pointerActive = false;
      capture = null;
    }
    check();
  }

  function reset(nextSeed = 1) {
    assert(Number.isSafeInteger(nextSeed), 'Seed must be an integer');
    seed = nextSeed;
    history = [];
    reward = 0;
    prepare();
    score = readScore();
    outcome = readOutcome();
    return state();
  }
  function status() { check(); return outcome === 'horizon' ? 'lost' : outcome; }
  function step(move) {
    const action = actions.find(({ id }) => id === idOf(move));
    if (!action || status() !== 'playing') return false;
    for (let i = 0; i < frameSkip; i++) {
      for (const event of action.events) if (event.frame === i) send(event);
      clock();
    }
    history.push(action.id);
    const nextScore = readScore();
    reward = nextScore - score;
    assert(Number.isFinite(reward), 'Adapter reward overflow');
    score = nextScore;
    outcome = readOutcome();
    return true;
  }
  function restore(saved) {
    assert(Array.isArray(saved?.actions) && saved.actions.length <= maxSteps
      && saved.actions.every((id) => actions.some((action) => action.id === id)), 'Invalid replay snapshot');
    reset(saved.seed);
    for (const id of saved.actions) assert(step(id), 'Snapshot continues after a terminal step');
    return state();
  }

  window.__GA__ = Object.freeze({
    version: 1, reset, state, step, status, restore,
    legalActions: () => status() === 'playing' ? actions.map(({ events, ...action }) => ({ ...action })) : [],
    snapshot: () => ({ seed, actions: [...history] }),
    actionTags: () => [],
    progress: () => Number(status() === 'won'),
    phase: () => status(),
  });
  window.__gaWrapInspect = () => ({
    listeners: [...keys],
    canvases: [...doc.querySelectorAll('canvas')].map((el) => {
      const index = [...el.parentNode.children].filter((sibling) => sibling.tagName === 'CANVAS').indexOf(el);
      const selector = el.id ? '#' + CSS.escape(el.id) : 'canvas:nth-of-type(' + (index + 1) + ')';
      return { selector: doc.querySelectorAll(selector).length === 1 ? selector : null, width: el.width, height: el.height };
    }),
    scores: [...doc.querySelectorAll('[id], [class], output')].flatMap((el) => {
      const names = [el.id, ...el.classList].filter((name) => /score|point|total/i.test(name));
      const value = el.textContent.trim();
      return names.length && /\d/.test(value) && value.length <= 80 ? [{
        selector: el.id ? '#' + CSS.escape(el.id) : '.' + CSS.escape(names[0]), text: value,
      }] : [];
    }).slice(0, 20),
  });
  window.__GA_READY__ = false;
  try {
    reset(Number(new URLSearchParams(location.search).get('seed') ?? 1));
    window.__GA_READY__ = true;
  } catch (error) {
    faults.add(error.message);
    console.error(error.message);
  }
}
