class CDPClient {
  constructor() {
    this.attachedTabId = null;
  }
  async attach(tabId) {
    if (this.attachedTabId === tabId) return;
    if (this.attachedTabId !== null) {
      await this.detach();
    }
    await new Promise((resolve, reject) => {
      chrome.debugger.attach({ tabId }, "1.3", () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          this.attachedTabId = tabId;
          resolve();
        }
      });
    });
    await this.send("Accessibility.enable");
    await this.send("DOM.enable");
    await this.send("Page.enable");
    await this.send("Runtime.enable");
  }
  async detach() {
    if (this.attachedTabId === null) return;
    const tabId = this.attachedTabId;
    this.attachedTabId = null;
    await new Promise((resolve) => {
      chrome.debugger.detach({ tabId }, () => {
        resolve();
      });
    });
  }
  getAttachedTabId() {
    return this.attachedTabId;
  }
  async send(method, params) {
    if (this.attachedTabId === null) {
      throw new Error("Not attached to any tab. Run 'attach' first.");
    }
    return new Promise((resolve, reject) => {
      chrome.debugger.sendCommand(
        { tabId: this.attachedTabId },
        method,
        params ?? {},
        (result) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            resolve(result);
          }
        }
      );
    });
  }
  /**
   * Fetch the full Accessibility Tree for the attached tab.
   */
  async getFullAXTree() {
    const result = await this.send("Accessibility.getFullAXTree");
    return result.nodes;
  }
  /**
   * Fetch a partial AX tree rooted at a specific node.
   */
  async getPartialAXTree(nodeId, depth = 2) {
    try {
      const result = await this.send("Accessibility.getPartialAXTree", {
        nodeId,
        fetchRelatives: false
      });
      return result.nodes;
    } catch {
      const fullTree = await this.getFullAXTree();
      return fullTree;
    }
  }
  /**
   * Click an element by resolving its backendDOMNodeId to coordinates.
   */
  async clickByBackendNodeId(backendDOMNodeId) {
    const { object } = await this.send(
      "DOM.resolveNode",
      { backendNodeId: backendDOMNodeId }
    );
    await this.send("Runtime.callFunctionOn", {
      objectId: object.objectId,
      functionDeclaration: `function() { this.click(); }`,
      arguments: [],
      returnByValue: true
    });
  }
  /**
   * Click using mouse coordinates by getting the element's bounding box.
   */
  async clickByCoordinates(backendDOMNodeId) {
    const { object } = await this.send(
      "DOM.resolveNode",
      { backendNodeId: backendDOMNodeId }
    );
    const { result } = await this.send(
      "Runtime.callFunctionOn",
      {
        objectId: object.objectId,
        functionDeclaration: `function() {
          const rect = this.getBoundingClientRect();
          return JSON.stringify({ x: rect.x + rect.width/2, y: rect.y + rect.height/2 });
        }`,
        returnByValue: true
      }
    );
    const coords = JSON.parse(result.value);
    await this.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: coords.x,
      y: coords.y,
      button: "left",
      clickCount: 1
    });
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: coords.x,
      y: coords.y,
      button: "left",
      clickCount: 1
    });
  }
  /**
   * Type text into a focused element.
   */
  async typeText(text) {
    for (const char of text) {
      await this.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        text: char
      });
      await this.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        text: char
      });
    }
  }
  /**
   * Dispatch a single trusted key event pair to whatever element currently has
   * DOM focus. Produces real CDP-level events that React-driven SPAs respect
   * (event.isTrusted === true) — useful when an element's activation handler
   * listens for Enter rather than click. (#40)
   *
   * Down-event type matters: CDP's "keyDown" implies "this event will produce
   * text input" and Chrome can silently drop it for non-text-producing keys
   * (Enter, Escape, arrows, F-keys). Use "rawKeyDown" for those, and reserve
   * "keyDown" for printable characters where `text` carries the produced char.
   * (Matches Puppeteer/Playwright behavior.)
   *
   * `key` is the DOM key value ("Enter", "Escape", "Tab", "ArrowDown", "a", …).
   * `modifiers` is a CDP modifier bitmask: Alt=1, Ctrl=2, Meta=4, Shift=8.
   */
  /** Result of a key dispatch — `trusted: true` means the CDP path fired
   *  (event.isTrusted will be true on the page); `false` means the JS
   *  synthetic fallback was used (no focus shift, but isTrusted will be
   *  false on the page). */
  async dispatchKey(key, modifiers = 0) {
    const params = keyEventParams(key, modifiers);
    const isActive = await this.targetTabIsActive();
    if (isActive) {
      const downType = "text" in params ? "keyDown" : "rawKeyDown";
      await this.send("Input.dispatchKeyEvent", { type: downType, ...params });
      await this.send("Input.dispatchKeyEvent", { type: "keyUp", ...params });
      return { trusted: true };
    }
    const eventOpts = JSON.stringify({
      key: params.key,
      code: params.code ?? "",
      keyCode: params.windowsVirtualKeyCode ?? 0,
      which: params.windowsVirtualKeyCode ?? 0,
      bubbles: true,
      cancelable: true,
      composed: true
    });
    await this.send("Runtime.evaluate", {
      expression: `(() => {
        const target = document.activeElement || document.body;
        const opts = ${eventOpts};
        target.dispatchEvent(new KeyboardEvent("keydown", opts));
        target.dispatchEvent(new KeyboardEvent("keyup", opts));
      })()`,
      returnByValue: true
    });
    return { trusted: false };
  }
  /** Whether the currently-attached tab is the active (visible) tab in its
   *  window. Used to decide between the trusted CDP key-dispatch path and the
   *  untrusted JS synthetic fallback. (#40) */
  async targetTabIsActive() {
    if (this.attachedTabId === null) return false;
    return new Promise((resolve) => {
      chrome.tabs.get(this.attachedTabId, (tab) => {
        if (chrome.runtime.lastError || !tab) return resolve(false);
        resolve(tab.active === true);
      });
    });
  }
  /**
   * Focus an element by its backend node ID.
   */
  async focusByBackendNodeId(backendDOMNodeId) {
    const { object } = await this.send(
      "DOM.resolveNode",
      { backendNodeId: backendDOMNodeId }
    );
    await this.send("Runtime.callFunctionOn", {
      objectId: object.objectId,
      functionDeclaration: `function() { this.focus(); }`,
      returnByValue: true
    });
  }
  /**
   * Read the text content of an element.
   */
  async getTextContent(backendDOMNodeId) {
    const { object } = await this.send(
      "DOM.resolveNode",
      { backendNodeId: backendDOMNodeId }
    );
    const { result } = await this.send(
      "Runtime.callFunctionOn",
      {
        objectId: object.objectId,
        functionDeclaration: `function() { return this.textContent || this.value || ''; }`,
        returnByValue: true
      }
    );
    return result.value;
  }
  /**
   * Extract text content with link URLs inlined as markdown [text](url).
   * Uses a single CDP call to walk the DOM tree efficiently.
   */
  async getTextContentWithLinks(backendDOMNodeId) {
    const { object } = await this.send(
      "DOM.resolveNode",
      { backendNodeId: backendDOMNodeId }
    );
    const { result } = await this.send(
      "Runtime.callFunctionOn",
      {
        objectId: object.objectId,
        functionDeclaration: `function() {
          function walk(node) {
            var out = '';
            for (var i = 0; i < node.childNodes.length; i++) {
              var child = node.childNodes[i];
              if (child.nodeType === 3) {
                out += child.textContent;
              } else if (child.nodeType === 1) {
                if (child.tagName === 'A' && child.href) {
                  var text = (child.innerText || '').trim();
                  if (text) {
                    out += '[' + text + '](' + child.href + ')';
                  } else {
                    out += child.href;
                  }
                } else {
                  out += walk(child);
                }
              }
            }
            return out;
          }
          return walk(this);
        }`,
        returnByValue: true
      }
    );
    return result.value;
  }
  /**
   * Read the visible (rendered) text of an element using innerText.
   * Unlike textContent, innerText respects CSS visibility (display:none, etc.)
   * and returns only what the user would see on the rendered page.
   */
  async getInnerText(backendDOMNodeId) {
    const { object } = await this.send(
      "DOM.resolveNode",
      { backendNodeId: backendDOMNodeId }
    );
    const { result } = await this.send(
      "Runtime.callFunctionOn",
      {
        objectId: object.objectId,
        functionDeclaration: `function() { return this.innerText || this.value || ''; }`,
        returnByValue: true
      }
    );
    return result.value;
  }
  /**
   * Get useful DOM properties for an element (tag, href, src, id, class, outerHTML snippet).
   */
  async getElementProperties(backendDOMNodeId) {
    const { object } = await this.send(
      "DOM.resolveNode",
      { backendNodeId: backendDOMNodeId }
    );
    const { result } = await this.send(
      "Runtime.callFunctionOn",
      {
        objectId: object.objectId,
        functionDeclaration: `function() {
          var o = {};
          if (this.tagName) o.tag = this.tagName.toLowerCase();
          if (this.href) o.href = this.href;
          if (this.src) o.src = this.src;
          if (this.action) o.action = this.action;
          if (this.id) o.id = this.id;
          if (this.className && typeof this.className === 'string') o.class = this.className;
          if (this.type) o.type = this.type;
          if (this.name) o.name = this.name;
          if (this.placeholder) o.placeholder = this.placeholder;
          if (this.alt) o.alt = this.alt;
          if (this.title) o.title = this.title;
          if (this.target) o.target = this.target;
          if (this.rel) o.rel = this.rel;
          var html = this.outerHTML || '';
          if (html.length > 300) html = html.slice(0, 300) + '...';
          if (html) o.outerHTML = html;
          return o;
        }`,
        returnByValue: true
      }
    );
    return result.value;
  }
  /**
   * Get the current page URL.
   */
  async getPageUrl() {
    const { result } = await this.send(
      "Runtime.evaluate",
      {
        expression: "window.location.href",
        returnByValue: true
      }
    );
    return result.value;
  }
  /**
   * Get the page title.
   */
  async getPageTitle() {
    const { result } = await this.send(
      "Runtime.evaluate",
      {
        expression: "document.title",
        returnByValue: true
      }
    );
    return result.value;
  }
  /**
   * Navigate back in browser history. Returns the new URL, or null if no history.
   */
  async goBack() {
    const { currentIndex, entries } = await this.send("Page.getNavigationHistory");
    if (currentIndex <= 0) return null;
    await this.send("Page.navigateToHistoryEntry", {
      entryId: entries[currentIndex - 1].id
    });
    return entries[currentIndex - 1].url;
  }
  /**
   * Navigate forward in browser history. Returns the new URL, or null if no forward history.
   */
  async goForward() {
    const { currentIndex, entries } = await this.send("Page.getNavigationHistory");
    if (currentIndex >= entries.length - 1) return null;
    await this.send("Page.navigateToHistoryEntry", {
      entryId: entries[currentIndex + 1].id
    });
    return entries[currentIndex + 1].url;
  }
  /**
   * Capture a screenshot of the current tab.
   */
  async captureScreenshot(format = "png", quality) {
    const params = { format };
    if (format === "jpeg" && quality !== void 0) {
      params.quality = quality;
    }
    const { data } = await this.send("Page.captureScreenshot", params);
    return data;
  }
  /**
   * Select an option in a <select> element by value or visible text.
   */
  async selectOption(backendDOMNodeId, value) {
    const { object } = await this.send(
      "DOM.resolveNode",
      { backendNodeId: backendDOMNodeId }
    );
    const { result } = await this.send(
      "Runtime.callFunctionOn",
      {
        objectId: object.objectId,
        functionDeclaration: `function(val) {
          if (this.tagName !== 'SELECT') return 'Error: not a <select> element (got <' + this.tagName.toLowerCase() + '>)';
          // Try matching by value first
          for (var i = 0; i < this.options.length; i++) {
            if (this.options[i].value === val) {
              this.value = val;
              this.dispatchEvent(new Event('change', { bubbles: true }));
              this.dispatchEvent(new Event('input', { bubbles: true }));
              return 'Selected: ' + this.options[i].text + ' (value=' + val + ')';
            }
          }
          // Fallback: match by visible text (case-insensitive)
          var lower = val.toLowerCase();
          for (var i = 0; i < this.options.length; i++) {
            if (this.options[i].text.toLowerCase() === lower) {
              this.value = this.options[i].value;
              this.dispatchEvent(new Event('change', { bubbles: true }));
              this.dispatchEvent(new Event('input', { bubbles: true }));
              return 'Selected: ' + this.options[i].text + ' (value=' + this.options[i].value + ')';
            }
          }
          // List available options
          var opts = [];
          for (var i = 0; i < this.options.length; i++) {
            opts.push(this.options[i].text + ' [value=' + this.options[i].value + ']');
          }
          return 'Error: no option matching "' + val + '". Available: ' + opts.join(', ');
        }`,
        arguments: [{ value }],
        returnByValue: true
      }
    );
    return result.value;
  }
  /**
   * Get the frame tree to discover iframes.
   */
  async getFrameTree() {
    const result = await this.send("Page.getFrameTree");
    return result.frameTree;
  }
  /**
   * Fetch the full AX tree for a specific frame.
   */
  async getFrameAXTree(frameId) {
    try {
      const result = await this.send(
        "Accessibility.getFullAXTree",
        { frameId }
      );
      return result.nodes;
    } catch {
      return [];
    }
  }
  /**
   * Scroll the page (or an inner container) by viewport-height increments.
   *
   * If `fromBackendDOMNodeId` is provided, walks up the DOM tree from that node
   * looking for the nearest scrollable ancestor (overflow-y: auto/scroll AND
   * scrollHeight > clientHeight) and scrolls IT. This handles virtualized
   * lists (LinkedIn, Twitter, react-window, …) where the document itself isn't
   * the scroll container — without the walk-up, `scroll down` would scroll
   * `window` to no effect and never reveal off-screen rows. (#35)
   *
   * Falls back to `window` if no scrollable ancestor exists or
   * `fromBackendDOMNodeId` is not provided.
   */
  async scrollPage(direction, viewports = 1, fromBackendDOMNodeId) {
    const sign = direction === "down" ? 1 : -1;
    const fnSrc = `function(viewports, sign) {
      function findScrollable(start) {
        var el = start;
        while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement) {
          var style = window.getComputedStyle(el);
          var oy = style.overflowY;
          if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) return el;
          el = el.parentElement;
        }
        return null;
      }
      var container = (this && this.nodeType === 1) ? findScrollable(this) : null;
      if (container) {
        var vh = container.clientHeight;
        container.scrollBy({ top: sign * vh * viewports, behavior: 'instant' });
        return { scrollY: Math.round(container.scrollTop), scrollHeight: container.scrollHeight, viewportHeight: vh, container: 'inner' };
      }
      var wvh = window.innerHeight;
      window.scrollBy({ top: sign * wvh * viewports, behavior: 'instant' });
      return { scrollY: Math.round(window.scrollY), scrollHeight: document.documentElement.scrollHeight, viewportHeight: wvh, container: 'window' };
    }`;
    if (fromBackendDOMNodeId !== void 0) {
      const { object } = await this.send(
        "DOM.resolveNode",
        { backendNodeId: fromBackendDOMNodeId }
      );
      const { result: result2 } = await this.send(
        "Runtime.callFunctionOn",
        {
          objectId: object.objectId,
          functionDeclaration: fnSrc,
          arguments: [{ value: viewports }, { value: sign }],
          returnByValue: true
        }
      );
      return result2.value;
    }
    const { result } = await this.send(
      "Runtime.evaluate",
      {
        expression: `(${fnSrc}).call(window, ${viewports}, ${sign})`,
        returnByValue: true
      }
    );
    return result.value;
  }
  /**
   * Scroll a specific element into view by its backend DOM node ID.
   */
  async scrollIntoView(backendDOMNodeId) {
    const { object } = await this.send(
      "DOM.resolveNode",
      { backendNodeId: backendDOMNodeId }
    );
    await this.send("Runtime.callFunctionOn", {
      objectId: object.objectId,
      functionDeclaration: `function() { this.scrollIntoView({ block: 'center', inline: 'nearest' }); }`,
      returnByValue: true
    });
  }
  /**
   * Evaluate arbitrary JavaScript in the tab context.
   * Supports async/await (Promises are automatically awaited).
   *
   * Times out after `timeoutMs` (default 30s) to prevent a non-resolving
   * Promise from hanging the entire MCP call — Runtime.evaluate with
   * awaitPromise: true has no built-in cancellation, so the whole CDP
   * connection stalls until the parent client kills the request. (#38)
   */
  async evaluateJs(code, timeoutMs = 3e4) {
    const evalPromise = this.send(
      "Runtime.evaluate",
      {
        expression: code,
        returnByValue: true,
        awaitPromise: true
      }
    );
    let timer;
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        this.send("Runtime.terminateExecution", {}).catch(() => {
        });
        reject(new Error(`js evaluation timed out after ${timeoutMs}ms — the expression returned a Promise that never resolved (or hit a page-level deadlock). Try wrapping it in Promise.race with your own timeout, or use 'eval' for a sync expression.`));
      }, timeoutMs);
    });
    let resp;
    try {
      resp = await Promise.race([evalPromise, timeoutPromise]);
    } finally {
      if (timer !== void 0) clearTimeout(timer);
    }
    if (resp.exceptionDetails) {
      const msg = resp.exceptionDetails.exception?.description || resp.exceptionDetails.text || "Unknown error";
      throw new Error(msg);
    }
    return { value: resp.result.value, type: resp.result.type };
  }
  /**
   * Fetch AX trees for all frames (main + iframes) and merge them.
   * Iframe roots are injected as children of the node that owns them.
   */
  async getAllFrameAXTrees() {
    const mainNodes = await this.getFullAXTree();
    try {
      await this.send("Page.enable");
      const frameTree = await this.getFrameTree();
      const childFrames = collectChildFrames(frameTree);
      if (childFrames.length === 0) return mainNodes;
      for (const frame of childFrames) {
        const frameNodes = await this.getFrameAXTree(frame.id);
        if (frameNodes.length > 0) {
          const prefix = `frame_${frame.id}_`;
          for (const node of frameNodes) {
            node.nodeId = prefix + node.nodeId;
            if (node.childIds) {
              node.childIds = node.childIds.map((id) => prefix + id);
            }
          }
          mainNodes.push(...frameNodes);
        }
      }
      return mainNodes;
    } catch {
      return mainNodes;
    }
  }
}
function collectChildFrames(tree) {
  const frames = [];
  if (tree.childFrames) {
    for (const child of tree.childFrames) {
      frames.push(child.frame);
      frames.push(...collectChildFrames(child));
    }
  }
  return frames;
}
function keyEventParams(key, modifiers = 0) {
  const k = NAMED_KEYS[key];
  if (k) return { ...k, modifiers };
  if (key.length === 1) {
    const upper = key.toUpperCase();
    const code = /[A-Z]/.test(upper) ? `Key${upper}` : /[0-9]/.test(key) ? `Digit${key}` : void 0;
    return {
      key,
      code,
      text: key,
      windowsVirtualKeyCode: upper.charCodeAt(0),
      modifiers
    };
  }
  return { key, modifiers };
}
const NAMED_KEYS = {
  Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  Tab: { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, text: "	" },
  Space: { key: " ", code: "Space", windowsVirtualKeyCode: 32, text: " " },
  Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
  Backspace: { key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 },
  Delete: { key: "Delete", code: "Delete", windowsVirtualKeyCode: 46 },
  ArrowUp: { key: "ArrowUp", code: "ArrowUp", windowsVirtualKeyCode: 38 },
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 },
  Home: { key: "Home", code: "Home", windowsVirtualKeyCode: 36 },
  End: { key: "End", code: "End", windowsVirtualKeyCode: 35 },
  PageUp: { key: "PageUp", code: "PageUp", windowsVirtualKeyCode: 33 },
  PageDown: { key: "PageDown", code: "PageDown", windowsVirtualKeyCode: 34 },
  F1: { key: "F1", code: "F1", windowsVirtualKeyCode: 112 },
  F2: { key: "F2", code: "F2", windowsVirtualKeyCode: 113 },
  F3: { key: "F3", code: "F3", windowsVirtualKeyCode: 114 },
  F4: { key: "F4", code: "F4", windowsVirtualKeyCode: 115 },
  F5: { key: "F5", code: "F5", windowsVirtualKeyCode: 116 },
  F6: { key: "F6", code: "F6", windowsVirtualKeyCode: 117 },
  F7: { key: "F7", code: "F7", windowsVirtualKeyCode: 118 },
  F8: { key: "F8", code: "F8", windowsVirtualKeyCode: 119 },
  F9: { key: "F9", code: "F9", windowsVirtualKeyCode: 120 },
  F10: { key: "F10", code: "F10", windowsVirtualKeyCode: 121 },
  F11: { key: "F11", code: "F11", windowsVirtualKeyCode: 122 },
  F12: { key: "F12", code: "F12", windowsVirtualKeyCode: 123 }
};

const CONTAINER_ROLES = /* @__PURE__ */ new Set([
  "group",
  "navigation",
  "form",
  "search",
  "section",
  "main",
  "complementary",
  "banner",
  "contentinfo",
  "region",
  "article",
  "list",
  "listitem",
  "tree",
  "treeitem",
  "tablist",
  "tabpanel",
  "dialog",
  "menu",
  "menubar",
  "toolbar",
  "table",
  "row",
  "rowgroup",
  "grid",
  "document",
  "application",
  "figure",
  "feed",
  "log",
  "status",
  "timer",
  "alertdialog",
  "generic",
  "WebArea",
  "RootWebArea",
  "Iframe",
  "IframePresentational"
]);
const INTERACTIVE_ROLES = /* @__PURE__ */ new Set([
  "button",
  "link",
  "textbox",
  "checkbox",
  "radio",
  "combobox",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "switch",
  "tab",
  "slider",
  "spinbutton",
  "searchbox"
]);
const ROLE_ALIASES = {
  // Input elements
  "input": ["textbox", "searchbox", "combobox", "spinbutton"],
  "field": ["textbox", "searchbox", "combobox", "spinbutton"],
  "textarea": ["textbox"],
  "dropdown": ["combobox", "listbox"],
  "select": ["combobox", "listbox"],
  "password": ["textbox"],
  // Interactive
  "toggle": ["switch", "checkbox"],
  "check": ["checkbox", "switch"],
  "btn": ["button"],
  "anchor": ["link"],
  "href": ["link"],
  // Containers / landmarks
  "nav": ["navigation"],
  "sidebar": ["complementary"],
  "header": ["banner"],
  "footer": ["contentinfo"],
  "modal": ["dialog", "alertdialog"],
  "popup": ["dialog", "alertdialog"],
  "searchbar": ["searchbox", "search"],
  "image": ["img"],
  "pic": ["img"],
  "paragraph": ["paragraph"]
};

function generateNodeName(node) {
  const role = node.role?.value ?? "unknown";
  const name = node.name?.value ?? "";
  const description = node.description?.value ?? "";
  const sanitize = (text) => text.toLowerCase().replace(/[^a-z0-9\s_-]/g, "").trim().replace(/\s+/g, "_").slice(0, 40);
  const roleSuffix = {
    button: "_btn",
    link: "_link",
    textbox: "_input",
    checkbox: "_chk",
    radio: "_radio",
    combobox: "_select",
    menuitem: "_item",
    tab: "_tab",
    slider: "_slider",
    searchbox: "_search",
    switch: "_switch",
    img: "_img",
    image: "_img",
    heading: "_heading"
  };
  if (name) {
    const sanitized = sanitize(name);
    if (sanitized) {
      const suffix2 = roleSuffix[role] ?? "";
      return sanitized + suffix2;
    }
  }
  if (description) {
    const sanitized = sanitize(description);
    if (sanitized) {
      const suffix2 = roleSuffix[role] ?? "";
      return sanitized + suffix2;
    }
  }
  const suffix = roleSuffix[role] ?? "";
  return `${role}${suffix || "_" + node.nodeId}`;
}
function isContainerNode(node) {
  const role = node.role?.value ?? "";
  if (CONTAINER_ROLES.has(role)) return true;
  if (node.childIds && node.childIds.length > 0 && !INTERACTIVE_ROLES.has(role)) {
    return true;
  }
  return false;
}
function buildNodeMap(axNodes) {
  const map = /* @__PURE__ */ new Map();
  for (const node of axNodes) {
    map.set(node.nodeId, node);
  }
  return map;
}
function findRootNode(nodeMap) {
  for (const node of nodeMap.values()) {
    const role = node.role?.value ?? "";
    if (role === "RootWebArea" || role === "WebArea") {
      return node;
    }
  }
  const first = nodeMap.values().next();
  return first.done ? null : first.value;
}
function shouldFlattenNode(node) {
  if (node.ignored) return true;
  const role = node.role?.value ?? "";
  if (role === "none" || role === "Ignored") return true;
  const name = node.name?.value ?? "";
  if (role === "generic" && !name) return true;
  return false;
}
function getChildVFSNodes(parentId, nodeMap) {
  const results = [];
  const seenNames = /* @__PURE__ */ new Map();
  const visited = /* @__PURE__ */ new Set();
  collectChildren(parentId, nodeMap, results, seenNames, visited);
  return results;
}
function collectChildren(parentId, nodeMap, results, seenNames, visited) {
  if (visited.has(parentId)) return;
  visited.add(parentId);
  const parent = nodeMap.get(parentId);
  if (!parent || !parent.childIds) return;
  for (const childId of parent.childIds) {
    const child = nodeMap.get(childId);
    if (!child) continue;
    if (shouldFlattenNode(child)) {
      if (child.childIds && child.childIds.length > 0) {
        collectChildren(childId, nodeMap, results, seenNames, visited);
      }
      continue;
    }
    const vfsNode = axNodeToVFSNode(child);
    if (vfsNode) {
      deduplicateName(vfsNode, seenNames);
      results.push(vfsNode);
    }
  }
}
function axNodeToVFSNode(node) {
  const role = node.role?.value ?? "";
  if (role === "none" || role === "Ignored") return null;
  return {
    axNodeId: node.nodeId,
    backendDOMNodeId: node.backendDOMNodeId,
    name: generateNodeName(node),
    role,
    value: node.value?.value,
    isDirectory: isContainerNode(node)
  };
}
function deduplicateName(node, seenNames) {
  const baseName = node.name;
  const count = seenNames.get(baseName) ?? 0;
  if (count > 0) {
    node.name = `${baseName}_${count + 1}`;
  }
  seenNames.set(baseName, count + 1);
}
function findChildByName(parentId, name, nodeMap) {
  const children = getChildVFSNodes(parentId, nodeMap);
  return children.find((c) => c.name === name) ?? null;
}
function resolveByPath(startId, nameOrPath, nodeMap) {
  const segments = nameOrPath.split("/").filter(Boolean);
  if (segments.length === 0) return null;
  if (segments.length === 1) return findChildByName(startId, segments[0], nodeMap);
  let currentParentId = startId;
  let resolved = null;
  for (const segment of segments) {
    resolved = findChildByName(currentParentId, segment, nodeMap);
    if (!resolved) return null;
    currentParentId = resolved.axNodeId;
  }
  return resolved;
}

const cdp = new CDPClient();
let state = {
  path: [],
  // Start at browser root (~)
  axNodeIds: [],
  // No DOM context yet
  activeTabId: null,
  // No tab attached yet
  env: {
    SHELL: "/bin/domshell",
    TERM: "xterm-256color",
    PS1: "dom@shell:$PWD$ "
  }
};
let nodeMap = /* @__PURE__ */ new Map();
let treeStale = false;
let nodeMapTabId = null;
let commandHistory = [];
let bookmarks = {};
let scripts = {};
let groupMode = "shared";
let sessionGroupId = null;
let createdGroupIds = /* @__PURE__ */ new Set();
let createdTabIds = /* @__PURE__ */ new Set();
let sessionGroupDisrupted = false;
let groupSeq = 0;
let sessionGroupName = null;
let mcpSessionActive = false;
const sessions = /* @__PURE__ */ new Map();
let currentSessionId = "";
function saveSession(id) {
  const s = sessions.get(id);
  if (!s) return;
  s.state = state;
  s.groupMode = groupMode;
  s.sessionGroupId = sessionGroupId;
  s.sessionGroupName = sessionGroupName;
  s.sessionGroupDisrupted = sessionGroupDisrupted;
  s.commandHistory = commandHistory;
}
function currentSessionWindowId() {
  if (currentSessionId.startsWith("win:")) {
    const n = parseInt(currentSessionId.slice(4), 10);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}
async function loadSessionState(s) {
  try {
    const key = "domshell_session_" + s.id;
    const stored = await chrome.storage.local.get(key);
    const d = stored[key];
    if (!d || typeof d !== "object") return;
    if (Array.isArray(d.path) && getTabIdFromPath(d.path) === null) {
      s.state.path = d.path;
    }
    if (d.env && typeof d.env === "object") {
      s.state.env = { ...s.state.env, ...d.env };
    }
    if (Array.isArray(d.history)) {
      s.commandHistory = d.history.slice(-500);
    }
  } catch {
  }
}
async function swapToSession(id) {
  if (id === currentSessionId && sessions.has(id)) return;
  saveSession(currentSessionId);
  let s = sessions.get(id);
  if (!s) {
    s = {
      id,
      state: {
        path: [],
        axNodeIds: [],
        activeTabId: null,
        env: { SHELL: "/bin/domshell", TERM: "xterm-256color", PS1: "dom@shell:$PWD$ " }
      },
      groupMode: "shared",
      sessionGroupId: null,
      sessionGroupName: null,
      sessionGroupDisrupted: false,
      commandHistory: []
    };
    sessions.set(id, s);
    await loadSessionState(s);
  }
  state = s.state;
  groupMode = s.groupMode;
  sessionGroupId = s.sessionGroupId;
  sessionGroupName = s.sessionGroupName;
  sessionGroupDisrupted = s.sessionGroupDisrupted;
  commandHistory = s.commandHistory;
  currentSessionId = id;
  await resumeDomContext();
}
async function resumeDomContext() {
  const tabId = getTabIdFromPath(state.path);
  if (tabId === null) return;
  if (nodeMapTabId === tabId && nodeMap.size > 0) return;
  try {
    await cdpSwitchToTab(tabId);
  } catch {
    state.path = [];
    state.axNodeIds = [];
    return;
  }
  const domStart = getDomStartIndex(state.path);
  if (domStart < 0) return;
  const root = findRootNode(nodeMap);
  if (!root) return;
  const ids = [root.nodeId];
  let parentId = root.nodeId;
  let resolved = 0;
  for (const seg of state.path.slice(domStart)) {
    const child = findChildByName(parentId, seg, nodeMap);
    if (!child) break;
    ids.push(child.axNodeId);
    parentId = child.axNodeId;
    resolved++;
  }
  state.axNodeIds = ids;
  if (resolved < state.path.length - domStart) {
    state.path = state.path.slice(0, domStart + resolved);
  }
}
let agentLaneSeq = 0;
function currentLaneId() {
  return groupMode === "isolated" && sessionGroupId !== null ? String(sessionGroupId) : null;
}
async function createAgentLane(initialUrl, groupName, windowId) {
  const tempKey = `agent:pending:${++agentLaneSeq}`;
  await swapToSession(tempKey);
  groupMode = "shared";
  sessionGroupId = null;
  sessionGroupName = null;
  sessionGroupDisrupted = false;
  const args = [];
  if (initialUrl) args.push("--url", initialUrl);
  if (windowId !== void 0) args.push("--window", String(windowId));
  args.push(groupName ?? "agent");
  const groupNewResult = await groupNew(args);
  if (sessionGroupId === null) {
    return stripAnsi(groupNewResult).trim() || "groupNew returned without setting sessionGroupId";
  }
  const realKey = `agent:${sessionGroupId}`;
  const s = sessions.get(tempKey);
  if (s) {
    sessions.delete(tempKey);
    s.id = realKey;
    sessions.set(realKey, s);
    currentSessionId = realKey;
  }
  return null;
}
async function swapToAgentLane(groupIdStr) {
  const gid = parseInt(groupIdStr, 10);
  if (Number.isNaN(gid)) return false;
  try {
    await chrome.tabGroups.get(gid);
  } catch {
    return false;
  }
  const key = `agent:${gid}`;
  const existed = sessions.has(key);
  await swapToSession(key);
  if (!existed) {
    groupMode = "isolated";
    sessionGroupId = gid;
    sessionGroupDisrupted = false;
    try {
      const g = await chrome.tabGroups.get(gid);
      sessionGroupName = cleanGroupName(g.title);
    } catch {
      sessionGroupName = "agent";
    }
  }
  return true;
}
let textContentCache = /* @__PURE__ */ new Map();
async function getCachedInnerText(backendDOMNodeId) {
  const cached = textContentCache.get(backendDOMNodeId);
  if (cached !== void 0) return cached;
  try {
    const text = await cdp.getInnerText(backendDOMNodeId);
    textContentCache.set(backendDOMNodeId, text);
    return text;
  } catch {
    textContentCache.set(backendDOMNodeId, "");
    return "";
  }
}
function invalidateTreeCache() {
  nodeMap = /* @__PURE__ */ new Map();
  nodeMapTabId = null;
  textContentCache = /* @__PURE__ */ new Map();
}
let previousSnapshot = null;
function captureSnapshot() {
  const snap = /* @__PURE__ */ new Map();
  for (const [id, node] of nodeMap) {
    const vfsChildren = getChildVFSNodes(id, nodeMap);
    const name = generateNodeName(node);
    snap.set(id, {
      role: node.role || "unknown",
      name,
      value: node.name || node.value?.value || void 0,
      childCount: vfsChildren.length
    });
  }
  return snap;
}
const WRITE_NAVIGATE_COMMANDS = /* @__PURE__ */ new Set([
  "click",
  "type",
  "submit",
  "select",
  "navigate",
  "goto",
  "open",
  "back",
  "forward",
  "scroll"
]);
function persistState() {
  chrome.storage.local.set({
    // Global — shared across all sessions.
    domshell_bookmarks: bookmarks,
    domshell_scripts: scripts,
    domshell_group: {
      createdGroupIds: [...createdGroupIds],
      createdTabIds: [...createdTabIds]
    },
    // This session's durable state, keyed by session id (Sprint 03 increment 4).
    // The volatile AX snapshot is not persisted — it is re-derived on resume.
    ["domshell_session_" + currentSessionId]: {
      path: state.path,
      env: state.env,
      history: commandHistory.slice(-500)
    }
  });
}
function getTabIdFromPath(path) {
  if (path[0] === "tabs" && path.length >= 2) {
    const n = parseInt(path[1], 10);
    return isNaN(n) ? null : n;
  }
  if (path[0] === "windows" && path.length >= 3) {
    const n = parseInt(path[2], 10);
    return isNaN(n) ? null : n;
  }
  return null;
}
function getDomStartIndex(path) {
  if (path[0] === "tabs" && path.length >= 2) return 2;
  if (path[0] === "windows" && path.length >= 3) return 3;
  return -1;
}
function isInsideTab() {
  return getTabIdFromPath(state.path) !== null;
}
async function expandPathVariable(target) {
  if (target.startsWith("@")) {
    const slashIdx = target.indexOf("/");
    const name = slashIdx === -1 ? target.slice(1) : target.slice(1, slashIdx);
    const rest = slashIdx === -1 ? "" : target.slice(slashIdx);
    if (!name) throw new Error("bookmark: empty name after @");
    const saved = bookmarks[name];
    if (!saved) throw new Error(`bookmark: '@${name}' not found. Use 'bookmark' to list saved bookmarks.`);
    return "~/" + saved.join("/") + rest;
  }
  if (!target.includes("%here%")) return target;
  const winId = currentSessionWindowId();
  let win;
  try {
    win = winId !== null ? await chrome.windows.get(winId, { populate: true }) : await chrome.windows.getLastFocused({ populate: true });
  } catch {
    win = await chrome.windows.getLastFocused({ populate: true });
  }
  const activeTab = win.tabs?.find((t) => t.active);
  if (!activeTab?.id || !win.id) {
    throw new Error("No active tab found");
  }
  const expanded = `~/windows/${win.id}/${activeTab.id}`;
  return target.replace("%here%", expanded);
}
function ensureInsideTab() {
  if (!isInsideTab()) {
    throw new Error("This command requires a tab context. Use 'cd tabs/<id>' to enter a tab, or 'open <url>' to open one.");
  }
  if (!state.activeTabId || nodeMap.size === 0) {
    throw new Error("Tab context lost. Navigate to a tab with 'cd tabs/<id>'.");
  }
}
function getCurrentNodeId() {
  if (state.axNodeIds.length === 0) throw new Error("No DOM context. Navigate into a tab first.");
  return state.axNodeIds[state.axNodeIds.length - 1];
}
function getDomSegments() {
  const start = getDomStartIndex(state.path);
  if (start < 0) return [];
  return state.path.slice(start);
}
async function cdpSwitchToTab(tabId) {
  if (nodeMapTabId === tabId && nodeMap.size > 0) {
    const tab2 = await chrome.tabs.get(tabId);
    state.activeTabId = tabId;
    if (state.axNodeIds.length === 0) {
      const root2 = findRootNode(nodeMap);
      state.axNodeIds = root2 ? [root2.nodeId] : [];
    }
    let iframeCount2 = 0;
    for (const node of nodeMap.values()) {
      const r = node.role?.value ?? "";
      if (r === "Iframe" || r === "IframePresentational") iframeCount2++;
    }
    return { tab: tab2, nodeCount: nodeMap.size, iframeCount: iframeCount2 };
  }
  await cdp.attach(tabId);
  state.activeTabId = tabId;
  const axNodes = await cdp.getAllFrameAXTrees();
  nodeMap = buildNodeMap(axNodes);
  nodeMapTabId = tabId;
  textContentCache = /* @__PURE__ */ new Map();
  const root = findRootNode(nodeMap);
  state.axNodeIds = root ? [root.nodeId] : [];
  treeStale = false;
  const tab = await chrome.tabs.get(tabId);
  let iframeCount = 0;
  for (const node of nodeMap.values()) {
    const r = node.role?.value ?? "";
    if (r === "Iframe" || r === "IframePresentational") iframeCount++;
  }
  return { tab, nodeCount: nodeMap.size, iframeCount };
}
async function resolveTabTarget(target) {
  if (/^\d+$/.test(target)) {
    const tabId = parseInt(target, 10);
    try {
      return await chrome.tabs.get(tabId);
    } catch {
      throw new Error(`Tab ${tabId} not found. Use 'tabs' to list all tabs.`);
    }
  }
  const pattern = target.toLowerCase();
  const allWindows = await chrome.windows.getAll({ populate: true });
  for (const win of allWindows) {
    for (const t of win.tabs ?? []) {
      if (t.title?.toLowerCase().includes(pattern) || t.url?.toLowerCase().includes(pattern)) {
        return t;
      }
    }
  }
  throw new Error(`No tab matching '${target}'. Use 'tabs' to list all tabs.`);
}
let ws = null;
let wsToken = null;
let wsReconnectTimer = null;
let wsHeartbeatTimer = null;
let wsPort = 9876;
let wsEnabled = false;
let wsConnected = false;
function setWsStatus(status) {
  chrome.storage.local.set({ ws_status: status });
}
function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "");
}
function wsConnect() {
  if (!wsToken || !wsEnabled) return;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  setWsStatus("connecting");
  try {
    ws = new WebSocket(`ws://127.0.0.1:${wsPort}?token=${wsToken}`);
    ws.onopen = () => {
      wsConnected = true;
      setWsStatus("connected");
      startKeepaliveAlarm();
      console.log(`[DOMShell] WebSocket connected to MCP server — extension v${chrome.runtime.getManifest().version}`);
      ws?.send(JSON.stringify({
        type: "HELLO",
        version: chrome.runtime.getManifest().version,
        capabilities: ["grouping"]
      }));
      if (wsHeartbeatTimer) clearInterval(wsHeartbeatTimer);
      wsHeartbeatTimer = setInterval(() => {
        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "pong" }));
        }
      }, 2e4);
    };
    let bridgeMsgChain = Promise.resolve();
    const handleBridgeMessage = async (event) => {
      try {
        const msg = JSON.parse(typeof event.data === "string" ? event.data : "");
        const mcpSid = msg.sessionId ? `mcp:${msg.sessionId}` : "mcp";
        if (msg.type === "SESSION_START") {
          await runSerialized(async () => {
            await swapToSession(mcpSid);
            groupMode = "shared";
            sessionGroupId = null;
            sessionGroupName = null;
            sessionGroupDisrupted = false;
            mcpSessionActive = true;
          });
          return;
        }
        if (msg.type === "SESSION_END") {
          await runSerialized(async () => {
            await swapToSession(mcpSid);
            if (groupMode === "isolated") {
              await groupDetach();
            }
            mcpSessionActive = false;
          });
          return;
        }
        if (msg.type === "EXECUTE" && msg.command) {
          const { result, laneId } = await runSerialized(
            async () => {
              if (msg.groupId === "new") {
                const initialUrl = typeof msg.initialUrl === "string" ? msg.initialUrl : void 0;
                const groupName = typeof msg.groupName === "string" ? msg.groupName : void 0;
                const windowId = typeof msg.windowId === "number" ? msg.windowId : void 0;
                const mintError = await createAgentLane(initialUrl, groupName, windowId);
                if (mintError !== null) {
                  return {
                    result: `Error: lane mint failed at extension — ${mintError}`,
                    laneId: null
                  };
                }
              } else if (typeof msg.groupId === "string" && msg.groupId) {
                const ok = await swapToAgentLane(msg.groupId);
                if (!ok) {
                  return {
                    result: `Error: no lane '${msg.groupId}' — pass "new" for a fresh lane, or run 'group list' to see active ones.`,
                    laneId: null
                  };
                }
              } else {
                await swapToSession(mcpSid);
              }
              if (msg.allowedDomains && msg.allowedDomains.length > 0 && state.activeTabId) {
                try {
                  const url = await cdp.getPageUrl();
                  const hostname = new URL(url).hostname.toLowerCase();
                  const allowed = msg.allowedDomains.some(
                    (d) => hostname === d || hostname.endsWith("." + d)
                  );
                  if (!allowed) {
                    return {
                      result: `Error: Domain '${hostname}' is not in the allowed list: ${msg.allowedDomains.join(", ")}`,
                      laneId: currentLaneId()
                    };
                  }
                } catch {
                }
              }
              const out = stripAnsi(await executeCommand(msg.command));
              return { result: out, laneId: currentLaneId() };
            }
          );
          ws?.send(JSON.stringify({ type: "RESULT", id: msg.id, result, groupId: laneId }));
        }
      } catch {
      }
    };
    ws.onmessage = (event) => {
      bridgeMsgChain = bridgeMsgChain.then(() => handleBridgeMessage(event));
    };
    ws.onclose = () => {
      wsConnected = false;
      if (wsHeartbeatTimer) {
        clearInterval(wsHeartbeatTimer);
        wsHeartbeatTimer = null;
      }
      if (wsEnabled && wsToken && !wsReconnectTimer) {
        setWsStatus("disconnected");
        wsReconnectTimer = setTimeout(() => {
          wsReconnectTimer = null;
          wsConnect();
        }, 5e3);
      } else if (!wsEnabled) {
        stopKeepaliveAlarm();
        setWsStatus("disabled");
      }
    };
    ws.onerror = () => {
    };
  } catch {
    if (wsToken && !wsReconnectTimer) {
      wsReconnectTimer = setTimeout(() => {
        wsReconnectTimer = null;
        wsConnect();
      }, 5e3);
    }
  }
}
function wsDisconnect() {
  wsEnabled = false;
  wsConnected = false;
  if (wsReconnectTimer) {
    clearTimeout(wsReconnectTimer);
    wsReconnectTimer = null;
  }
  if (wsHeartbeatTimer) {
    clearInterval(wsHeartbeatTimer);
    wsHeartbeatTimer = null;
  }
  if (ws) {
    ws.close();
    ws = null;
  }
  stopKeepaliveAlarm();
  setWsStatus("disabled");
}
const KEEPALIVE_ALARM = "domshell-keepalive";
function startKeepaliveAlarm() {
  chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 0.4 });
}
function stopKeepaliveAlarm() {
  chrome.alarms.clear(KEEPALIVE_ALARM);
}
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== KEEPALIVE_ALARM) return;
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "pong" }));
  }
  if (wsEnabled && wsToken && (!ws || ws.readyState !== WebSocket.OPEN) && !wsReconnectTimer) {
    wsConnect();
  }
});
chrome.storage.local.get(["ws_enabled", "ws_token", "ws_port"], (result) => {
  wsEnabled = result.ws_enabled === true;
  wsToken = result.ws_token || null;
  wsPort = result.ws_port || 9876;
  if (wsEnabled && wsToken) {
    startKeepaliveAlarm();
    wsConnect();
  } else {
    stopKeepaliveAlarm();
    setWsStatus(wsEnabled ? "disconnected" : "disabled");
  }
});
chrome.storage.local.get(
  ["domshell_bookmarks", "domshell_scripts", "domshell_group"],
  (result) => {
    if (result.domshell_bookmarks && typeof result.domshell_bookmarks === "object") {
      bookmarks = result.domshell_bookmarks;
    }
    if (result.domshell_scripts && typeof result.domshell_scripts === "object") {
      scripts = result.domshell_scripts;
    }
    if (result.domshell_group && typeof result.domshell_group === "object") {
      const g = result.domshell_group;
      createdGroupIds = new Set(Array.isArray(g.createdGroupIds) ? g.createdGroupIds : []);
      createdTabIds = new Set(Array.isArray(g.createdTabIds) ? g.createdTabIds : []);
    }
  }
);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const enabledChanged = "ws_enabled" in changes;
  const tokenChanged = "ws_token" in changes;
  const portChanged = "ws_port" in changes;
  if (!enabledChanged && !tokenChanged && !portChanged) return;
  if (enabledChanged) wsEnabled = changes.ws_enabled.newValue === true;
  if (tokenChanged) wsToken = changes.ws_token.newValue || null;
  if (portChanged) wsPort = changes.ws_port.newValue || 9876;
  if (!wsEnabled) {
    wsConnected = false;
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    if (wsHeartbeatTimer) {
      clearInterval(wsHeartbeatTimer);
      wsHeartbeatTimer = null;
    }
    if (ws) {
      ws.close();
      ws = null;
    }
    setWsStatus("disabled");
    return;
  }
  if (wsToken) {
    if (ws) {
      ws.close();
      ws = null;
    }
    wsConnected = false;
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    wsConnect();
  }
});
chrome.debugger.onEvent.addListener((source, method) => {
  if (source.tabId !== state.activeTabId) return;
  if (method === "Page.frameNavigated" || method === "Page.loadEventFired" || method === "DOM.documentUpdated") {
    treeStale = true;
  }
});
chrome.tabGroups?.onRemoved?.addListener((group) => {
  createdGroupIds.delete(group.id);
  if (group.id === sessionGroupId) {
    sessionGroupDisrupted = true;
  }
});
chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true })?.catch(() => {
});
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "domshell") return;
  port.onMessage.addListener(async (msg) => {
    const sid = typeof msg.windowId === "number" ? `win:${msg.windowId}` : "panel";
    if (msg.type === "STDIN") {
      const { output, prompt } = await runSerialized(async () => {
        await swapToSession(sid);
        const output2 = await executeCommand(msg.input);
        return { output: output2, prompt: currentPrompt() };
      });
      port.postMessage({ type: "STDOUT", output, prompt });
    } else if (msg.type === "COMPLETE") {
      const matches = await runSerialized(async () => {
        await swapToSession(sid);
        return getCompletions(msg.partial, msg.command, msg.line);
      });
      port.postMessage({ type: "COMPLETE_RESPONSE", matches, partial: msg.partial });
    } else if (msg.type === "READY") {
      const { output, prompt } = await runSerialized(async () => {
        await swapToSession(sid);
        await maybeAutoAttach();
        return { output: formatWelcome(), prompt: currentPrompt() };
      });
      port.postMessage({ type: "STDOUT", output, prompt });
    }
  });
});
function formatWelcome() {
  const version = chrome.runtime.getManifest().version;
  const INTERIOR = 54;
  const visibleLen = 3 + "DOMShell v".length + version.length;
  const vPad = " ".repeat(Math.max(0, INTERIOR - visibleLen));
  return [
    "\x1B[36m╔══════════════════════════════════════════════════════╗\x1B[0m",
    `\x1B[36m║\x1B[0m   \x1B[1;33mDOMShell v${version}\x1B[0m${vPad}\x1B[36m║\x1B[0m`,
    "\x1B[36m║\x1B[0m   \x1B[37mThe browser is your filesystem.\x1B[0m                    \x1B[36m║\x1B[0m",
    "\x1B[36m║\x1B[0m   \x1B[90mhttps://github.com/apireno/DOMShell\x1B[0m                \x1B[36m║\x1B[0m",
    "\x1B[36m║\x1B[0m   \x1B[90mBuilt by Pireno | pireno.com\x1B[0m                       \x1B[36m║\x1B[0m",
    "\x1B[36m╚══════════════════════════════════════════════════════╝\x1B[0m",
    "",
    "\x1B[90mType 'help' to see available commands.\x1B[0m",
    "\x1B[90mType 'tabs' to see open browser tabs, then 'cd tabs/<id>' to enter one.\x1B[0m",
    ""
  ].join("\r\n");
}
function typePrefix(node) {
  if (node.isDirectory) {
    return "[d]";
  }
  if (INTERACTIVE_ROLES.has(node.role)) {
    return "[x]";
  }
  return "[-]";
}
function formatTextPreview(text, maxLen) {
  const cleaned = text.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  if (cleaned.length > maxLen) {
    return `  \x1B[90m"${cleaned.slice(0, maxLen)}..." (${cleaned.length})\x1B[0m`;
  }
  return `  \x1B[90m"${cleaned}"\x1B[0m`;
}
const COMMAND_HELP = {
  help: [
    "\x1B[1;36mhelp\x1B[0m — Show all available commands",
    "",
    "\x1B[33mUsage:\x1B[0m help"
  ].join("\r\n"),
  tabs: [
    "\x1B[1;36mtabs\x1B[0m — List all open browser tabs",
    "",
    "\x1B[33mUsage:\x1B[0m tabs",
    "",
    "Shows all tabs across all windows with their IDs, titles, and URLs.",
    "Use 'cd tabs/<id>' to switch to a specific tab.",
    "",
    "\x1B[33mEquivalent to:\x1B[0m ls ~/tabs/"
  ].join("\r\n"),
  windows: [
    "\x1B[1;36mwindows\x1B[0m — List all browser windows with their tabs",
    "",
    "\x1B[33mUsage:\x1B[0m windows",
    "",
    "Shows all Chrome windows with their tabs grouped underneath.",
    "Active tabs are marked with *, the current shell tab with *current.",
    "",
    "\x1B[33mEquivalent to:\x1B[0m ls ~/windows/"
  ].join("\r\n"),
  here: [
    "\x1B[1;36mhere\x1B[0m — Jump to the active tab in the focused window",
    "",
    "\x1B[33mUsage:\x1B[0m here",
    "",
    "Finds the active tab in the last focused Chrome window and enters it.",
    "Equivalent to finding the focused tab's ID and running 'cd tabs/<id>'.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  here                 Enter whatever tab you're currently looking at",
    "  here                 (again) Prints 'Already in tab ...' if unchanged"
  ].join("\r\n"),
  refresh: [
    "\x1B[1;36mrefresh\x1B[0m — Re-fetch the Accessibility Tree",
    "",
    "\x1B[33mUsage:\x1B[0m refresh",
    "",
    "Re-fetches the full AX tree (including iframes) and resets to DOM root.",
    "Use after page navigation or DOM mutations."
  ].join("\r\n"),
  ls: [
    "\x1B[1;36mls\x1B[0m — List children of the current node, or of a named subtree",
    "",
    "\x1B[33mUsage:\x1B[0m ls [options] [path]",
    "",
    "Without a path, lists children of the cursor. With a path (single name or",
    "slash-separated), peeks into that subtree without moving the cursor.",
    "",
    "\x1B[33mOptions:\x1B[0m",
    "  \x1B[32m-l, --long\x1B[0m      Long format: type prefix, role, and name",
    "  \x1B[32m--meta\x1B[0m          Include DOM properties (href, src, id, tag) per element",
    "  \x1B[32m--text\x1B[0m          Show visible text preview per element (uses innerText)",
    "  \x1B[32m--textlen N\x1B[0m     Max chars for text preview (default: 80)",
    "  \x1B[32m-r, --recursive\x1B[0m Show nested children (one level deep)",
    "  \x1B[32m-n N\x1B[0m            Limit output to first N entries",
    "  \x1B[32m--offset N\x1B[0m      Skip first N entries (for pagination)",
    "  \x1B[32m--type ROLE\x1B[0m     Filter by AX role (e.g. --type button)",
    "  \x1B[32m--count\x1B[0m         Show count of children only",
    "  \x1B[32m--after NAME\x1B[0m    Show only children after the named element",
    "  \x1B[32m--before NAME\x1B[0m   Show only children before the named element",
    "",
    "\x1B[33mType Prefixes (in long format):\x1B[0m",
    "  [d]  Directory (container node, cd-able)",
    "  [x]  Interactive (clickable: button, link, input, etc.)",
    "  [-]  Static (read-only: heading, image, text, etc.)",
    "",
    "\x1B[33mColor Legend:\x1B[0m",
    "  \x1B[1;34m■ Blue\x1B[0m     Directories   \x1B[1;32m■ Green\x1B[0m   Buttons",
    "  \x1B[1;35m■ Magenta\x1B[0m  Links         \x1B[1;33m■ Yellow\x1B[0m  Inputs/search",
    "  \x1B[1;36m■ Cyan\x1B[0m     Checkboxes    \x1B[37m■ White\x1B[0m   Other",
    "",
    "At browser level (~), ls shows windows/ and tabs/ directories.",
    "Inside a tab, ls shows the DOM's Accessibility Tree children."
  ].join("\r\n"),
  cd: [
    "\x1B[1;36mcd\x1B[0m — Change directory (unified browser + DOM hierarchy)",
    "",
    "\x1B[33mUsage:\x1B[0m cd [path]",
    "",
    "\x1B[33mSpecial paths:\x1B[0m",
    "  cd ~ or cd /       Go to browser root (windows/tabs level)",
    "",
    "\x1B[33mBrowser paths:\x1B[0m",
    "  cd tabs            Enter the tabs listing",
    "  cd tabs/123        Enter tab 123 (transparent CDP attach)",
    "  cd tabs/github     Switch to first tab matching 'github'",
    "  cd windows         Enter the windows listing",
    "  cd windows/1       Enter window 1's tab listing",
    "",
    "\x1B[33mDOM paths (inside a tab):\x1B[0m",
    "  cd navigation      Enter the 'navigation' container",
    "  cd ..               Go up one level (from DOM root exits to browser level)",
    "  cd main/form       Multi-level path",
    "  cd ../sidebar      Go up then into 'sidebar'",
    "",
    "\x1B[33mPath variables:\x1B[0m",
    "  %here%             Expands to the focused tab (via its window path)",
    "  cd %here%          Enter the active tab",
    "  cd %here%/..       Go to the window containing the active tab",
    "  cd %here%/main     Enter the active tab and cd into main"
  ].join("\r\n"),
  pwd: [
    "\x1B[1;36mpwd\x1B[0m — Print working directory (unified path)",
    "",
    "\x1B[33mUsage:\x1B[0m pwd",
    "",
    "Shows the full path from browser root, e.g. ~/tabs/123/main/form"
  ].join("\r\n"),
  cat: [
    "\x1B[1;36mcat\x1B[0m — Read full metadata for a node (AX + DOM properties)",
    "",
    "\x1B[33mUsage:\x1B[0m cat <name>",
    "",
    "Shows AX info (role, type, value) plus real DOM properties:",
    "  tag, href/URL, src, action, id, class, alt, title, placeholder,",
    "  target, name, text content (textContent), visible text (innerText),",
    "  and an outer HTML snippet.",
    "",
    "Accepts a name or relative path (e.g. cat main/article/link_name).",
    "",
    "Use 'cd ..' to navigate to a parent element if you need",
    "its properties (e.g. navigate up from a span to its <a> for href).",
    "",
    "Requires a tab context (cd into a tab first)."
  ].join("\r\n"),
  text: [
    "\x1B[1;36mtext\x1B[0m — Bulk extract text content from a node and its descendants",
    "",
    "\x1B[33mUsage:\x1B[0m text [name] [-n N]",
    "",
    "\x1B[33mArguments:\x1B[0m",
    "  name         Extract text from a specific child or path (default: current directory)",
    "  -n N         Limit output to first N characters",
    "",
    "Accepts a name or relative path (e.g. text main/article/paragraph).",
    "",
    "Uses the DOM's textContent property, which returns all descendant text",
    "in a single call. Much faster than calling 'cat' on each element.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  text                    All text from current directory",
    "  text main               All text from the 'main' child",
    "  text article -n 2000    First 2000 chars from 'article'"
  ].join("\r\n"),
  click: [
    "\x1B[1;36mclick\x1B[0m — Click an element",
    "",
    "\x1B[33mUsage:\x1B[0m click <name>",
    "",
    "Accepts a name or relative path (e.g. click form/submit_btn).",
    "Resolves the node to a DOM element and triggers a click.",
    "Falls back to coordinate-based click if JS click fails."
  ].join("\r\n"),
  focus: [
    "\x1B[1;36mfocus\x1B[0m — Focus an input element",
    "",
    "\x1B[33mUsage:\x1B[0m focus <name>",
    "",
    "Accepts a name or relative path (e.g. focus form/search_input).",
    "Focuses the DOM element. Use before 'type' to direct keyboard input."
  ].join("\r\n"),
  scroll: [
    "\x1B[1;36mscroll\x1B[0m — Scroll the page or an inner container, or bring an element into view",
    "",
    "\x1B[33mUsage:\x1B[0m scroll [down|up] [N] [--window] | scroll <element_name>",
    "",
    "\x1B[33mModes:\x1B[0m",
    "  \x1B[32mscroll down\x1B[0m             Scroll by 1 viewport height (inner container if cursor is inside one)",
    "  \x1B[32mscroll up\x1B[0m               Scroll up by 1 viewport height",
    "  \x1B[32mscroll down 3\x1B[0m           Scroll down by 3 viewport heights",
    "  \x1B[32mscroll down --window\x1B[0m    Force document scroll (skip the inner-container walk-up)",
    "  \x1B[32mscroll element_name\x1B[0m     Scroll a specific element into center of viewport",
    "",
    "By default, walks up from the cursor to find the nearest scrollable ancestor",
    "(virtualized lists, side panes, …) and scrolls IT. Falls back to window if none.",
    "Output marks `(inner container)` when an inner element was scrolled.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  scroll down                    See more content below the fold",
    "  scroll see_also_heading        Jump to a specific section",
    "  find --type heading → scroll target_heading → text"
  ].join("\r\n"),
  js: [
    "\x1B[1;36mjs\x1B[0m — Execute JavaScript in the tab context",
    "",
    "\x1B[33mUsage:\x1B[0m js <expression>",
    "",
    "Evaluates arbitrary JavaScript in the current tab and returns the result.",
    "Supports async/await (Promises are automatically awaited).",
    "Results are JSON-serialized. Large results are truncated at 10000 chars.",
    "Times out after 30s if the expression returns a non-resolving Promise.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  js document.title",
    "  js document.querySelectorAll('a').length",
    "  js [...document.querySelectorAll('h2')].map(h => h.textContent)",
    "  js document.querySelector('.score').innerText",
    "  js fetch('/api/data').then(r => r.json())"
  ].join("\r\n"),
  key: [
    "\x1B[1;36mkey\x1B[0m — Dispatch a keyboard event to the focused element",
    "",
    "\x1B[33mUsage:\x1B[0m key <KeyName> [--modifiers ctrl,shift,alt,meta] [--activate]",
    "",
    "Sends a keyDown+keyUp pair to the element with DOM focus. Pairs with",
    "`focus <name>` for SPAs that listen for Enter/Escape/arrow keys.",
    "",
    "\x1B[33mTrust:\x1B[0m two paths, picked automatically based on tab state.",
    "  - Target tab is already the active tab in its window → trusted CDP",
    "    dispatch (event.isTrusted === true). For SPAs that gate activation",
    "    on isTrusted (LinkedIn, etc.).",
    "  - Target tab is in the background → synthetic JS dispatch on",
    "    document.activeElement (event.isTrusted === false, no focus shift).",
    "    Handlers that don't check isTrusted (the majority) still fire.",
    "",
    "\x1B[33m--activate\x1B[0m — explicit opt-in for trusted dispatch when the target tab",
    "  is in the background. Briefly makes it the active tab, dispatches the",
    "  key, then restores the previously-active tab. Visible flicker; required",
    "  for isTrusted-checking SPAs when the agent can't ask the human to click",
    "  on the tab first.",
    "",
    "The reply tells you which path was used.",
    "",
    "\x1B[33mCommon keys:\x1B[0m",
    "  Enter Escape Tab Backspace Delete Space",
    "  ArrowUp ArrowDown ArrowLeft ArrowRight",
    "  Home End PageUp PageDown",
    "  F1..F12",
    "  Single chars: a, A, 1, ! (use --modifiers for ctrl/shift combos)",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  focus search_input → type 'cats' → key Enter",
    "  focus conversation_row_7 → key Enter         # activate LinkedIn-style row",
    "  key Escape                                       # dismiss a modal",
    "  key s --modifiers ctrl                           # Ctrl+S on the focused doc",
    "  key Enter --modifiers meta                       # Cmd+Enter on macOS"
  ].join("\r\n"),
  back: [
    "\x1B[1;36mback\x1B[0m — Navigate back in browser history",
    "",
    "\x1B[33mUsage:\x1B[0m back",
    "",
    "Goes to the previous page in the tab's browser history.",
    "Equivalent to clicking the browser back button.",
    "Automatically refreshes the AX tree after navigation.",
    "",
    "\x1B[33mExample:\x1B[0m",
    "  open wikipedia.org/wiki/AI → navigate to ML → back (returns to AI)"
  ].join("\r\n"),
  forward: [
    "\x1B[1;36mforward\x1B[0m — Navigate forward in browser history",
    "",
    "\x1B[33mUsage:\x1B[0m forward",
    "",
    "Goes to the next page in the tab's browser history.",
    "Only works after a 'back' command."
  ].join("\r\n"),
  close: [
    "\x1B[1;36mclose\x1B[0m — Close a tab",
    "",
    "\x1B[33mUsage:\x1B[0m close [tab-id]",
    "",
    "Closes the current tab (no args) or a specific tab by ID.",
    "After closing, returns to the browser root.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  close           Close the current tab",
    "  close 12345     Close tab with ID 12345"
  ].join("\r\n"),
  screenshot: [
    "\x1B[1;36mscreenshot\x1B[0m — Capture a screenshot of the current tab",
    "",
    "\x1B[33mUsage:\x1B[0m screenshot",
    "",
    "Captures a PNG screenshot of the visible tab content.",
    "Returns the image for visual inspection.",
    "Useful for understanding page layout on unfamiliar sites."
  ].join("\r\n"),
  select: [
    "\x1B[1;36mselect\x1B[0m — Select an option from a <select> dropdown",
    "",
    "\x1B[33mUsage:\x1B[0m select <name> <value>",
    "",
    "Selects an option from a dropdown by value or visible text.",
    "Matches by value attribute first, then by option text (case-insensitive).",
    "Dispatches change and input events to trigger form updates.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  select language_select en           Select by value",
    "  select country_dropdown United States   Select by text"
  ].join("\r\n"),
  wait: [
    "\x1B[1;36mwait\x1B[0m — Wait for an element to appear in the AX tree",
    "",
    "\x1B[33mUsage:\x1B[0m wait <pattern> [--type role] [--timeout N]",
    "",
    "Polls the AX tree until an element matching the pattern appears.",
    "Default timeout: 5 seconds. Maximum: 30 seconds.",
    "Useful after clicks or navigation that trigger async content loading.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  wait results                        Wait for 'results' to appear",
    "  wait submit_btn --type button        Wait for a specific button",
    "  wait loading --timeout 10            Wait up to 10 seconds"
  ].join("\r\n"),
  type: [
    "\x1B[1;36mtype\x1B[0m — Type text into the focused element",
    "",
    "\x1B[33mUsage:\x1B[0m type <text>",
    "",
    "Dispatches key events character by character.",
    "Use 'focus' first to target an input.",
    "",
    "\x1B[33mExample:\x1B[0m",
    "  focus search_search",
    "  type hello world"
  ].join("\r\n"),
  submit: [
    "\x1B[1;36msubmit\x1B[0m — Atomic form submission (focus + clear + type + submit)",
    "",
    "\x1B[33mUsage:\x1B[0m submit <input_name> <value> [--submit button_name]",
    "",
    "Accepts names or relative paths for input and button.",
    "Focuses the input, clears existing value, types the new value,",
    "then either clicks the submit button or presses Enter.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  submit search_input machine learning",
    "  submit search_input machine learning --submit search_btn"
  ].join("\r\n"),
  extract_links: [
    "\x1B[1;36mextract_links\x1B[0m — Extract all links as [text](url) format",
    "",
    "\x1B[33mUsage:\x1B[0m extract_links [element_name] [-n limit]",
    "",
    "Accepts a name or relative path (e.g. extract_links main/sidebar).",
    "Recursively finds all link elements and returns their",
    "display text and URLs in markdown link format.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  extract_links              All links under current directory",
    "  extract_links main -n 20   First 20 links in main section"
  ].join("\r\n"),
  extract_table: [
    "\x1B[1;36mextract_table\x1B[0m — Extract table as markdown or CSV",
    "",
    "\x1B[33mUsage:\x1B[0m extract_table <table_name> [--format markdown|csv] [-n limit]",
    "",
    "Accepts a name or relative path (e.g. extract_table main/table_1234).",
    "Reads all rows and cells of a table element and returns",
    "structured output. First row is treated as the header.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  extract_table table_1234",
    "  extract_table table_1234 --format csv",
    "  extract_table table_1234 -n 10"
  ].join("\r\n"),
  grep: [
    "\x1B[1;36mgrep\x1B[0m — Search children for matching names (section discovery tool)",
    "",
    "\x1B[33mUsage:\x1B[0m grep [options] <pattern>",
    "",
    "\x1B[33mOptions:\x1B[0m",
    "  \x1B[32m-r, --recursive\x1B[0m  Search all descendants recursively (recommended)",
    "  \x1B[32m--content\x1B[0m        Also match against visible text content (slower)",
    "  \x1B[32m-n N\x1B[0m             Limit results to first N matches",
    "",
    "Matches against name, role, and value. Case-insensitive.",
    "Use --content to also match against the element's displayed text.",
    "",
    "\x1B[33mWorkflow chains (grep → cd → extract):\x1B[0m",
    "  grep -r article   →  cd article/      →  text",
    "  grep -r references →  cd references/  →  find --type link --meta",
    "  grep -r table     →  extract_table table_1234",
    "  grep -r heading   →  cd target_section/ →  text",
    "",
    "grep tells you WHERE things are. cd + text/find gets the content.",
    "",
    "\x1B[33mPipe support:\x1B[0m",
    "  find --type link --meta | grep login     Filter find results",
    "  ls --text | grep keyword                 Filter ls output",
    "  text | grep pattern                      Search within text output"
  ].join("\r\n"),
  find: [
    "\x1B[1;36mfind\x1B[0m — Deep recursive search with full paths",
    "",
    "\x1B[33mUsage:\x1B[0m find [options] <pattern>",
    "",
    "\x1B[33mOptions:\x1B[0m",
    "  \x1B[32m--type ROLE\x1B[0m   Filter by AX role (e.g. --type combobox)",
    "  \x1B[32m--meta\x1B[0m        Include DOM properties (href, src, id, tag) per result",
    "  \x1B[32m--text\x1B[0m        Show visible text preview per result (uses innerText)",
    "  \x1B[32m--textlen N\x1B[0m   Max chars for text preview (default: 80)",
    "  \x1B[32m--content\x1B[0m     Also match against visible text content (slower)",
    "  \x1B[32m-n N\x1B[0m          Limit to first N results",
    "",
    "Searches the entire tree from CWD down. Shows the full path.",
    "Use --meta with --type link to find all URLs on a page.",
    "Use --content to find elements by their displayed text (e.g. find 'see also' --content).",
    "",
    "When --text is used with a pattern, also matches against visible text content.",
    "  find --type link --text login --meta    Find links with 'login' text + show hrefs"
  ].join("\r\n"),
  tree: [
    "\x1B[1;36mtree\x1B[0m — Show a tree view of the current node",
    "",
    "\x1B[33mUsage:\x1B[0m tree [depth]",
    "",
    "\x1B[33mArguments:\x1B[0m",
    "  depth    Max depth to display (default: 2)"
  ].join("\r\n"),
  group: [
    "\x1B[1;36mgroup\x1B[0m — Tab-group session isolation (PRD-001)",
    "",
    "\x1B[33mUsage:\x1B[0m group [new|attach|detach|close|list]",
    "",
    "\x1B[33mSubcommands:\x1B[0m",
    "  \x1B[32mgroup\x1B[0m                Show the current grouping mode and group",
    "  \x1B[32mgroup new [name]\x1B[0m     Create an isolated tab group and work inside it",
    "                        \x1B[90m--url <url> loads a page; --window <id> pins it to a\x1B[0m",
    "                        \x1B[90mnormal window (run 'windows' to find a [normal] one)\x1B[0m",
    "  \x1B[32mgroup attach <id>\x1B[0m    Bind to an existing DOMShell-created group",
    "  \x1B[32mgroup detach\x1B[0m         Leave the group; return to shared mode",
    "  \x1B[32mgroup close [id]\x1B[0m     Close a group's DOMShell tabs (user tabs kept)",
    "  \x1B[32mgroup list\x1B[0m           List DOMShell-created groups",
    "",
    "In an isolated group every command is confined to that group's tabs,",
    "so you can keep browsing freely in other tabs. Shared mode is the",
    "default and behaves exactly as before."
  ].join("\r\n"),
  groups: [
    "\x1B[1;36mgroups\x1B[0m — alias for 'group list' (list DOMShell-created groups).",
    "",
    "See 'group --help' for the full tab-group command."
  ].join("\r\n"),
  read: [
    "\x1B[1;36mread\x1B[0m — Structured subtree extraction (tree + content in one call)",
    "",
    "\x1B[33mUsage:\x1B[0m read [name] [options]",
    "",
    "\x1B[33mOptions:\x1B[0m",
    "  \x1B[32m-d N\x1B[0m          Max depth to traverse (default: 5)",
    "  \x1B[32m-n N\x1B[0m          Max total elements to return",
    "  \x1B[32m--meta\x1B[0m        Include DOM properties (href, src, id) per element",
    "  \x1B[32m--text\x1B[0m        Include visible text preview per element",
    "  \x1B[32m--textlen N\x1B[0m   Max chars for text preview (default: 120)",
    "",
    "Accepts a name or relative path (e.g. read main/article).",
    "Returns the hierarchy of elements with roles, names, and values.",
    "Excellent for tables, lists, and nested sections — get structure",
    "AND content in one call instead of multiple text/cat calls.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  read table_1234          Read entire table structure with values",
    "  read list_5678 --meta    Read list with href/src/id properties",
    "  read -d 3                Read current directory, 3 levels deep"
  ].join("\r\n"),
  whoami: [
    "\x1B[1;36mwhoami\x1B[0m — Check authentication status via cookies",
    "",
    "\x1B[33mUsage:\x1B[0m whoami",
    "",
    "Reads cookies for the current URL and looks for session/auth cookies."
  ].join("\r\n"),
  env: [
    "\x1B[1;36menv\x1B[0m — Show environment variables",
    "",
    "\x1B[33mUsage:\x1B[0m env"
  ].join("\r\n"),
  export: [
    "\x1B[1;36mexport\x1B[0m — Set an environment variable",
    "",
    "\x1B[33mUsage:\x1B[0m export KEY=VALUE",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  export API_KEY=sk-abc123",
    "  export USER=agent"
  ].join("\r\n"),
  debug: [
    "\x1B[1;36mdebug\x1B[0m — Inspect raw AX tree data",
    "",
    "\x1B[33mSubcommands:\x1B[0m",
    "  \x1B[32mstats\x1B[0m          AX tree statistics",
    "  \x1B[32mraw\x1B[0m            Raw children of current node (incl. ignored)",
    "  \x1B[32mnode <id>\x1B[0m      Inspect a specific AX node by its ID"
  ].join("\r\n"),
  clear: [
    "\x1B[1;36mclear\x1B[0m — Clear the terminal screen",
    "",
    "\x1B[33mUsage:\x1B[0m clear"
  ].join("\r\n"),
  navigate: [
    "\x1B[1;36mnavigate\x1B[0m — Navigate the current tab to a URL",
    "",
    "\x1B[33mUsage:\x1B[0m navigate <url>",
    "",
    "Navigates the tab you're currently inside to the given URL.",
    "Requires a tab context (cd into a tab first).",
    "Automatically re-fetches the AX tree after loading.",
    "",
    "\x1B[33mAlias:\x1B[0m goto",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  navigate https://google.com",
    "  goto https://github.com"
  ].join("\r\n"),
  goto: [
    "\x1B[1;36mgoto\x1B[0m — Alias for navigate. See navigate --help."
  ].join("\r\n"),
  open: [
    "\x1B[1;36mopen\x1B[0m — Open a new tab and enter it",
    "",
    "\x1B[33mUsage:\x1B[0m open <url>",
    "",
    "Creates a new tab with the given URL, waits for it to load,",
    "then enters it (path becomes ~/tabs/<id>).",
    "Works from any location in the hierarchy.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  open https://google.com",
    "  open https://github.com/apireno/DOMShell"
  ].join("\r\n"),
  connect: [
    "\x1B[1;36mconnect\x1B[0m — Connect to a DOMShell MCP server via WebSocket",
    "",
    "\x1B[33mUsage:\x1B[0m connect <token>",
    "",
    "Establishes a WebSocket bridge to the MCP server, allowing",
    "AI assistants like Claude Desktop to control the browser.",
    "",
    "\x1B[33mSetup:\x1B[0m",
    "  1. Start the MCP server:  cd mcp-server && npx tsx index.ts",
    "  2. Copy the auth token from the server output",
    "  3. In DOMShell:  connect <token>",
    "",
    "\x1B[33mOptions:\x1B[0m",
    "  \x1B[32m--port N\x1B[0m   Connect to a custom port (default: 9876)",
    "",
    "\x1B[1;31m⚠ Security Warning:\x1B[0m",
    "  This gives the MCP server (and any connected AI) access to",
    "  execute commands in your browser. Only connect to MCP servers",
    "  you trust and have started yourself."
  ].join("\r\n"),
  disconnect: [
    "\x1B[1;36mdisconnect\x1B[0m — Disconnect from the MCP server",
    "",
    "\x1B[33mUsage:\x1B[0m disconnect",
    "",
    "Closes the WebSocket bridge and clears the stored auth token."
  ].join("\r\n"),
  head: [
    "\x1B[1;36mhead\x1B[0m — Show first N lines (pipe consumer only)",
    "",
    "\x1B[33mUsage:\x1B[0m command | head -n N",
    "",
    "Only works as a pipe consumer. Shows the first N lines of piped output.",
    "Default: 10 lines.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  find --type heading | head -n 5     First 5 headings",
    "  ls --text | head -n 3               First 3 children with text"
  ].join("\r\n"),
  history: [
    "\x1B[1;36mhistory\x1B[0m — Show command history",
    "",
    "\x1B[33mUsage:\x1B[0m history [-n N] | history clear",
    "",
    "Shows the last N commands executed (default: 20).",
    "Use !N to re-execute command number N from history.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  history                Show last 20 commands",
    "  history -n 50          Show last 50 commands",
    "  history clear          Clear all history",
    "  !5                     Re-run command #5"
  ].join("\r\n"),
  diff: [
    "\x1B[1;36mdiff\x1B[0m — Compare AX tree against pre-action snapshot",
    "",
    "\x1B[33mUsage:\x1B[0m diff [--json]",
    "",
    "Shows what changed since the last write/navigate command (click, type, submit,",
    "select, navigate, open, back, forward, scroll). A snapshot is automatically",
    "saved before each of these commands.",
    "",
    "Reports added (+), removed (-), and changed (~) nodes.",
    "",
    "\x1B[33mFlags:\x1B[0m",
    "  --json    Output as JSON for machine parsing",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  click search_btn → diff    See what appeared after clicking",
    "  submit form value → diff   See form submission results"
  ].join("\r\n"),
  eval: [
    "\x1B[1;36meval\x1B[0m — Evaluate a JavaScript expression (read-only)",
    "",
    "\x1B[33mUsage:\x1B[0m eval <expression>",
    "",
    "Evaluates a JavaScript expression in the tab context and returns the result.",
    "Functionally identical to 'js' but classified as a read-tier command in MCP,",
    "so it works without --allow-write. Use for read-only queries.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  eval document.title",
    "  eval window.location.href",
    "  eval document.querySelectorAll('a').length",
    "  eval [...document.querySelectorAll('h2')].map(h => h.textContent)"
  ].join("\r\n"),
  functions: [
    "\x1B[1;36mfunctions\x1B[0m — List callable global JavaScript functions on the page",
    "",
    "\x1B[33mUsage:\x1B[0m functions [pattern] [--json]",
    "",
    "Enumerates all own-property functions on `window` with name, arity, and params.",
    "",
    "\x1B[33mOptions:\x1B[0m",
    "  \x1B[32mpattern\x1B[0m    Filter by name substring",
    "  \x1B[32m--json\x1B[0m     Output as JSON array",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  functions                List all page functions",
    "  functions fetch          Filter to names containing 'fetch'",
    "  functions --json         Machine-readable output"
  ].join("\r\n"),
  call: [
    "\x1B[1;36mcall\x1B[0m — Call a global JavaScript function by name",
    "",
    "\x1B[33mUsage:\x1B[0m call <functionName> [arg1] [arg2] ...",
    "",
    "Calls window[functionName](args). Arguments are auto-parsed:",
    "  - Valid JSON literals (numbers, booleans, null, objects) stay as-is",
    "  - Everything else is passed as a string",
    "Supports async functions (awaits the result).",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  call alert hello              Call alert('hello')",
    "  call scrollTo 0 500           Call scrollTo(0, 500)",
    "  call fetch /api/status        Call fetch('/api/status')",
    "",
    "\x1B[33mSecurity:\x1B[0m Write-tier command (requires --allow-write in MCP)."
  ].join("\r\n"),
  watch: [
    "\x1B[1;36mwatch\x1B[0m — Periodically re-execute a command",
    "",
    "\x1B[33mUsage:\x1B[0m watch <command> [--interval N] [--times N] [--until-change]",
    "",
    "Re-runs the given command at regular intervals. Useful for monitoring changes.",
    "",
    "\x1B[33mOptions:\x1B[0m",
    "  \x1B[32m--interval N\x1B[0m      Seconds between runs (default: 2, min: 0.5)",
    "  \x1B[32m--times N\x1B[0m         Number of iterations (default: 5, max: 100)",
    "  \x1B[32m--until-change\x1B[0m    Stop when output differs from previous iteration",
    "",
    "With --until-change, default iterations increase to 20 (expects early exit).",
    "Total runtime capped at 120 seconds.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  watch ls --times 3 --interval 1       List children 3 times, 1s apart",
    '  watch "eval document.title" --until-change --interval 1'
  ].join("\r\n"),
  for: [
    "\x1B[1;36mfor\x1B[0m — Iterate over command output lines",
    "",
    "\x1B[33mUsage:\x1B[0m for <source-cmd> : <action-template>",
    "",
    "Runs <source-cmd>, splits output into lines, and for each line replaces {} in",
    "<action-template> with the line text and executes it.",
    "",
    "Separator is ' : ' (space-colon-space) to avoid conflicts with URL colons.",
    "Source output is cleaned: ANSI codes, [d]/[x] prefixes, (role) suffixes, and",
    "trailing slashes are stripped to produce clean paths for substitution.",
    "Capped at 50 items and 120 seconds total.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    '  for "find --type heading -n 3" : text {}    Read text of first 3 headings',
    `  for "eval [URLs].join('\\\\n')" : open {}      Open N URLs from JS array`
  ].join("\r\n"),
  script: [
    "\x1B[1;36mscript\x1B[0m — Save and run multi-command scripts",
    "",
    "\x1B[33mSubcommands:\x1B[0m",
    "  \x1B[32mscript list\x1B[0m                     List saved scripts",
    "  \x1B[32mscript save <name> <cmds>\x1B[0m        Save commands (separated by ' ; ')",
    "  \x1B[32mscript show <name>\x1B[0m               Show commands in a script",
    "  \x1B[32mscript run <name> [arg1] [arg2]\x1B[0m  Execute with variable substitution",
    "  \x1B[32mscript delete <name>\x1B[0m             Delete a script",
    "",
    "\x1B[33mVariable substitution:\x1B[0m",
    "  $1, $2, ... are replaced with positional args passed to 'script run'.",
    "  $0 = script name, $# = number of args.",
    "  If no args passed, $N remain as literal text.",
    "",
    "\x1B[33mIMPORTANT:\x1B[0m Multi-word arguments MUST be quoted with double quotes:",
    '  script run search "Artificial intelligence"     \x1B[32m← correct\x1B[0m ($1 = Artificial intelligence)',
    "  script run search Artificial intelligence        \x1B[31m← WRONG\x1B[0m ($1 = Artificial, $2 = intelligence)",
    "",
    "Scripts persist across service worker restarts.",
    "Total runtime for 'script run' capped at 120 seconds.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  script save search open https://en.wikipedia.org ; submit search_input $1",
    '  script run search "machine learning"',
    '  script run search "deep learning"'
  ].join("\r\n"),
  each: [
    "\x1B[1;36meach\x1B[0m — Run a command across multiple tabs",
    "",
    "\x1B[33mUsage:\x1B[0m each [--pattern FILTER] [--limit N] <command>",
    "",
    "Iterates over all non-chrome tabs (optionally filtered by title/URL pattern),",
    "switches into each, runs the command, and collects results.",
    "Restores the original tab when done.",
    "",
    "\x1B[33mOptions:\x1B[0m",
    "  \x1B[32m--pattern FILTER\x1B[0m  Only tabs whose title or URL contains FILTER",
    "  \x1B[32m--limit N\x1B[0m         Process at most N matching tabs",
    "",
    "Total runtime capped at 120 seconds.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  each text                              Get text of every tab",
    "  each --pattern wiki text                Get text from Wikipedia tabs",
    "  each --pattern wiki --limit 3 eval document.title    First 3 Wikipedia tabs"
  ].join("\r\n"),
  bookmark: [
    "\x1B[1;36mbookmark\x1B[0m — Save named paths for quick navigation",
    "",
    "\x1B[33mUsage:\x1B[0m bookmark [name] [path] | bookmark --delete <name>",
    "",
    "Save the current directory under a name, then jump back with cd @name.",
    "",
    "\x1B[33mExamples:\x1B[0m",
    "  bookmark                  List all bookmarks",
    "  bookmark inbox             Save current path as 'inbox'",
    "  bookmark inbox ~/tabs/123/main/list   Save explicit path as 'inbox'",
    "  bookmark --delete inbox    Remove the 'inbox' bookmark",
    "  cd @inbox                  Jump to the saved 'inbox' path",
    "",
    "\x1B[33mNotes:\x1B[0m",
    "  Bookmarks persist across service worker restarts via chrome.storage.local.",
    "  Use @name in any cd command, including compound paths: cd @inbox/item_1"
  ].join("\r\n")
};
function parseArgs(args) {
  const flags = /* @__PURE__ */ new Set();
  const named = {};
  const positional = [];
  let i = 0;
  while (i < args.length) {
    const a = args[i];
    if (a === "--help") {
      flags.add("--help");
    } else if (a === "-l" || a === "--long") {
      flags.add("-l");
    } else if (a === "-r" || a === "--recursive") {
      flags.add("-r");
    } else if (a === "--count") {
      flags.add("--count");
    } else if ((a === "-n" || a === "-d" || a === "--offset" || a === "--type" || a === "--textlen" || a === "--format" || a === "--submit" || a === "--after" || a === "--before" || a === "--timeout" || a === "--modifiers") && i + 1 < args.length) {
      named[a] = args[++i];
    } else if (a.startsWith("-")) {
      flags.add(a);
    } else {
      positional.push(a);
    }
    i++;
  }
  return { flags, named, positional };
}
function splitOnPipe(input) {
  const segments = [];
  let current = "";
  let inQuote = null;
  for (const char of input) {
    if (inQuote) {
      current += char;
      if (char === inQuote) inQuote = null;
    } else if (char === '"' || char === "'") {
      inQuote = char;
      current += char;
    } else if (char === "|") {
      if (current.trim()) segments.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim()) segments.push(current.trim());
  return segments;
}
function grepLines(output, pattern, limit) {
  const stripAnsi2 = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
  const lines = output.split("\r\n").filter(Boolean);
  const matches = [];
  for (const line of lines) {
    if (stripAnsi2(line).toLowerCase().includes(pattern.toLowerCase())) {
      matches.push(line);
      if (limit > 0 && matches.length >= limit) break;
    }
  }
  return matches.length > 0 ? matches.join("\r\n") : "\x1B[90m(no matches)\x1B[0m";
}
let commandQueue = Promise.resolve();
function runSerialized(fn) {
  const result = commandQueue.then(fn, fn);
  commandQueue = result.catch(() => {
  });
  return result;
}
async function executeCommand(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const bangMatch = trimmed.match(/^!(\d+)$/);
  if (bangMatch) {
    const idx = parseInt(bangMatch[1], 10) - 1;
    if (idx < 0 || idx >= commandHistory.length) {
      return `\x1B[31mhistory: !${bangMatch[1]}: event not found\x1B[0m`;
    }
    const recalled = commandHistory[idx];
    return await executeCommand(recalled);
  }
  const spaceIdx = trimmed.indexOf(" ");
  const firstWord = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
  if (firstWord !== "history" && firstWord !== "clear") {
    commandHistory.push(trimmed);
    if (commandHistory.length > 500) commandHistory = commandHistory.slice(-500);
    persistState();
  }
  if (firstWord === "js" || firstWord === "eval") {
    const rawCode = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1);
    if (rawCode.trim() === "--help") {
      return COMMAND_HELP[firstWord] ?? `No help available for '${firstWord}'.`;
    }
    return await handleJs(rawCode);
  }
  if (firstWord === "watch") {
    const rawArgs = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1);
    if (rawArgs.trim() === "--help") return COMMAND_HELP["watch"] ?? "watch <cmd> [--interval N] [--times N]";
    return await handleWatch(rawArgs);
  }
  if (firstWord === "for") {
    const rawArgs = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1);
    if (rawArgs.trim() === "--help") return COMMAND_HELP["for"] ?? "for <source-cmd> : <action-template>";
    return await handleFor(rawArgs);
  }
  if (firstWord === "each") {
    const rawArgs = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1);
    if (rawArgs.trim() === "--help") return COMMAND_HELP["each"] ?? "each [--pattern FILTER] <cmd>";
    return await handleEach(rawArgs);
  }
  if (firstWord === "script") {
    const rawArgs = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1);
    if (rawArgs.trim() === "--help") return COMMAND_HELP["script"] ?? "script list|save|show|run|delete";
    return await handleScript(rawArgs);
  }
  const pipeSegments = splitOnPipe(trimmed);
  if (pipeSegments.length > 1) {
    let currentOutput = await executeCommand(pipeSegments[0]);
    for (let i = 1; i < pipeSegments.length; i++) {
      const pipeCmd = parseCommandLine(pipeSegments[i]);
      const pipeName = pipeCmd[0]?.toLowerCase();
      const pipeArgs = pipeCmd.slice(1);
      if (pipeName === "grep") {
        const pa = parseArgs(pipeArgs);
        const pattern = pa.positional[0] || "";
        const limit = pa.named["-n"] ? parseInt(pa.named["-n"], 10) : 0;
        if (!pattern) return "\x1B[31mgrep: missing pattern\x1B[0m";
        currentOutput = grepLines(currentOutput, pattern, limit);
      } else if (pipeName === "head") {
        const pa = parseArgs(pipeArgs);
        const n = pa.named["-n"] ? parseInt(pa.named["-n"], 10) : 10;
        const lines = currentOutput.split("\r\n").filter(Boolean);
        currentOutput = lines.slice(0, n).join("\r\n");
      } else {
        return `\x1B[31mPipe: '${pipeName}' not supported as pipe consumer. Use grep or head.\x1B[0m`;
      }
    }
    return currentOutput;
  }
  const parts = parseCommandLine(trimmed);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1);
  if (args.includes("--help")) {
    return COMMAND_HELP[cmd] ?? `No help available for '${cmd}'.`;
  }
  if (WRITE_NAVIGATE_COMMANDS.has(cmd) && isInsideTab() && nodeMap.size > 0) {
    previousSnapshot = captureSnapshot();
  }
  try {
    switch (cmd) {
      case "help":
        return handleHelp();
      case "tabs":
        return await handleTabs();
      case "windows":
        return await handleWindows();
      case "group":
        return await handleGroup(args);
      case "groups":
        return await groupList();
      case "ls":
        return await handleLs(args);
      case "cd": {
        const cdResult = await handleCd(args);
        persistState();
        return cdResult;
      }
      case "pwd":
        return handlePwd();
      case "here":
        return await handleHere();
      case "cat":
        return await handleCat(args);
      case "text":
        return await handleText(args);
      case "click":
        return await handleClick(args);
      case "type":
        return await handleType(args);
      case "key":
        return await handleKey(args);
      case "focus":
        return await handleFocus(args);
      case "scroll":
        return await handleScroll(args);
      case "back":
        return await handleBack();
      case "forward":
        return await handleForward();
      case "close":
        return await handleClose(args);
      case "screenshot":
        return await handleScreenshot();
      case "select":
        return await handleSelect(args);
      case "wait":
        return await handleWait(args);
      case "submit":
        return await handleSubmit(args);
      case "extract_links":
        return await handleExtractLinks(args);
      case "extract_table":
        return await handleExtractTable(args);
      case "grep":
        return await handleGrep(args);
      case "find":
        return await handleFind(args);
      case "whoami":
        return await handleWhoami();
      case "history":
        return handleHistory(args);
      case "bookmark":
        return handleBookmark(args);
      case "diff":
        return await handleDiff(args);
      case "functions":
        return await handleFunctions(args);
      case "call":
        return await handleCall(args);
      case "env":
        return handleEnv();
      case "export":
        return handleExport(args);
      case "tree":
        return await handleTree(args);
      case "read":
        return await handleRead(args);
      case "refresh":
        return await handleRefresh();
      case "debug":
        return await handleDebug(args);
      case "navigate":
      case "goto":
        return await handleNavigate(args);
      case "open":
        return await handleOpen(args);
      case "connect":
        return handleConnect(args);
      case "disconnect":
        return handleDisconnect();
      case "clear":
        return "\x1B[2J\x1B[H";
      default:
        return `\x1B[31mdomshell: ${cmd}: command not found\x1B[0m\r
Type 'help' for available commands. Use '<command> --help' for details.`;
    }
  } catch (err) {
    return `\x1B[31mError: ${err.message}\x1B[0m`;
  }
}
function parseCommandLine(input) {
  const parts = [];
  let current = "";
  let inQuote = null;
  for (const char of input) {
    if (inQuote) {
      if (char === inQuote) {
        inQuote = null;
      } else {
        current += char;
      }
    } else if (char === '"' || char === "'") {
      inQuote = char;
    } else if (char === " " || char === "	") {
      if (current) {
        parts.push(current);
        current = "";
      }
    } else {
      current += char;
    }
  }
  if (current) parts.push(current);
  return parts;
}
function handleHelp() {
  return [
    "\x1B[1;36mDOMShell — The browser is your filesystem\x1B[0m",
    "",
    "Use \x1B[33m<command> --help\x1B[0m for detailed usage of any command.",
    "",
    "\x1B[1;33mBrowser:\x1B[0m",
    "  \x1B[32mtabs\x1B[0m               List all open browser tabs",
    "  \x1B[32mwindows\x1B[0m            List all browser windows with their tabs",
    "  \x1B[32mhere\x1B[0m               Jump to the active tab in the focused window",
    "  \x1B[32mcd tabs/<id>\x1B[0m       Enter a tab (by ID or name pattern)",
    "  \x1B[32mcd %here%\x1B[0m          Enter the focused tab (composable: %here%/.., %here%/main)",
    "  \x1B[32mcd ~\x1B[0m or \x1B[32mcd /\x1B[0m       Go to browser root",
    "  \x1B[32mgroup\x1B[0m              Tab-group session: new|attach|detach|close|list",
    "",
    "\x1B[1;33mNavigation:\x1B[0m",
    "  \x1B[32mnavigate <url>\x1B[0m     Navigate the current tab to a URL",
    "  \x1B[32mopen <url>\x1B[0m         Open a new tab and enter it",
    "  \x1B[32mback\x1B[0m               Go back in browser history",
    "  \x1B[32mforward\x1B[0m            Go forward in browser history",
    "  \x1B[32mclose [tab-id]\x1B[0m     Close the current tab or a specific tab",
    "  \x1B[32mrefresh\x1B[0m            Re-fetch the Accessibility Tree",
    "  \x1B[32mscroll down|up [N]\x1B[0m  Scroll page or \x1B[32mscroll <name>\x1B[0m to scroll element into view",
    "  \x1B[32mls\x1B[0m                 List children (\x1B[90m--meta --text --type --after\x1B[0m)",
    "  \x1B[32mcd <name>\x1B[0m          Enter a child node",
    "  \x1B[32mpwd\x1B[0m                Show current path",
    "  \x1B[32mtree [depth]\x1B[0m       Show tree view of current node",
    "",
    "\x1B[1;33mInspection:\x1B[0m",
    "  \x1B[32mcat <name>\x1B[0m         Read metadata and text content of a node",
    "  \x1B[32mtext [name]\x1B[0m        Bulk extract text (\x1B[90m--links\x1B[0m for inline URLs)",
    "  \x1B[32mread [name]\x1B[0m        Structured subtree extraction (\x1B[90m--meta --text\x1B[0m)",
    "  \x1B[32mgrep <pattern>\x1B[0m     Search children for matching names (\x1B[90m-r\x1B[0m for recursive)",
    "  \x1B[32mfind <pattern>\x1B[0m     Deep recursive search (\x1B[90m--type --meta --text\x1B[0m)",
    "  \x1B[32mextract_links\x1B[0m      Extract all links as [text](url) format",
    "  \x1B[32mextract_table\x1B[0m      Extract a table as markdown or CSV",
    "  \x1B[32mscreenshot\x1B[0m         Capture a screenshot of the current tab",
    "  \x1B[32mwait <pattern>\x1B[0m     Wait for an element to appear (\x1B[90m--timeout N\x1B[0m)",
    "  \x1B[32mdiff\x1B[0m               Compare tree against pre-action snapshot (\x1B[90m--json\x1B[0m)",
    "",
    "\x1B[1;33mInteraction:\x1B[0m",
    "  \x1B[32mclick <name>\x1B[0m       Click an element",
    "  \x1B[32mfocus <name>\x1B[0m       Focus an input element",
    "  \x1B[32mtype <text>\x1B[0m        Type text into the focused element",
    "  \x1B[32msubmit <input> <val>\x1B[0m  Atomic form fill + submit",
    "  \x1B[32mselect <name> <val>\x1B[0m   Select an option from a dropdown",
    "  \x1B[32mjs <code>\x1B[0m          Execute JavaScript in the tab context",
    "  \x1B[32meval <expr>\x1B[0m        Evaluate a JS expression (read-only, no --allow-write needed)",
    "",
    "\x1B[1;33mPipes:\x1B[0m",
    "  \x1B[32mfind --type link --meta | grep github\x1B[0m   Filter output with grep",
    "  \x1B[32mls --text | head -n 5\x1B[0m                  Limit output lines",
    "",
    "\x1B[1;33mAutomation:\x1B[0m",
    "  \x1B[32mwatch <cmd>\x1B[0m        Re-run a command periodically (\x1B[90m--interval N --times N --until-change\x1B[0m)",
    "  \x1B[32mfor <src> : <tpl>\x1B[0m  Iterate over output lines, {} = each line",
    "  \x1B[32mscript save|run\x1B[0m    Save and run multi-command scripts (\x1B[90mlist, show, delete\x1B[0m)",
    "  \x1B[32meach [--pattern] [--limit N] <cmd>\x1B[0m  Run a command across multiple tabs",
    "  \x1B[32mfunctions [pat]\x1B[0m    List callable page functions (\x1B[90m--json\x1B[0m)",
    "  \x1B[32mcall <fn> [args]\x1B[0m   Call a global JS function by name",
    "",
    "\x1B[1;33mSystem:\x1B[0m",
    "  \x1B[32mwhoami\x1B[0m             Check authentication cookies",
    "  \x1B[32menv\x1B[0m                Show environment variables",
    "  \x1B[32mexport K=V\x1B[0m         Set an environment variable",
    "  \x1B[32mhistory\x1B[0m            Show command history (\x1B[90m-n N\x1B[0m, \x1B[90mclear\x1B[0m, \x1B[90m!N\x1B[0m to recall)",
    "  \x1B[32mbookmark [name]\x1B[0m    Save/list named paths (\x1B[90mcd @name\x1B[0m to jump back)",
    "  \x1B[32mdebug\x1B[0m              Inspect raw AX tree data",
    "  \x1B[32mclear\x1B[0m              Clear the terminal",
    "",
    "\x1B[1;33mMCP Bridge:\x1B[0m",
    "  \x1B[32mconnect <token>\x1B[0m    Connect to an MCP server (WebSocket)",
    "  \x1B[32mdisconnect\x1B[0m         Disconnect from the MCP server",
    "",
    "\x1B[90mType prefixes: [d]=directory [x]=interactive [-]=static\x1B[0m",
    "",
    "\x1B[90mhttps://github.com/apireno/DOMShell\x1B[0m",
    ""
  ].join("\r\n");
}
async function handleRefresh() {
  ensureInsideTab();
  const axNodes = await cdp.getAllFrameAXTrees();
  nodeMap = buildNodeMap(axNodes);
  textContentCache = /* @__PURE__ */ new Map();
  const root = findRootNode(nodeMap);
  const domStart = getDomStartIndex(state.path);
  if (domStart >= 0) {
    state.path = state.path.slice(0, domStart);
  }
  state.axNodeIds = root ? [root.nodeId] : [];
  return `\x1B[32m✓ Refreshed. ${nodeMap.size} AX nodes loaded.\x1B[0m`;
}
async function ensureFreshTree() {
  if (!treeStale) return "";
  treeStale = false;
  const axNodes = await cdp.getAllFrameAXTrees();
  nodeMap = buildNodeMap(axNodes);
  textContentCache = /* @__PURE__ */ new Map();
  const currentId = state.axNodeIds[state.axNodeIds.length - 1];
  if (!currentId || !nodeMap.has(currentId)) {
    const root = findRootNode(nodeMap);
    const domStart = getDomStartIndex(state.path);
    if (domStart >= 0) {
      state.path = state.path.slice(0, domStart);
    }
    state.axNodeIds = root ? [root.nodeId] : [];
    return `\x1B[33m(page changed — tree refreshed, ${nodeMap.size} nodes, path reset to tab root)\x1B[0m\r
`;
  }
  return `\x1B[90m(tree auto-refreshed, ${nodeMap.size} nodes)\x1B[0m\r
`;
}
const COMMANDS = [
  "help",
  "tabs",
  "windows",
  "here",
  "refresh",
  "ls",
  "cd",
  "pwd",
  "cat",
  "click",
  "focus",
  "type",
  "key",
  "grep",
  "find",
  "whoami",
  "env",
  "export",
  "tree",
  "read",
  "debug",
  "clear",
  "navigate",
  "goto",
  "open",
  "connect",
  "disconnect",
  "text",
  "submit",
  "extract_links",
  "extract_table",
  "scroll",
  "js",
  "eval",
  "back",
  "forward",
  "close",
  "screenshot",
  "select",
  "wait",
  "history",
  "diff",
  "bookmark",
  "functions",
  "call",
  "watch",
  "for",
  "script",
  "each"
];
const cmpl = (value, label) => ({ value, label: label ?? value });
function tabCompletions(tabs, partial) {
  const out = [];
  for (const t of tabs) {
    if (!tabInScope(t)) continue;
    const idStr = String(t.id ?? "");
    if (idStr && idStr.startsWith(partial)) {
      out.push(cmpl(idStr, `${idStr}  ${(t.title ?? "untitled").slice(0, 50)}`));
    }
  }
  return out;
}
async function getCompletions(partial, command, line = "") {
  if (!command || command === partial) {
    const lower = partial.toLowerCase();
    return COMMANDS.filter((c) => c.startsWith(lower)).map((c) => cmpl(c));
  }
  if (command === "group") {
    const parts = line.split(/\s+/);
    const sub = (parts[1] ?? "").toLowerCase();
    if (parts.length <= 2 && (parts[1] ?? "") === partial) {
      return ["new", "attach", "detach", "close", "list"].filter((s) => s.startsWith(partial.toLowerCase())).map((s) => cmpl(s));
    }
    if (sub === "attach" || sub === "close") {
      try {
        const groups = await chrome.tabGroups.query({});
        const lower = partial.toLowerCase();
        const out = [];
        for (const g of groups) {
          const idStr = String(g.id);
          const name = cleanGroupName(g.title);
          if (idStr.startsWith(partial) || name.toLowerCase().startsWith(lower)) {
            out.push(cmpl(idStr, `${idStr}  ${g.title ?? "(untitled)"}`));
          }
        }
        return out;
      } catch {
        return [];
      }
    }
    return [];
  }
  if (command === "cd" && partial.startsWith("%")) {
    return ["%here%"].filter((v) => v.startsWith(partial)).map((v) => cmpl(v));
  }
  if (command === "cd" && !isInsideTab()) {
    const lower = partial.toLowerCase();
    if (state.path.length === 0) {
      return ["tabs/", "windows/"].filter((c) => c.toLowerCase().startsWith(lower)).map((c) => cmpl(c));
    }
    try {
      const wins = await chrome.windows.getAll({ populate: true });
      if (state.path[0] === "tabs") {
        const all = [];
        for (const w of wins) for (const t of w.tabs ?? []) all.push(t);
        return tabCompletions(all, partial);
      }
      if (state.path[0] === "windows" && state.path.length === 1) {
        const out = [];
        for (const w of wins) {
          const scoped = (w.tabs ?? []).filter(tabInScope);
          if (scoped.length === 0) continue;
          const idStr = String(w.id ?? "");
          if (idStr && idStr.startsWith(partial)) {
            out.push(cmpl(idStr, `${idStr}  ${scoped.length} tab${scoped.length === 1 ? "" : "s"}${w.focused ? " (focused)" : ""}`));
          }
        }
        return out;
      }
      if (state.path[0] === "windows" && state.path.length === 2) {
        const win = wins.find((w) => w.id === parseInt(state.path[1], 10));
        return tabCompletions(win?.tabs ?? [], partial);
      }
    } catch {
      return [];
    }
    return [];
  }
  const nodeCommands = /* @__PURE__ */ new Set(["cd", "cat", "click", "focus", "ls", "grep", "find", "text"]);
  if (!nodeCommands.has(command)) return [];
  try {
    if (!state.activeTabId || nodeMap.size === 0 || !isInsideTab()) return [];
    const currentId = getCurrentNodeId();
    const children = getChildVFSNodes(currentId, nodeMap);
    const lower = partial.toLowerCase();
    let matches = children.filter((c) => c.name.toLowerCase().startsWith(lower));
    if (command === "cd") {
      matches = matches.filter((c) => c.isDirectory);
    }
    return matches.map((m) => cmpl(m.name + (m.isDirectory ? "/" : "")));
  } catch {
    return [];
  }
}
async function handleLs(args) {
  const pa = parseArgs(args);
  const jsonMode = pa.flags.has("--json");
  if (pa.positional.length > 0 && pa.positional[0].startsWith("~")) {
    const afterTilde = pa.positional[0].slice(1).replace(/^\//, "");
    const browserPath = afterTilde ? afterTilde.split("/").filter(Boolean) : [];
    if (jsonMode) return await listBrowserLevelJson(browserPath);
    return await listBrowserLevel(browserPath);
  }
  if (!isInsideTab()) {
    if (pa.positional.length > 0) {
      const relPath = pa.positional[0].split("/").filter(Boolean);
      const fullPath = [...state.path, ...relPath];
      if (jsonMode) return await listBrowserLevelJson(fullPath);
      return await listBrowserLevel(fullPath);
    }
    if (jsonMode) return await listBrowserLevelJson(state.path);
    return await listBrowserLevel(state.path);
  }
  ensureInsideTab();
  const refreshMsg = await ensureFreshTree();
  const longFormat = pa.flags.has("-l");
  const showMeta = pa.flags.has("--meta");
  const showText = pa.flags.has("--text");
  const textLen = pa.named["--textlen"] ? parseInt(pa.named["--textlen"], 10) : 80;
  const recursive = pa.flags.has("-r");
  const countOnly = pa.flags.has("--count");
  const limit = pa.named["-n"] ? parseInt(pa.named["-n"], 10) : 0;
  const offset = pa.named["--offset"] ? parseInt(pa.named["--offset"], 10) : 0;
  const typeFilter = pa.named["--type"]?.toLowerCase();
  let parentId = getCurrentNodeId();
  if (pa.positional.length > 0) {
    const targetPath = pa.positional[0];
    const target = resolveByPath(parentId, targetPath, nodeMap);
    if (!target) return `\x1B[31mls: ${targetPath}: No such directory\x1B[0m`;
    parentId = target.axNodeId;
  }
  let children = getChildVFSNodes(parentId, nodeMap);
  if (recursive) {
    const extra = [];
    for (const child of children) {
      if (child.isDirectory) {
        const nested = getChildVFSNodes(child.axNodeId, nodeMap);
        for (const n of nested) {
          extra.push({ ...n, name: `${child.name}/${n.name}` });
        }
      }
    }
    children = [...children, ...extra];
  }
  const afterName = pa.named["--after"];
  const beforeName = pa.named["--before"];
  if (afterName) {
    const idx = children.findIndex((c) => c.name === afterName);
    if (idx === -1) return `\x1B[31mls: --after ${afterName}: No such child element\x1B[0m`;
    children = children.slice(idx + 1);
  }
  if (beforeName) {
    const idx = children.findIndex((c) => c.name === beforeName);
    if (idx === -1) return `\x1B[31mls: --before ${beforeName}: No such child element\x1B[0m`;
    children = children.slice(0, idx);
  }
  if (typeFilter) {
    children = children.filter((c) => c.role.toLowerCase() === typeFilter);
  }
  if (countOnly) {
    const dirs = children.filter((c) => c.isDirectory).length;
    const interactive = children.filter((c) => !c.isDirectory && INTERACTIVE_ROLES.has(c.role)).length;
    const staticCount = children.length - dirs - interactive;
    return `${children.length} total (\x1B[1;34m${dirs} [d]\x1B[0m, \x1B[1;32m${interactive} [x]\x1B[0m, ${staticCount} [-])`;
  }
  if (children.length === 0) {
    if (jsonMode) return JSON.stringify({ children: [] });
    return "\x1B[90m(empty directory)\x1B[0m";
  }
  const total = children.length;
  if (offset > 0) {
    children = children.slice(offset);
  }
  if (limit > 0) {
    children = children.slice(0, limit);
  }
  if (jsonMode) {
    const items = [];
    for (const child of children) {
      const item = {
        name: child.name,
        role: child.role,
        type: child.isDirectory ? "directory" : INTERACTIVE_ROLES.has(child.role) ? "interactive" : "static"
      };
      if (child.value) item.value = child.value;
      if (showMeta && child.backendDOMNodeId) {
        try {
          const props = await cdp.getElementProperties(child.backendDOMNodeId);
          if (props.href) item.href = props.href;
          if (props.src) item.src = props.src;
          if (props.id) item.id = props.id;
          if (props.tag) item.tag = props.tag;
        } catch {
        }
      }
      if (showText && child.backendDOMNodeId) {
        try {
          item.text = await cdp.getInnerText(child.backendDOMNodeId);
        } catch {
        }
      }
      items.push(item);
    }
    return JSON.stringify({ children: items, total, offset, limit: limit || void 0 });
  }
  const lines = [];
  for (const child of children) {
    const tp = typePrefix(child);
    let meta = "";
    if (showMeta && child.backendDOMNodeId) {
      try {
        const props = await cdp.getElementProperties(child.backendDOMNodeId);
        const parts = [];
        if (props.href) parts.push(`href=${props.href}`);
        if (props.src) parts.push(`src=${props.src}`);
        if (props.id) parts.push(`id=${props.id}`);
        if (props.tag) parts.push(`<${props.tag}>`);
        if (parts.length > 0) meta = `  \x1B[90m${parts.join(" ")}\x1B[0m`;
      } catch {
      }
    }
    let textPreview = "";
    if (showText && child.backendDOMNodeId) {
      try {
        const innerText = await cdp.getInnerText(child.backendDOMNodeId);
        textPreview = formatTextPreview(innerText, textLen);
      } catch {
      }
    }
    if (longFormat || showMeta || showText) {
      const role = child.role.padEnd(14);
      const name = child.isDirectory ? `\x1B[1;34m${child.name}/\x1B[0m` : formatColoredName(child);
      lines.push(`${tp} ${role} ${name}${textPreview}${meta}`);
    } else {
      if (child.isDirectory) {
        lines.push(`\x1B[1;34m${child.name}/\x1B[0m`);
      } else {
        lines.push(formatColoredName(child));
      }
    }
  }
  if (limit > 0 && offset + limit < total) {
    lines.push(`\x1B[90m... ${offset + 1}-${offset + children.length} of ${total} (--offset ${offset + limit} for next page)\x1B[0m`);
  } else if (offset > 0) {
    lines.push(`\x1B[90m... ${offset + 1}-${offset + children.length} of ${total}\x1B[0m`);
  }
  return refreshMsg + lines.join("\r\n");
}
async function listBrowserLevel(browserPath) {
  const allWindows = await chrome.windows.getAll({ populate: true });
  if (browserPath.length === 0) {
    const totalTabs = allWindows.reduce((sum, w) => sum + (w.tabs ?? []).filter(tabInScope).length, 0);
    const visibleWindows = allWindows.filter((w) => (w.tabs ?? []).some(tabInScope)).length;
    const lines = [
      `  \x1B[1;34mwindows/\x1B[0m       \x1B[90m(${visibleWindows} windows)\x1B[0m`,
      `  \x1B[1;34mtabs/\x1B[0m          \x1B[90m(${totalTabs} tabs)\x1B[0m`
    ];
    if (state.activeTabId) {
      try {
        const tab = await chrome.tabs.get(state.activeTabId);
        if (tabInScope(tab)) {
          lines.push("");
          lines.push(`  \x1B[90mActive tab: ${tab.id} — ${tab.title ?? "unknown"} (${tab.url ?? ""})\x1B[0m`);
        }
      } catch {
      }
    }
    return lines.join("\r\n");
  }
  if (browserPath[0] === "tabs") {
    const lines = [];
    if (groupMode === "isolated" && sessionGroupId !== null) {
      lines.push(`\x1B[36mAttached to '${sessionGroupName ?? sessionGroupId}' — showing this group's tabs only.\x1B[0m`);
    }
    lines.push(`  \x1B[90mID     TITLE                                URL                                    WIN\x1B[0m`);
    for (const win of allWindows) {
      for (const tab of win.tabs ?? []) {
        if (!tabInScope(tab)) continue;
        const current = tab.id === state.activeTabId ? " \x1B[32m*current\x1B[0m" : "";
        const active = tab.active ? "\x1B[33m*\x1B[0m" : " ";
        const id = String(tab.id ?? "?").padEnd(6);
        const title = (tab.title ?? "untitled").slice(0, 36).padEnd(36);
        const url = (tab.url ?? "").slice(0, 38).padEnd(38);
        const winId = String(win.id ?? "?");
        lines.push(`  ${active}${id} ${title} ${url} ${winId}${current}`);
      }
    }
    lines.push("");
    lines.push(`\x1B[90mUse 'cd <id>' or 'cd <url-pattern>' to enter a tab.\x1B[0m`);
    return lines.join("\r\n");
  }
  if (browserPath[0] === "windows" && browserPath.length === 1) {
    const lines = [];
    if (groupMode === "isolated" && sessionGroupId !== null) {
      lines.push(`\x1B[36mAttached to '${sessionGroupName ?? sessionGroupId}' — showing this group's tabs only.\x1B[0m`);
      lines.push("");
    }
    for (const win of allWindows) {
      const tabs = (win.tabs ?? []).filter(tabInScope);
      if (tabs.length === 0) continue;
      const focused = win.focused ? " \x1B[33m(focused)\x1B[0m" : "";
      const wtype = win.type ?? "normal";
      const typeTag = wtype === "normal" ? " \x1B[90m[normal]\x1B[0m" : ` \x1B[31m[${wtype} — cannot host a lane group]\x1B[0m`;
      lines.push(`\x1B[1;34mWindow ${win.id ?? "?"}\x1B[0m${focused}${typeTag}`);
      for (let ti = 0; ti < tabs.length; ti++) {
        const tab = tabs[ti];
        const isLast = ti === tabs.length - 1;
        const connector = isLast ? "└── " : "├── ";
        const active = tab.active ? "\x1B[33m*\x1B[0m" : " ";
        const current = tab.id === state.activeTabId ? " \x1B[32m*current\x1B[0m" : "";
        const id = String(tab.id ?? "?").padEnd(6);
        const title = (tab.title ?? "untitled").slice(0, 32).padEnd(32);
        const url = (tab.url ?? "").replace(/^https?:\/\//, "").slice(0, 30);
        lines.push(`${connector}${active}${id} ${title} \x1B[90m${url}\x1B[0m${current}`);
      }
      lines.push("");
    }
    lines.push(`\x1B[90mUse 'cd windows/<id>/<tab-id>' to enter a tab, or 'here' to jump to the active tab.\x1B[0m`);
    return lines.join("\r\n");
  }
  if (browserPath[0] === "windows" && browserPath.length === 2) {
    const windowId = parseInt(browserPath[1], 10);
    const win = allWindows.find((w) => w.id === windowId);
    if (!win) return `\x1B[31mWindow ${windowId} not found.\x1B[0m`;
    const lines = [
      `  \x1B[90mID     TITLE                                URL\x1B[0m`
    ];
    for (const tab of win.tabs ?? []) {
      if (!tabInScope(tab)) continue;
      const current = tab.id === state.activeTabId ? " \x1B[32m*current\x1B[0m" : "";
      const id = String(tab.id ?? "?").padEnd(6);
      const title = (tab.title ?? "untitled").slice(0, 36).padEnd(36);
      const url = (tab.url ?? "").slice(0, 38);
      lines.push(`  ${id} ${title} ${url}${current}`);
    }
    lines.push("");
    lines.push(`\x1B[90mUse 'cd <id>' or 'cd <url-pattern>' to enter a tab.\x1B[0m`);
    return lines.join("\r\n");
  }
  return `\x1B[31mInvalid browser path.\x1B[0m`;
}
async function listBrowserLevelJson(browserPath) {
  const allWindows = await chrome.windows.getAll({ populate: true });
  if (browserPath.length === 0 || browserPath[0] === "tabs") {
    const tabs = [];
    for (const win of allWindows) {
      for (const tab of win.tabs ?? []) {
        if (!tabInScope(tab)) continue;
        tabs.push({
          id: tab.id,
          title: tab.title ?? "untitled",
          url: tab.url ?? "",
          windowId: win.id,
          active: tab.active,
          current: tab.id === state.activeTabId
        });
      }
    }
    return JSON.stringify({ tabs });
  }
  if (browserPath[0] === "windows") {
    const windows = [];
    for (const win of allWindows) {
      const tabs = (win.tabs ?? []).filter(tabInScope).map((tab) => ({
        id: tab.id,
        title: tab.title ?? "untitled",
        url: tab.url ?? "",
        active: tab.active,
        current: tab.id === state.activeTabId
      }));
      windows.push({ id: win.id, type: win.type ?? "normal", focused: win.focused, tabs });
    }
    return JSON.stringify({ windows });
  }
  return JSON.stringify({ error: "Invalid browser path" });
}
async function handleTabs() {
  return await listBrowserLevel(["tabs"]);
}
async function handleWindows() {
  return await listBrowserLevel(["windows"]);
}
function formatColoredName(node) {
  switch (node.role) {
    case "button":
      return `\x1B[1;32m${node.name}\x1B[0m`;
    case "link":
      return `\x1B[1;35m${node.name}\x1B[0m`;
    case "textbox":
    case "searchbox":
    case "combobox":
      return `\x1B[1;33m${node.name}\x1B[0m`;
    case "checkbox":
    case "radio":
    case "switch":
      return `\x1B[1;36m${node.name}\x1B[0m`;
    case "heading":
      return `\x1B[1;37m${node.name}\x1B[0m`;
    case "img":
    case "image":
      return `\x1B[90m${node.name}\x1B[0m`;
    default:
      return `\x1B[37m${node.name}\x1B[0m`;
  }
}
async function handleCd(args) {
  let target = args.length > 0 ? args[0] : "";
  try {
    target = await expandPathVariable(target);
  } catch (err) {
    return `\x1B[31m${err.message}\x1B[0m`;
  }
  if (target === "/" || target === "~" || target === "") {
    state.path = [];
    return "";
  }
  if (target.startsWith("~/")) {
    state.path = [];
    const afterTilde = target.slice(2);
    if (!afterTilde) return "";
    const segments2 = afterTilde.split("/").filter(Boolean);
    return await navigateSegments(segments2);
  }
  const segments = target.split("/").filter(Boolean);
  return await navigateSegments(segments);
}
async function navigateSegments(segments) {
  for (const segment of segments) {
    if (segment === ".") continue;
    if (segment === "..") {
      if (state.path.length === 0) {
        continue;
      }
      const tabId = getTabIdFromPath(state.path);
      const domStart = getDomStartIndex(state.path);
      if (tabId !== null && domStart >= 0 && state.path.length > domStart) {
        state.path.pop();
        state.axNodeIds.pop();
        if (state.path.length === domStart) {
          state.path.pop();
          state.axNodeIds = [];
        }
      } else {
        state.path.pop();
        state.axNodeIds = [];
      }
      continue;
    }
    const result = await navigateOneSegment(segment);
    if (result) return result;
  }
  return "";
}
async function navigateOneSegment(segment) {
  const tabId = getTabIdFromPath(state.path);
  if (tabId !== null) {
    if (state.activeTabId !== tabId || nodeMap.size === 0) {
      try {
        await cdpSwitchToTab(tabId);
      } catch (err) {
        state.path = [];
        state.axNodeIds = [];
        return `\x1B[31mFailed to attach to tab ${tabId}: ${err.message} — returned to ~\x1B[0m`;
      }
    }
    await ensureFreshTree();
    const currentId = getCurrentNodeId();
    const match = findChildByName(currentId, segment, nodeMap);
    if (!match) {
      const siblings = getChildVFSNodes(currentId, nodeMap).filter((c) => c.isDirectory).slice(0, 12).map((c) => c.name);
      const sibList = siblings.length === 0 ? "\r\n\x1B[90m  (no subdirectories at this level — try 'tree' to see the structure)\x1B[0m" : `\r
\x1B[90m  Available here: ${siblings.join(", ")}${siblings.length === 12 ? ", …" : ""}\x1B[0m\r
\x1B[90m  Run 'tree' to see deeper paths, then cd with the full path.\x1B[0m`;
      return `\x1B[31mcd: ${segment}: No such directory\x1B[0m${sibList}`;
    }
    if (!match.isDirectory) {
      return `\x1B[31mcd: ${segment}: Not a directory (type: [x] ${match.role})\x1B[0m`;
    }
    state.path.push(match.name);
    state.axNodeIds.push(match.axNodeId);
    return "";
  }
  const depth = state.path.length;
  if (depth === 0) {
    if (segment === "tabs" || segment === "windows") {
      state.path.push(segment);
      return "";
    }
    return `\x1B[31mcd: ${segment}: No such directory (try 'tabs' or 'windows')\x1B[0m`;
  }
  if (state.path[0] === "tabs" && depth === 1) {
    return await enterTab(segment);
  }
  if (state.path[0] === "windows" && depth === 1) {
    const windowId = parseInt(segment, 10);
    if (isNaN(windowId)) {
      return `\x1B[31mcd: ${segment}: Invalid window ID\x1B[0m`;
    }
    try {
      const win = await chrome.windows.get(windowId, { populate: true });
      if (!win) return `\x1B[31mcd: ${segment}: Window not found\x1B[0m`;
      state.path.push(segment);
      return "";
    } catch {
      return `\x1B[31mcd: ${segment}: Window not found\x1B[0m`;
    }
  }
  if (state.path[0] === "windows" && depth === 2) {
    return await enterTab(segment);
  }
  return `\x1B[31mcd: ${segment}: Cannot navigate deeper\x1B[0m`;
}
function undebuggableUrl(url) {
  return /^(chrome|chrome-untrusted|devtools|edge|brave|view-source):/i.test(url.trim());
}
async function enterTab(target) {
  try {
    const tab = await resolveTabTarget(target);
    if (!tab?.id) return `\x1B[31mcd: Tab has no ID.\x1B[0m`;
    if (groupMode === "isolated") {
      if (sessionGroupId === null) {
        return "\x1B[31mcd: isolated mode has no group bound. Run 'group detach' or 'group new'.\x1B[0m";
      }
      if (sessionGroupDisrupted) {
        return "\x1B[31mcd: the session group was closed or changed externally. Run 'group detach' or 'group new'.\x1B[0m";
      }
      if (tab.groupId !== sessionGroupId) {
        return `\x1B[31mcd: tab ${tab.id} is outside the session group (id ${sessionGroupId}). Commands are confined to the group — run 'group detach' to leave isolated mode.\x1B[0m`;
      }
    }
    const tabUrl = tab.url ?? tab.pendingUrl ?? "";
    if (undebuggableUrl(tabUrl)) {
      return `\x1B[31mcd: tab ${tab.id} is a browser-internal page (${tabUrl}) that Chrome won't let DOMShell inspect. Run 'tabs' and pick a regular web page.\x1B[0m`;
    }
    const { nodeCount, iframeCount } = await cdpSwitchToTab(tab.id);
    state.path.push(String(tab.id));
    const title = tab.title ?? "unknown";
    const url = tab.url ?? "unknown";
    const lines = [
      `\x1B[32m✓ Entered tab ${tab.id}\x1B[0m`,
      `  \x1B[37mTitle: ${title}\x1B[0m`,
      `  \x1B[37mURL:   ${url}\x1B[0m`,
      `  \x1B[90mAX Nodes: ${nodeCount}\x1B[0m`
    ];
    if (iframeCount > 0) {
      lines.push(`  \x1B[90mIframes: ${iframeCount}\x1B[0m`);
    }
    lines.push("");
    return lines.join("\r\n");
  } catch (err) {
    const m = String(err?.message ?? err);
    if (/cannot access|chrome:\/\/|devtools|cannot be debugged|detached/i.test(m)) {
      return `\x1B[31mcd: that tab can't be inspected by DOMShell (${m}). It is likely a browser-internal page — run 'tabs' and pick a regular web page.\x1B[0m`;
    }
    return `\x1B[31mcd: ${m}\x1B[0m`;
  }
}
async function handleHere() {
  const lastFocused = await chrome.windows.getLastFocused({ populate: true });
  const activeTab = lastFocused.tabs?.find((t) => t.active);
  if (!activeTab?.id) {
    return "\x1B[31mNo active tab found.\x1B[0m";
  }
  if (state.activeTabId === activeTab.id && isInsideTab()) {
    return `Already in tab ${activeTab.id} — ${activeTab.title ?? "unknown"}`;
  }
  state.path = ["tabs"];
  return await enterTab(String(activeTab.id));
}
function handlePwd() {
  if (state.path.length === 0) return "~";
  return "~/" + state.path.join("/");
}
async function handleCat(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  const jsonMode = pa.flags.has("--json");
  const targetName = pa.positional[0];
  if (!targetName) {
    return "\x1B[31mUsage: cat <name> (see cat --help)\x1B[0m";
  }
  const currentId = getCurrentNodeId();
  const match = resolveByPath(currentId, targetName, nodeMap);
  if (!match) {
    return `\x1B[31mcat: ${targetName}: No such file or directory\x1B[0m`;
  }
  if (jsonMode) {
    const obj = {
      name: match.name,
      role: match.role,
      type: match.isDirectory ? "directory" : INTERACTIVE_ROLES.has(match.role) ? "interactive" : "static",
      axNodeId: match.axNodeId
    };
    if (match.value) obj.value = match.value;
    if (match.isDirectory) {
      obj.childCount = getChildVFSNodes(match.axNodeId, nodeMap).length;
    }
    if (match.backendDOMNodeId) {
      obj.backendDOMNodeId = match.backendDOMNodeId;
      try {
        const props = await cdp.getElementProperties(match.backendDOMNodeId);
        if (props.tag) obj.tag = props.tag;
        if (props.href) obj.href = props.href;
        if (props.src) obj.src = props.src;
        if (props.id) obj.id = props.id;
        if (props.class) obj.class = props.class;
        if (props.alt) obj.alt = props.alt;
        if (props.title) obj.title = props.title;
        if (props.placeholder) obj.placeholder = props.placeholder;
        if (props.name) obj.domName = props.name;
        if (props.action) obj.action = props.action;
        if (props.outerHTML) obj.html = props.outerHTML;
      } catch {
      }
      try {
        const text = await cdp.getTextContent(match.backendDOMNodeId);
        if (text.trim()) obj.text = text.trim();
      } catch {
      }
      try {
        const visible = await cdp.getInnerText(match.backendDOMNodeId);
        if (visible.trim() && visible.trim() !== (obj.text || "")) obj.visibleText = visible.trim();
      } catch {
      }
    }
    return JSON.stringify(obj);
  }
  const tp = typePrefix(match);
  const lines = [];
  lines.push(`\x1B[1;36m--- ${match.name} ---\x1B[0m`);
  lines.push(`  \x1B[33mRole:\x1B[0m  ${match.role}`);
  lines.push(`  \x1B[33mType:\x1B[0m  ${tp} ${match.isDirectory ? "directory" : INTERACTIVE_ROLES.has(match.role) ? "interactive" : "static"}`);
  lines.push(`  \x1B[33mAXID:\x1B[0m  ${match.axNodeId}`);
  if (match.backendDOMNodeId) {
    lines.push(`  \x1B[33mDOM:\x1B[0m   backend#${match.backendDOMNodeId}`);
  }
  if (match.value) {
    lines.push(`  \x1B[33mValue:\x1B[0m ${match.value}`);
  }
  if (match.isDirectory) {
    const childCount = getChildVFSNodes(match.axNodeId, nodeMap).length;
    lines.push(`  \x1B[33mChildren:\x1B[0m ${childCount}`);
  }
  if (match.backendDOMNodeId) {
    let props = {};
    try {
      props = await cdp.getElementProperties(match.backendDOMNodeId);
      if (props.tag) {
        lines.push(`  \x1B[33mTag:\x1B[0m   <${props.tag}>`);
      }
      if (props.href) {
        lines.push(`  \x1B[33mURL:\x1B[0m   \x1B[4m${props.href}\x1B[0m`);
      }
      if (props.src) {
        lines.push(`  \x1B[33mSrc:\x1B[0m   ${props.src}`);
      }
      if (props.action) {
        lines.push(`  \x1B[33mAction:\x1B[0m ${props.action}`);
      }
      if (props.id) {
        lines.push(`  \x1B[33mID:\x1B[0m    ${props.id}`);
      }
      if (props.class) {
        lines.push(`  \x1B[33mClass:\x1B[0m ${props.class.slice(0, 120)}`);
      }
      if (props.alt) {
        lines.push(`  \x1B[33mAlt:\x1B[0m   ${props.alt}`);
      }
      if (props.title) {
        lines.push(`  \x1B[33mTitle:\x1B[0m ${props.title}`);
      }
      if (props.placeholder) {
        lines.push(`  \x1B[33mPlaceholder:\x1B[0m ${props.placeholder}`);
      }
      if (props.target) {
        lines.push(`  \x1B[33mTarget:\x1B[0m ${props.target}`);
      }
      if (props.name) {
        lines.push(`  \x1B[33mName:\x1B[0m  ${props.name}`);
      }
    } catch {
    }
    let textContent = "";
    try {
      textContent = await cdp.getTextContent(match.backendDOMNodeId);
      if (textContent.trim()) {
        lines.push(`  \x1B[33mText:\x1B[0m`);
        const wrapped = textContent.trim().slice(0, 500);
        lines.push(`  ${wrapped}`);
        if (textContent.length > 500) {
          lines.push(`  \x1B[90m... (${textContent.length} chars total)\x1B[0m`);
        }
      }
    } catch {
    }
    try {
      const visibleText = await cdp.getInnerText(match.backendDOMNodeId);
      if (visibleText.trim() && visibleText.trim() !== textContent.trim()) {
        lines.push(`  \x1B[33mVisibleText:\x1B[0m`);
        const wrapped = visibleText.trim().slice(0, 500);
        lines.push(`  ${wrapped}`);
        if (visibleText.length > 500) {
          lines.push(`  \x1B[90m... (${visibleText.length} chars total)\x1B[0m`);
        }
      }
    } catch {
    }
    if (props.outerHTML) {
      lines.push(`  \x1B[33mHTML:\x1B[0m`);
      lines.push(`  \x1B[90m${props.outerHTML}\x1B[0m`);
    }
  }
  return lines.join("\r\n");
}
async function handleText(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  const maxLength = pa.named["-n"] ? parseInt(pa.named["-n"], 10) : 0;
  const withLinks = pa.flags.has("--links");
  let backendId;
  let targetName = "current directory";
  if (pa.positional.length > 0) {
    const name = pa.positional[0];
    const currentId = getCurrentNodeId();
    const match = resolveByPath(currentId, name, nodeMap);
    if (!match) {
      return `\x1B[31mtext: ${name}: No such file or directory\x1B[0m`;
    }
    backendId = match.backendDOMNodeId;
    targetName = match.name;
  } else {
    const currentId = getCurrentNodeId();
    const node = nodeMap.get(currentId);
    backendId = node?.backendDOMNodeId;
    const domSegs = getDomSegments();
    targetName = domSegs.length > 0 ? domSegs[domSegs.length - 1] : "/";
  }
  if (!backendId) {
    return `\x1B[31mtext: ${targetName}: No DOM node backing (AX-only node)\x1B[0m`;
  }
  try {
    let text = withLinks ? await cdp.getTextContentWithLinks(backendId) : await cdp.getTextContent(backendId);
    text = text.trim();
    if (!text) {
      return `\x1B[33m(no text content in ${targetName})\x1B[0m`;
    }
    const lines = [];
    const header = withLinks ? `Text (with links): ${targetName}` : `Text: ${targetName}`;
    lines.push(`\x1B[1;36m--- ${header} ---\x1B[0m`);
    if (maxLength > 0 && text.length > maxLength) {
      lines.push(text.slice(0, maxLength));
      lines.push(`\x1B[90m... (${text.length} chars total, showing first ${maxLength})\x1B[0m`);
    } else {
      lines.push(text);
      lines.push(`\x1B[90m(${text.length} chars)\x1B[0m`);
    }
    return lines.join("\r\n");
  } catch (err) {
    return `\x1B[31mtext: Error extracting text: ${err.message}\x1B[0m`;
  }
}
async function handleClick(args) {
  ensureInsideTab();
  await ensureFreshTree();
  if (args.length === 0) {
    return "\x1B[31mUsage: click <name> (see click --help)\x1B[0m";
  }
  const targetName = args[0];
  const currentId = getCurrentNodeId();
  const match = resolveByPath(currentId, targetName, nodeMap);
  if (!match) {
    return `\x1B[31mclick: ${targetName}: No such element\x1B[0m`;
  }
  if (!match.backendDOMNodeId) {
    return `\x1B[31mclick: ${targetName}: No DOM node backing (AX-only node)\x1B[0m`;
  }
  try {
    await cdp.clickByCoordinates(match.backendDOMNodeId);
    treeStale = true;
    return `\x1B[32m✓ Clicked: ${match.name} (${match.role})\x1B[0m\r
\x1B[90m(tree will auto-refresh on next command)\x1B[0m`;
  } catch {
    try {
      await cdp.clickByBackendNodeId(match.backendDOMNodeId);
      treeStale = true;
      return `\x1B[32m✓ Clicked (synthetic fallback): ${match.name} (${match.role})\x1B[0m\r
\x1B[90m(tree will auto-refresh on next command)\x1B[0m`;
    } catch (err) {
      return `\x1B[31mclick failed: ${err.message}\x1B[0m`;
    }
  }
}
async function handleFocus(args) {
  ensureInsideTab();
  await ensureFreshTree();
  if (args.length === 0) {
    return "\x1B[31mUsage: focus <name> (see focus --help)\x1B[0m";
  }
  const targetName = args[0];
  const currentId = getCurrentNodeId();
  const match = resolveByPath(currentId, targetName, nodeMap);
  if (!match) {
    return `\x1B[31mfocus: ${targetName}: No such element\x1B[0m`;
  }
  if (!match.backendDOMNodeId) {
    return `\x1B[31mfocus: ${targetName}: No DOM node backing\x1B[0m`;
  }
  await cdp.focusByBackendNodeId(match.backendDOMNodeId);
  return `\x1B[32m✓ Focused: ${match.name}\x1B[0m`;
}
async function handleScroll(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  if (pa.positional.length > 0 && pa.positional[0] !== "up" && pa.positional[0] !== "down") {
    const name = pa.positional[0];
    const currentId = getCurrentNodeId();
    const match = resolveByPath(currentId, name, nodeMap);
    if (!match) return `\x1B[31mscroll: ${name}: No such element\x1B[0m`;
    if (!match.backendDOMNodeId) return `\x1B[31mscroll: ${name}: No DOM node backing\x1B[0m`;
    await cdp.scrollIntoView(match.backendDOMNodeId);
    treeStale = true;
    return `\x1B[32m✓ Scrolled into view: ${match.name}\x1B[0m`;
  }
  const direction = pa.positional[0] || "down";
  const amount = pa.positional[1] ? parseFloat(pa.positional[1]) : 1;
  const forceWindow = pa.flags.has("--window");
  let fromBackendId;
  if (!forceWindow) {
    const currentId = getCurrentNodeId();
    const cursorNode = nodeMap.get(currentId);
    if (cursorNode?.backendDOMNodeId) fromBackendId = cursorNode.backendDOMNodeId;
  }
  const info = await cdp.scrollPage(direction, amount, fromBackendId);
  treeStale = true;
  const maxScroll = info.scrollHeight - info.viewportHeight;
  const pct = maxScroll > 0 ? Math.round(info.scrollY / maxScroll * 100) : 0;
  const containerNote = info.container === "inner" ? " (inner container)" : "";
  return `\x1B[32m✓ Scrolled ${direction} ${amount} viewport(s)${containerNote}\x1B[0m\r
\x1B[90mPosition: ${info.scrollY}/${info.scrollHeight}px (${pct}%)\x1B[0m`;
}
async function handleJs(rawCode) {
  ensureInsideTab();
  const code = rawCode.trim();
  if (!code) {
    return "\x1B[31mUsage: js <expression> (see js --help)\x1B[0m";
  }
  const { value, type } = await cdp.evaluateJs(code);
  if (type === "undefined" || value === void 0) {
    return "\x1B[90mundefined\x1B[0m";
  }
  let output;
  if (typeof value === "string") {
    output = value;
  } else {
    try {
      output = JSON.stringify(value, null, 2);
    } catch {
      output = String(value);
    }
  }
  if (output.length > 1e4) {
    output = output.slice(0, 1e4) + `
\x1B[33m... truncated (${output.length} chars total)\x1B[0m`;
  }
  return output;
}
async function handleFunctions(args) {
  ensureInsideTab();
  const pa = parseArgs(args);
  const pattern = pa.positional[0] || "";
  const json = pa.flags.has("--json");
  const code = `
    (() => {
      const fns = [];
      for (const k of Object.keys(window)) {
        try {
          if (typeof window[k] === 'function' && window.hasOwnProperty(k)) {
            const f = window[k];
            fns.push({ name: k, arity: f.length, params: f.toString().match(/\\(([^)]*)\\)/)?.[1] || '' });
          }
        } catch {}
      }
      return fns.sort((a, b) => a.name.localeCompare(b.name));
    })()
  `;
  const { value } = await cdp.evaluateJs(code);
  if (!Array.isArray(value)) return "\x1B[90m(no functions found)\x1B[0m";
  let filtered = value;
  if (pattern) {
    const lp = pattern.toLowerCase();
    filtered = filtered.filter((f) => f.name.toLowerCase().includes(lp));
  }
  if (filtered.length === 0) {
    return pattern ? `\x1B[90m(no functions matching '${pattern}')\x1B[0m` : "\x1B[90m(no functions found)\x1B[0m";
  }
  if (json) {
    return JSON.stringify(filtered);
  }
  const lines = [`\x1B[1;36mFunctions (${filtered.length}):\x1B[0m`];
  for (const f of filtered) {
    const params = f.params ? `(${f.params})` : `()`;
    lines.push(`  \x1B[32m${f.name}\x1B[0m${params}`);
  }
  return lines.join("\r\n");
}
async function handleCall(args) {
  ensureInsideTab();
  if (args.length === 0) {
    return "\x1B[31mUsage: call <functionName> [arg1] [arg2] ...\x1B[0m";
  }
  const funcName = args[0];
  const callArgs = args.slice(1);
  const jsArgs = callArgs.map((a) => {
    try {
      JSON.parse(a);
      return a;
    } catch {
      return JSON.stringify(a);
    }
  });
  const code = `(async () => {
    const fn = window[${JSON.stringify(funcName)}];
    if (typeof fn !== 'function') throw new Error(${JSON.stringify(funcName)} + ' is not a function');
    return await fn(${jsArgs.join(", ")});
  })()`;
  const { value, type } = await cdp.evaluateJs(code);
  if (type === "undefined" || value === void 0) {
    return "\x1B[90mundefined\x1B[0m";
  }
  let output;
  if (typeof value === "string") {
    output = value;
  } else {
    try {
      output = JSON.stringify(value, null, 2);
    } catch {
      output = String(value);
    }
  }
  if (output.length > 1e4) {
    output = output.slice(0, 1e4) + `
\x1B[33m... truncated (${output.length} chars total)\x1B[0m`;
  }
  return output;
}
async function handleWatch(rawArgs) {
  const args = rawArgs.trim();
  if (!args) return "\x1B[31mUsage: watch <command> [--interval N] [--times N] [--until-change]\x1B[0m";
  let interval = 2;
  let times = 5;
  let untilChange = false;
  let innerCmd = args;
  const intervalMatch = args.match(/--interval\s+(\d+(?:\.\d+)?)/);
  if (intervalMatch) {
    interval = Math.max(0.5, parseFloat(intervalMatch[1]));
    innerCmd = innerCmd.replace(intervalMatch[0], "");
  }
  const timesMatch = args.match(/--times\s+(\d+)/);
  if (timesMatch) {
    times = Math.min(100, Math.max(1, parseInt(timesMatch[1], 10)));
    innerCmd = innerCmd.replace(timesMatch[0], "");
  }
  if (/--until-change/.test(innerCmd)) {
    untilChange = true;
    innerCmd = innerCmd.replace(/--until-change/, "");
    if (!timesMatch) times = 20;
  }
  innerCmd = innerCmd.trim();
  if (!innerCmd) return "\x1B[31mwatch: no command specified\x1B[0m";
  const results = [];
  const start = Date.now();
  const maxMs = 12e4;
  let prevOutput = null;
  for (let i = 0; i < times; i++) {
    if (Date.now() - start > maxMs) {
      results.push(`\x1B[33m--- watch: time limit reached (${i}/${times} iterations) ---\x1B[0m`);
      break;
    }
    const output = await executeCommand(innerCmd);
    if (untilChange) {
      if (prevOutput !== null && output !== prevOutput) {
        results.push(`\x1B[1;32m--- Change detected at iteration ${i + 1} ---\x1B[0m`);
        results.push(`\x1B[33mBefore:\x1B[0m ${prevOutput}`);
        results.push(`\x1B[33mAfter:\x1B[0m  ${output}`);
        return results.join("\r\n");
      }
      prevOutput = output;
    } else {
      results.push(`\x1B[1;36m--- Iteration ${i + 1}/${times} ---\x1B[0m`);
      results.push(output);
    }
    if (i < times - 1 && Date.now() - start + interval * 1e3 < maxMs) {
      await new Promise((r) => setTimeout(r, interval * 1e3));
    }
  }
  if (untilChange) {
    results.push(`\x1B[33m--- No change detected after ${times} iterations ---\x1B[0m`);
    if (prevOutput !== null) results.push(`\x1B[33mLast value:\x1B[0m ${prevOutput}`);
  }
  return results.join("\r\n");
}
async function handleFor(rawArgs) {
  const args = rawArgs.trim();
  if (!args) return "\x1B[31mUsage: for <source-cmd> : <action-template>\x1B[0m";
  const sepIdx = args.lastIndexOf(" : ");
  if (sepIdx === -1) {
    return "\x1B[31mfor: missing ' : ' separator. Usage: for <source-cmd> : <action-template>\x1B[0m";
  }
  const sourceCmd = args.slice(0, sepIdx).trim();
  const template = args.slice(sepIdx + 3).trim();
  if (!sourceCmd) return "\x1B[31mfor: empty source command\x1B[0m";
  if (!template) return "\x1B[31mfor: empty action template\x1B[0m";
  const sourceOutput = await executeCommand(sourceCmd);
  const items = sourceOutput.split(/\r?\n/).map((line) => {
    let s = stripAnsi(line).trim();
    s = s.replace(/^\[.\]\s*/, "");
    s = s.replace(/\s*\([^)]+\)\s*$/, "");
    s = s.replace(/\/$/, "");
    return s;
  }).filter(Boolean);
  if (items.length === 0) return "\x1B[90m(no items from source command)\x1B[0m";
  const maxItems = 50;
  const maxMs = 12e4;
  const start = Date.now();
  const results = [];
  for (let i = 0; i < Math.min(items.length, maxItems); i++) {
    if (Date.now() - start > maxMs) {
      results.push(`\x1B[33m--- for: time limit reached (${i}/${items.length} items) ---\x1B[0m`);
      break;
    }
    const cmd = template.replace(/\{\}/g, items[i]);
    results.push(`\x1B[90m> ${cmd}\x1B[0m`);
    const output = await executeCommand(cmd);
    results.push(output);
  }
  if (items.length > maxItems) {
    results.push(`\x1B[33m--- for: capped at ${maxItems} items (${items.length} total) ---\x1B[0m`);
  }
  return results.join("\r\n");
}
async function handleScript(rawArgs) {
  const parts = parseCommandLine(rawArgs);
  const sub = parts[0]?.toLowerCase();
  if (!sub || sub === "list") {
    const names = Object.keys(scripts);
    if (names.length === 0) return "\x1B[90m(no saved scripts)\x1B[0m";
    const lines = ["\x1B[1;36mScripts:\x1B[0m"];
    for (const name of names) {
      lines.push(`  \x1B[32m${name}\x1B[0m  (${scripts[name].length} commands)`);
    }
    return lines.join("\r\n");
  }
  if (sub === "save") {
    const name = parts[1];
    if (!name) return "\x1B[31mscript save: specify a name\x1B[0m";
    const rest = rawArgs.trim().slice(rawArgs.trim().indexOf(name) + name.length).trim();
    if (!rest) return "\x1B[31mscript save: specify commands separated by ' ; '\x1B[0m";
    const cmds = rest.split(/\s*;\s*/).filter(Boolean);
    if (cmds.length === 0) return "\x1B[31mscript save: no commands found\x1B[0m";
    scripts[name] = cmds;
    persistState();
    return `\x1B[32m✓ Script '${name}' saved (${cmds.length} commands).\x1B[0m`;
  }
  if (sub === "show") {
    const name = parts[1];
    if (!name) return "\x1B[31mscript show: specify a script name\x1B[0m";
    if (!scripts[name]) return `\x1B[31mscript: '${name}' not found\x1B[0m`;
    const lines = [`\x1B[1;36mScript '${name}':\x1B[0m`];
    for (let i = 0; i < scripts[name].length; i++) {
      lines.push(`  ${i + 1}. ${scripts[name][i]}`);
    }
    return lines.join("\r\n");
  }
  if (sub === "run") {
    const name = parts[1];
    if (!name) return "\x1B[31mscript run: specify a script name\x1B[0m";
    if (!scripts[name]) return `\x1B[31mscript: '${name}' not found\x1B[0m`;
    const scriptArgs = parts.slice(2);
    const cmds = scripts[name];
    const results = [];
    const start = Date.now();
    const maxMs = 12e4;
    for (let i = 0; i < cmds.length; i++) {
      if (Date.now() - start > maxMs) {
        results.push(`\x1B[33m--- script: time limit reached (${i}/${cmds.length} commands) ---\x1B[0m`);
        break;
      }
      let cmd = cmds[i];
      if (scriptArgs.length > 0) {
        cmd = cmd.replace(/\$#/g, String(scriptArgs.length));
        cmd = cmd.replace(/\$0/g, name);
        for (let a = scriptArgs.length; a >= 1; a--) {
          cmd = cmd.replace(new RegExp("\\$" + a, "g"), scriptArgs[a - 1]);
        }
      }
      results.push(`\x1B[90m$ ${cmd}\x1B[0m`);
      const output = await executeCommand(cmd);
      results.push(output);
    }
    return results.join("\r\n");
  }
  if (sub === "delete") {
    const name = parts[1];
    if (!name) return "\x1B[31mscript delete: specify a script name\x1B[0m";
    if (!scripts[name]) return `\x1B[31mscript: '${name}' not found\x1B[0m`;
    delete scripts[name];
    persistState();
    return `\x1B[32m✓ Script '${name}' deleted.\x1B[0m`;
  }
  return `\x1B[31mscript: unknown subcommand '${sub}'. Use: list, save, show, run, delete\x1B[0m`;
}
function cleanGroupName(title) {
  const t = (title ?? "").replace(/^\u{1F41A}\s*/u, "").trim();
  return t || "group";
}
function tabInScope(tab) {
  if (groupMode !== "isolated" || sessionGroupId === null) return true;
  return tab.groupId === sessionGroupId;
}
function currentPrompt() {
  const host = groupMode === "isolated" && sessionGroupName ? sessionGroupName : "shell";
  return `\x1B[1;32mdom\x1B[0m@\x1B[1;34m${host}\x1B[0m:\x1B[1;33m$\x1B[0m `;
}
async function maybeAutoAttach() {
  if (groupMode === "isolated") return;
  try {
    const winId = currentSessionWindowId();
    const win = winId !== null ? await chrome.windows.get(winId, { populate: true }) : await chrome.windows.getLastFocused({ populate: true });
    const activeTab = win.tabs?.find((t) => t.active);
    if (!activeTab || activeTab.groupId === void 0 || activeTab.groupId < 0) return;
    const g = await chrome.tabGroups.get(activeTab.groupId);
    groupMode = "isolated";
    sessionGroupId = activeTab.groupId;
    sessionGroupName = cleanGroupName(g.title);
    sessionGroupDisrupted = false;
    persistState();
  } catch {
  }
}
async function handleGroup(args) {
  const sub = (args[0] || "").toLowerCase();
  if (!sub || sub === "status") return await groupStatus();
  if (sub === "new") return await groupNew(args.slice(1));
  if (sub === "attach") return await groupAttach(args.slice(1));
  if (sub === "detach") return await groupDetach();
  if (sub === "close") return await groupClose(args.slice(1));
  if (sub === "list") return await groupList();
  return `\x1B[31mgroup: unknown subcommand '${sub}'. Use: new, attach, detach, close, list\x1B[0m`;
}
async function groupStatus() {
  if (groupMode === "shared") {
    return [
      "\x1B[1;36mGroup mode:\x1B[0m \x1B[37mshared\x1B[0m — operating on the general browser",
      "\x1B[90mRun 'group new [name]' to work in an isolated tab group.\x1B[0m"
    ].join("\r\n");
  }
  if (sessionGroupId === null) {
    return "\x1B[31mgroup: isolated mode with no group bound. Run 'group detach' to reset.\x1B[0m";
  }
  try {
    const g = await chrome.tabGroups.get(sessionGroupId);
    const tabs = await chrome.tabs.query({ groupId: sessionGroupId });
    return [
      "\x1B[1;36mGroup mode:\x1B[0m \x1B[32misolated\x1B[0m",
      `  \x1B[37mGroup: ${g.title ?? "(untitled)"}  [id ${sessionGroupId}]\x1B[0m`,
      `  \x1B[37mTabs:  ${tabs.length}\x1B[0m`,
      "  \x1B[90mEvery command is confined to this group.\x1B[0m"
    ].join("\r\n");
  } catch {
    sessionGroupDisrupted = true;
    return `\x1B[31mgroup: the session group (id ${sessionGroupId}) no longer exists. Run 'group detach' to return to shared mode, or 'group new'.\x1B[0m`;
  }
}
async function groupNew(rest) {
  const previousGroupId = groupMode === "isolated" && sessionGroupId !== null && !sessionGroupDisrupted ? sessionGroupId : null;
  let workingUrl = "about:blank";
  const urlIdx = rest.indexOf("--url");
  if (urlIdx !== -1 && rest[urlIdx + 1]) {
    workingUrl = rest[urlIdx + 1];
    rest = [...rest.slice(0, urlIdx), ...rest.slice(urlIdx + 2)];
  }
  let targetWindowId;
  const winIdx = rest.indexOf("--window");
  if (winIdx !== -1 && rest[winIdx + 1]) {
    const wid = parseInt(rest[winIdx + 1], 10);
    rest = [...rest.slice(0, winIdx), ...rest.slice(winIdx + 2)];
    if (Number.isNaN(wid)) {
      return "\x1B[31mgroup new: --window expects a numeric window id (see 'windows').\x1B[0m";
    }
    try {
      const w = await chrome.windows.get(wid);
      if (w.type !== "normal") {
        return `\x1B[31mgroup new: window ${wid} is a '${w.type}' window; a lane group can only be created in a normal window. Run 'windows' to find a [normal] one.\x1B[0m`;
      }
      targetWindowId = wid;
    } catch {
      return `\x1B[31mgroup new: window ${wid} not found. Run 'windows' to list open windows.\x1B[0m`;
    }
  }
  const name = rest.join(" ").trim();
  const createProps = { url: workingUrl, active: false };
  if (targetWindowId !== void 0) createProps.windowId = targetWindowId;
  let tab;
  try {
    tab = await chrome.tabs.create(createProps);
  } catch (err) {
    const where = targetWindowId !== void 0 ? ` in window ${targetWindowId}` : "";
    return `\x1B[31mgroup new: failed to create the working tab${where}: ${err?.message ?? err}\x1B[0m`;
  }
  if (!tab.id) return "\x1B[31mgroup new: failed to create a working tab.\x1B[0m";
  createdTabIds.add(tab.id);
  let gid;
  try {
    gid = await chrome.tabs.group(
      tab.windowId !== void 0 ? { tabIds: [tab.id], createProperties: { windowId: tab.windowId } } : { tabIds: [tab.id] }
    );
  } catch (err) {
    return `\x1B[31mgroup new: failed to create group: ${err.message}\x1B[0m`;
  }
  const title = name ? `🐚 ${name}` : `🐚 DOMShell ${++groupSeq}`;
  try {
    await chrome.tabGroups.update(gid, { title, color: "cyan" });
  } catch {
  }
  createdGroupIds.add(gid);
  groupMode = "isolated";
  sessionGroupId = gid;
  sessionGroupName = cleanGroupName(title);
  sessionGroupDisrupted = false;
  if (workingUrl !== "about:blank") {
    await new Promise((resolve) => {
      const listener = (id, info) => {
        if (id === tab.id && info.status === "complete") {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
      setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }, 5e3);
    });
    try {
      await cdpSwitchToTab(tab.id);
      state.path = ["tabs", String(tab.id)];
    } catch {
      state.path = ["tabs"];
      state.axNodeIds = [];
    }
  } else {
    state.path = ["tabs"];
    state.axNodeIds = [];
  }
  persistState();
  const lines = [
    `\x1B[32m✓ Created isolated group '${title}'  [id ${gid}]\x1B[0m`,
    `  \x1B[37mWorking tab: ${tab.id}\x1B[0m`
  ];
  if (workingUrl !== "about:blank") {
    lines.push(`  \x1B[37mLoaded: ${workingUrl}\x1B[0m`);
  }
  if (previousGroupId !== null) {
    lines.push(`  \x1B[33mPrevious group [id ${previousGroupId}] left open — 'group attach ${previousGroupId}' to return to it.\x1B[0m`);
  }
  lines.push("  \x1B[90mAttached — 'ls' lists this group's tabs, 'cd <id>' enters one, 'group detach' leaves.\x1B[0m");
  lines.push("");
  return lines.join("\r\n");
}
async function groupAttach(rest) {
  const target = rest.join(" ").trim();
  if (!target) return "\x1B[31mgroup attach: specify a group id or name.\x1B[0m";
  let allGroups;
  try {
    allGroups = await chrome.tabGroups.query({});
  } catch (err) {
    return `\x1B[31mgroup attach: ${err.message}\x1B[0m`;
  }
  if (allGroups.length === 0) {
    return "\x1B[31mgroup attach: no tab groups exist. Run 'group new' to create one.\x1B[0m";
  }
  const asId = parseInt(target, 10);
  let match = !isNaN(asId) ? allGroups.find((g) => g.id === asId) : void 0;
  if (!match) {
    match = allGroups.find((g) => (g.title ?? "").toLowerCase().includes(target.toLowerCase()));
  }
  if (!match) {
    return `\x1B[31mgroup attach: no tab group matching '${target}'. Run 'group list'.\x1B[0m`;
  }
  const gid = match.id;
  let tabs;
  try {
    tabs = await chrome.tabs.query({ groupId: gid });
  } catch {
    return `\x1B[31mgroup attach: group ${gid} no longer exists.\x1B[0m`;
  }
  if (tabs.length === 0) return `\x1B[31mgroup attach: group ${gid} has no tabs.\x1B[0m`;
  groupMode = "isolated";
  sessionGroupId = gid;
  sessionGroupName = cleanGroupName(match.title);
  sessionGroupDisrupted = false;
  state.path = ["tabs"];
  state.axNodeIds = [];
  persistState();
  return `\x1B[32m✓ Attached to '${match.title ?? gid}'  [id ${gid}]  (${tabs.length} tab${tabs.length === 1 ? "" : "s"}). Prompt is now dom@${sessionGroupName} — 'ls' lists the group's tabs.\x1B[0m`;
}
async function groupDetach() {
  if (groupMode === "shared") return "\x1B[90mNot attached — already at dom@shell.\x1B[0m";
  const prev = sessionGroupName ?? String(sessionGroupId ?? "");
  groupMode = "shared";
  sessionGroupId = null;
  sessionGroupName = null;
  sessionGroupDisrupted = false;
  persistState();
  return `\x1B[32m✓ Detached from '${prev}' — back to dom@shell (general browser). The group and its tabs are left intact.\x1B[0m`;
}
async function groupClose(rest) {
  const arg = rest.join(" ").trim();
  let gid;
  if (arg) {
    const asId = parseInt(arg, 10);
    if (!isNaN(asId)) {
      gid = asId;
    } else {
      let resolved = null;
      try {
        const groups = await chrome.tabGroups.query({});
        const m = groups.find((g) => (g.title ?? "").toLowerCase().includes(arg.toLowerCase()));
        if (m) resolved = m.id;
      } catch {
      }
      if (resolved === null) return `\x1B[31mgroup close: no tab group matching '${arg}'. See 'group list'.\x1B[0m`;
      gid = resolved;
    }
  } else if (groupMode === "isolated" && sessionGroupId !== null) {
    gid = sessionGroupId;
  } else {
    return "\x1B[31mgroup close: specify a group id, or attach to one first. See 'group list'.\x1B[0m";
  }
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ groupId: gid });
  } catch {
  }
  const toClose = [];
  let kept = 0;
  for (const t of tabs) {
    if (t.id !== void 0 && createdTabIds.has(t.id)) toClose.push(t.id);
    else kept++;
  }
  if (toClose.length > 0) {
    try {
      await chrome.tabs.remove(toClose);
    } catch {
    }
    for (const id of toClose) createdTabIds.delete(id);
  }
  createdGroupIds.delete(gid);
  if (gid === sessionGroupId) {
    groupMode = "shared";
    sessionGroupId = null;
    sessionGroupName = null;
    sessionGroupDisrupted = false;
    state.path = [];
    state.axNodeIds = [];
  }
  persistState();
  const keptMsg = kept > 0 ? ` \x1B[33m${kept} non-DOMShell tab${kept === 1 ? "" : "s"} left open (group kept).\x1B[0m` : "";
  return `\x1B[32m✓ Closed group ${gid} — removed ${toClose.length} DOMShell tab${toClose.length === 1 ? "" : "s"}.\x1B[0m${keptMsg}`;
}
async function groupList() {
  let groups;
  try {
    groups = await chrome.tabGroups.query({});
  } catch (err) {
    return `\x1B[31mgroup list: ${err.message}\x1B[0m`;
  }
  if (groups.length === 0) return "\x1B[90m(no tab groups — run 'group new' to create one)\x1B[0m";
  const lines = ["\x1B[1;36mTab groups (group attach <id> to enter):\x1B[0m"];
  for (const g of groups) {
    const tabs = await chrome.tabs.query({ groupId: g.id });
    const marker = g.id === sessionGroupId ? "  \x1B[32m(attached)\x1B[0m" : "";
    const own = createdGroupIds.has(g.id) ? "" : "  \x1B[90m(your group)\x1B[0m";
    lines.push(`  \x1B[37m${g.title ?? "(untitled)"}\x1B[0m  [id ${g.id}]  ${tabs.length} tab${tabs.length === 1 ? "" : "s"}${marker}${own}`);
  }
  return lines.join("\r\n");
}
async function handleEach(rawArgs) {
  const args = rawArgs.trim();
  if (!args) return "\x1B[31mUsage: each [--pattern FILTER] <command>\x1B[0m";
  let pattern = "";
  let limit = 0;
  let innerCmd = args;
  const patternMatch = args.match(/--pattern\s+(\S+)/);
  if (patternMatch) {
    pattern = patternMatch[1].toLowerCase();
    innerCmd = innerCmd.replace(patternMatch[0], "").trim();
  }
  const limitMatch = innerCmd.match(/--limit\s+(\d+)/);
  if (limitMatch) {
    limit = parseInt(limitMatch[1], 10);
    innerCmd = innerCmd.replace(limitMatch[0], "").trim();
  }
  if (!innerCmd) return "\x1B[31meach: no command specified\x1B[0m";
  const windows = await chrome.windows.getAll({ populate: true });
  const allTabs = [];
  for (const w of windows) {
    if (w.tabs) {
      for (const t of w.tabs) {
        if (!tabInScope(t)) continue;
        if (t.id && t.url && !t.url.startsWith("chrome://") && !t.url.startsWith("chrome-extension://")) {
          if (!pattern || t.title && t.title.toLowerCase().includes(pattern) || t.url.toLowerCase().includes(pattern)) {
            allTabs.push(t);
          }
        }
      }
    }
  }
  if (allTabs.length === 0) {
    return pattern ? `\x1B[90m(no tabs matching '${pattern}')\x1B[0m` : "\x1B[90m(no eligible tabs)\x1B[0m";
  }
  if (limit > 0 && allTabs.length > limit) {
    allTabs.length = limit;
  }
  const savedPath = [...state.path];
  const savedAxNodeIds = [...state.axNodeIds];
  const savedTabId = state.activeTabId;
  const results = [];
  const start = Date.now();
  const maxMs = 12e4;
  for (const tab of allTabs) {
    if (Date.now() - start > maxMs) {
      results.push(`\x1B[33m--- each: time limit reached ---\x1B[0m`);
      break;
    }
    const title = tab.title ? tab.title.slice(0, 60) : `Tab ${tab.id}`;
    results.push(`\x1B[1;36m--- ${title} (${tab.id}) ---\x1B[0m`);
    try {
      await cdpSwitchToTab(tab.id);
      state.path = ["tabs", String(tab.id)];
      const output = await executeCommand(innerCmd);
      results.push(output);
    } catch (err) {
      results.push(`\x1B[31mError: ${err.message}\x1B[0m`);
    }
  }
  state.path = savedPath;
  state.axNodeIds = savedAxNodeIds;
  if (savedTabId) {
    try {
      await cdpSwitchToTab(savedTabId);
    } catch {
    }
  }
  treeStale = true;
  return results.join("\r\n");
}
async function handleBack() {
  ensureInsideTab();
  const url = await cdp.goBack();
  if (!url) {
    return "\x1B[33mNo previous page in history.\x1B[0m";
  }
  const tabId = state.activeTabId;
  await new Promise((resolve) => {
    const listener = (id, info) => {
      if (id === tabId && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }, 1e4);
  });
  invalidateTreeCache();
  const { nodeCount } = await cdpSwitchToTab(tabId);
  const domStart = getDomStartIndex(state.path);
  if (domStart >= 0) {
    state.path = state.path.slice(0, domStart);
  }
  const tab = await chrome.tabs.get(tabId);
  return [
    `\x1B[32m✓ Back\x1B[0m`,
    `  \x1B[37mURL:   ${tab.url ?? url}\x1B[0m`,
    `  \x1B[37mTitle: ${tab.title ?? "unknown"}\x1B[0m`,
    `  \x1B[90mAX Nodes: ${nodeCount}\x1B[0m`,
    ""
  ].join("\r\n");
}
async function handleForward() {
  ensureInsideTab();
  const url = await cdp.goForward();
  if (!url) {
    return "\x1B[33mNo forward page in history.\x1B[0m";
  }
  const tabId = state.activeTabId;
  await new Promise((resolve) => {
    const listener = (id, info) => {
      if (id === tabId && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }, 1e4);
  });
  invalidateTreeCache();
  const { nodeCount } = await cdpSwitchToTab(tabId);
  const domStart = getDomStartIndex(state.path);
  if (domStart >= 0) {
    state.path = state.path.slice(0, domStart);
  }
  const tab = await chrome.tabs.get(tabId);
  return [
    `\x1B[32m✓ Forward\x1B[0m`,
    `  \x1B[37mURL:   ${tab.url ?? url}\x1B[0m`,
    `  \x1B[37mTitle: ${tab.title ?? "unknown"}\x1B[0m`,
    `  \x1B[90mAX Nodes: ${nodeCount}\x1B[0m`,
    ""
  ].join("\r\n");
}
async function handleClose(args) {
  const pa = parseArgs(args);
  let tabId;
  if (pa.positional.length > 0) {
    tabId = parseInt(pa.positional[0], 10);
    if (isNaN(tabId)) {
      return `\x1B[31mclose: invalid tab ID: ${pa.positional[0]}\x1B[0m`;
    }
  } else {
    if (state.activeTabId === null) {
      return "\x1B[31mclose: not in a tab. Use 'close <tab-id>' or cd into a tab first.\x1B[0m";
    }
    tabId = state.activeTabId;
  }
  if (state.activeTabId === tabId) {
    await cdp.detach();
    state.activeTabId = null;
    state.path = [];
    state.axNodeIds = [];
    nodeMap = /* @__PURE__ */ new Map();
    nodeMapTabId = null;
  }
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const title = tab?.title ?? `tab ${tabId}`;
  await chrome.tabs.remove(tabId);
  return `\x1B[32m✓ Closed: ${title}\x1B[0m`;
}
async function handleScreenshot() {
  ensureInsideTab();
  const data = await cdp.captureScreenshot("png");
  return `__SCREENSHOT_BASE64__${data}`;
}
async function handleSelect(args) {
  ensureInsideTab();
  await ensureFreshTree();
  if (args.length < 2) {
    return "\x1B[31mUsage: select <name> <value> (see select --help)\x1B[0m";
  }
  const targetName = args[0];
  const value = args.slice(1).join(" ");
  const currentId = getCurrentNodeId();
  const match = resolveByPath(currentId, targetName, nodeMap);
  if (!match) {
    return `\x1B[31mselect: ${targetName}: No such element\x1B[0m`;
  }
  if (!match.backendDOMNodeId) {
    return `\x1B[31mselect: ${targetName}: No DOM node backing\x1B[0m`;
  }
  const result = await cdp.selectOption(match.backendDOMNodeId, value);
  if (result.startsWith("Error:")) {
    return `\x1B[31mselect: ${result}\x1B[0m`;
  }
  return `\x1B[32m✓ ${result}\x1B[0m`;
}
async function handleWait(args) {
  ensureInsideTab();
  const pa = parseArgs(args);
  const pattern = pa.positional[0];
  if (!pattern) {
    return "\x1B[31mUsage: wait <pattern> [--type role] [--timeout N] (see wait --help)\x1B[0m";
  }
  const typeFilter = pa.named["--type"]?.toLowerCase();
  const timeoutSec = pa.named["--timeout"] ? parseFloat(pa.named["--timeout"]) : 5;
  const maxMs = Math.min(timeoutSec * 1e3, 3e4);
  const interval = 500;
  const start = Date.now();
  const expandedTypes = typeFilter ? expandTypeFilter(typeFilter) : void 0;
  while (Date.now() - start < maxMs) {
    const axNodes = await cdp.getAllFrameAXTrees();
    nodeMap = buildNodeMap(axNodes);
    textContentCache = /* @__PURE__ */ new Map();
    const currentId = getCurrentNodeId();
    const results = [];
    await findRecursive(currentId, "", pattern.toLowerCase(), expandedTypes, results, /* @__PURE__ */ new Set(), 1, false);
    if (results.length > 0) {
      const found = results[0];
      const elapsed = ((Date.now() - start) / 1e3).toFixed(1);
      const tp = typePrefix(found.node);
      const coloredName = found.node.isDirectory ? `\x1B[1;34m${found.node.name}/\x1B[0m` : formatColoredName(found.node);
      return [
        `\x1B[32m✓ Found after ${elapsed}s\x1B[0m`,
        `  ${tp} \x1B[90m${found.path}\x1B[0m${coloredName} \x1B[90m(${found.node.role})\x1B[0m`
      ].join("\r\n");
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  return `\x1B[31mwait: timed out after ${timeoutSec}s — "${pattern}" not found\x1B[0m`;
}
async function handleType(args) {
  ensureInsideTab();
  if (args.length === 0) {
    return "\x1B[31mUsage: type <text> (see type --help)\x1B[0m";
  }
  const text = args.join(" ");
  await cdp.typeText(text);
  return `\x1B[32m✓ Typed ${text.length} characters\x1B[0m`;
}
const KEY_MODIFIER_BITS = { alt: 1, ctrl: 2, meta: 4, cmd: 4, shift: 8 };
async function handleKey(args) {
  ensureInsideTab();
  const pa = parseArgs(args);
  if (pa.positional.length === 0) {
    return "\x1B[31mUsage: key <KeyName> [--modifiers ctrl,shift,…] [--activate] (see key --help)\x1B[0m";
  }
  const keyName = pa.positional[0];
  const modifiersArg = pa.named["--modifiers"] ?? "";
  let modifiers = 0;
  for (const m of modifiersArg.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    const bit = KEY_MODIFIER_BITS[m];
    if (bit === void 0) return `\x1B[31mkey: unknown modifier '${m}' (use any of: alt, ctrl, meta/cmd, shift)\x1B[0m`;
    modifiers |= bit;
  }
  const activate = pa.flags.has("--activate");
  let restoreTabId = null;
  let activationFailed = null;
  if (activate && state.activeTabId !== null) {
    try {
      const tab = await chrome.tabs.get(state.activeTabId);
      const windowId = tab.windowId;
      const activeInWindow = await chrome.tabs.query({ active: true, windowId });
      if (activeInWindow[0]?.id && activeInWindow[0].id !== state.activeTabId) {
        restoreTabId = activeInWindow[0].id;
      }
      if (!tab.active) {
        await chrome.tabs.update(state.activeTabId, { active: true });
      }
    } catch (err) {
      activationFailed = err?.message ?? String(err);
    }
  }
  const { trusted } = await cdp.dispatchKey(keyName, modifiers);
  if (restoreTabId !== null) {
    try {
      await chrome.tabs.update(restoreTabId, { active: true });
    } catch {
    }
  }
  treeStale = true;
  const modNote = modifiers ? ` (modifiers: ${modifiersArg})` : "";
  const pathNote = trusted ? "\x1B[90m(trusted CDP dispatch — event.isTrusted === true)\x1B[0m" : "\x1B[90m(synthetic — event.isTrusted === false; pass --activate, or make the target tab active manually, to upgrade to trusted)\x1B[0m";
  const activateNote = activationFailed ? `\r
\x1B[33m(--activate failed: ${activationFailed} — dispatched without)\x1B[0m` : restoreTabId !== null ? "\r\n\x1B[90m(--activate: focus restored to previously-active tab)\x1B[0m" : "";
  return `\x1B[32m✓ Sent key: ${keyName}${modNote}\x1B[0m\r
${pathNote}${activateNote}\r
\x1B[90m(tree will auto-refresh on next command)\x1B[0m`;
}
async function handleSubmit(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  const submitBtnName = pa.named["--submit"];
  if (pa.positional.length < 2) {
    return "\x1B[31mUsage: submit <input_name> <value> [--submit button_name]\x1B[0m";
  }
  const inputName = pa.positional[0];
  const value = pa.positional.slice(1).join(" ");
  const currentId = getCurrentNodeId();
  let input = resolveByPath(currentId, inputName, nodeMap);
  if (!input) {
    const baseName = inputName.replace(/_(input|search|btn|button|select|checkbox|radio)$/i, "").toLowerCase();
    const inputRoles = expandTypeFilter("input");
    const candidates = [];
    await findRecursive(currentId, "", baseName, inputRoles, candidates, /* @__PURE__ */ new Set(), 5);
    if (candidates.length > 0) {
      input = candidates[0].node;
    }
  }
  if (!input) {
    return `\x1B[31msubmit: ${inputName}: No such element\x1B[0m`;
  }
  if (!input.backendDOMNodeId) {
    return `\x1B[31msubmit: ${inputName}: No DOM node backing\x1B[0m`;
  }
  await cdp.focusByBackendNodeId(input.backendDOMNodeId);
  await cdp.send("Runtime.callFunctionOn", {
    objectId: (await cdp.send("DOM.resolveNode", { backendNodeId: input.backendDOMNodeId })).object.objectId,
    functionDeclaration: `function() { this.value = ''; this.dispatchEvent(new Event('input', { bubbles: true })); }`,
    returnByValue: true
  });
  await cdp.typeText(value);
  if (submitBtnName) {
    let btn = resolveByPath(currentId, submitBtnName, nodeMap);
    if (!btn) {
      const baseBtnName = submitBtnName.replace(/_(input|search|btn|button|select|checkbox|radio)$/i, "").toLowerCase();
      const btnRoles = expandTypeFilter("button");
      const btnCandidates = [];
      await findRecursive(currentId, "", baseBtnName, btnRoles, btnCandidates, /* @__PURE__ */ new Set(), 5);
      if (btnCandidates.length > 0) {
        btn = btnCandidates[0].node;
      }
    }
    if (btn && btn.backendDOMNodeId) {
      try {
        await cdp.clickByBackendNodeId(btn.backendDOMNodeId);
      } catch {
        try {
          await cdp.clickByCoordinates(btn.backendDOMNodeId);
        } catch {
          await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r" });
          await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter" });
        }
      }
    } else {
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r" });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter" });
    }
  } else {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r" });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter" });
  }
  treeStale = true;
  const method = submitBtnName ? `clicked ${submitBtnName}` : "pressed Enter";
  return `\x1B[32m✓ Submitted: typed "${value}" into ${inputName}, then ${method}\x1B[0m\r
\x1B[90m(tree will auto-refresh on next command)\x1B[0m`;
}
async function handleExtractLinks(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  const limit = pa.named["-n"] ? parseInt(pa.named["-n"], 10) : 0;
  let targetId;
  if (pa.positional.length > 0) {
    const name = pa.positional[0];
    const currentId = getCurrentNodeId();
    const match = resolveByPath(currentId, name, nodeMap);
    if (!match) return `\x1B[31mextract_links: ${name}: No such element\x1B[0m`;
    targetId = match.axNodeId;
  } else {
    targetId = getCurrentNodeId();
  }
  const results = [];
  await findRecursive(targetId, "", "", expandTypeFilter("link"), results, /* @__PURE__ */ new Set(), limit || 200);
  if (results.length === 0) return "\x1B[33m(no links found)\x1B[0m";
  const lines = [];
  for (let i = 0; i < results.length; i++) {
    if (limit > 0 && i >= limit) break;
    const node = results[i].node;
    let displayText = node.value || node.name.replace(/_/g, " ");
    let href = "";
    if (node.backendDOMNodeId) {
      try {
        const props = await cdp.getElementProperties(node.backendDOMNodeId);
        if (props.href) href = props.href;
        const text = await cdp.getInnerText(node.backendDOMNodeId);
        if (text.trim()) displayText = text.trim().replace(/\s+/g, " ");
      } catch {
      }
    }
    if (href) {
      lines.push(`${i + 1}. [${displayText}](${href})`);
    } else {
      lines.push(`${i + 1}. ${displayText} (no href)`);
    }
  }
  return lines.join("\r\n");
}
async function handleExtractTable(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  const format = pa.named["--format"] || "markdown";
  const limit = pa.named["-n"] ? parseInt(pa.named["-n"], 10) : 0;
  if (pa.positional.length === 0) {
    return "\x1B[31mUsage: extract_table <table_name> [--format markdown|csv] [-n limit]\x1B[0m";
  }
  const tableName = pa.positional[0];
  const currentId = getCurrentNodeId();
  const tableNode = resolveByPath(currentId, tableName, nodeMap);
  if (!tableNode) return `\x1B[31mextract_table: ${tableName}: No such element\x1B[0m`;
  const rows = [];
  const tableChildren = getChildVFSNodes(tableNode.axNodeId, nodeMap);
  for (const child of tableChildren) {
    let rowNodes = [];
    if (child.role === "row") {
      rowNodes = [child];
    } else if (child.role === "rowgroup") {
      rowNodes = getChildVFSNodes(child.axNodeId, nodeMap).filter((r) => r.role === "row");
    }
    for (const row of rowNodes) {
      if (limit > 0 && rows.length >= limit) break;
      const cells = getChildVFSNodes(row.axNodeId, nodeMap);
      const cellTexts = [];
      for (const cell of cells) {
        if (cell.backendDOMNodeId) {
          try {
            const text = await cdp.getInnerText(cell.backendDOMNodeId);
            cellTexts.push(text.trim().replace(/\s+/g, " "));
          } catch {
            cellTexts.push(cell.value || cell.name);
          }
        } else {
          cellTexts.push(cell.value || cell.name);
        }
      }
      rows.push(cellTexts);
    }
  }
  if (rows.length === 0) return "\x1B[33m(no rows found in table)\x1B[0m";
  if (format === "csv") {
    return rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\r\n");
  }
  const header = rows[0];
  const separator = header.map(() => "---");
  const lines = [
    "| " + header.join(" | ") + " |",
    "| " + separator.join(" | ") + " |",
    ...rows.slice(1).map((r) => "| " + r.join(" | ") + " |")
  ];
  return lines.join("\r\n");
}
async function handleGrep(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  const recursive = pa.flags.has("-r");
  const contentMatch = pa.flags.has("--content");
  const limit = pa.named["-n"] ? parseInt(pa.named["-n"], 10) : 0;
  if (pa.positional.length === 0) {
    return "\x1B[31mUsage: grep [options] <pattern> (see grep --help)\x1B[0m";
  }
  const pattern = pa.positional[0].toLowerCase();
  const currentId = getCurrentNodeId();
  let candidates;
  if (recursive) {
    candidates = [];
    collectAllDescendants(currentId, nodeMap, candidates, /* @__PURE__ */ new Set());
  } else {
    candidates = getChildVFSNodes(currentId, nodeMap);
  }
  const matches = [];
  for (const c of candidates) {
    if (limit > 0 && matches.length >= limit) break;
    const axMatch = c.name.toLowerCase().includes(pattern) || c.role.toLowerCase().includes(pattern) || c.value && c.value.toLowerCase().includes(pattern);
    if (axMatch) {
      matches.push(c);
      continue;
    }
    if (contentMatch && c.backendDOMNodeId) {
      try {
        const text = await getCachedInnerText(c.backendDOMNodeId);
        if (text.toLowerCase().includes(pattern)) {
          matches.push(c);
        }
      } catch {
      }
    }
  }
  if (matches.length === 0) {
    return `\x1B[33mNo matches for '${pattern}'\x1B[0m`;
  }
  return matches.map((m) => {
    const tp = typePrefix(m);
    return `${tp} ${formatColoredName(m)} \x1B[90m(${m.role})\x1B[0m`;
  }).join("\r\n");
}
async function handleFind(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  const jsonMode = pa.flags.has("--json");
  const typeFilter = pa.named["--type"]?.toLowerCase();
  const limit = pa.named["-n"] ? parseInt(pa.named["-n"], 10) : 0;
  const showMeta = pa.flags.has("--meta");
  const showText = pa.flags.has("--text");
  const textLen = pa.named["--textlen"] ? parseInt(pa.named["--textlen"], 10) : 80;
  const pattern = pa.positional[0]?.toLowerCase() ?? "";
  const contentMatch = pa.flags.has("--content") || showText && !!pattern;
  if (!pattern && !typeFilter) {
    return "\x1B[31mUsage: find [options] <pattern> (see find --help)\x1B[0m";
  }
  const currentId = getCurrentNodeId();
  const results = [];
  const expandedTypes = typeFilter ? expandTypeFilter(typeFilter) : void 0;
  await findRecursive(currentId, "", pattern, expandedTypes, results, /* @__PURE__ */ new Set(), limit, contentMatch);
  if (results.length === 0) {
    const desc = typeFilter ? `type '${typeFilter}'` : `'${pattern}'`;
    if (jsonMode) return JSON.stringify({ results: [] });
    return `\x1B[33mNo matches for ${desc}\x1B[0m`;
  }
  if (jsonMode) {
    const items = [];
    for (const r of results) {
      const item = {
        path: r.path + r.node.name,
        name: r.node.name,
        role: r.node.role,
        type: r.node.isDirectory ? "directory" : INTERACTIVE_ROLES.has(r.node.role) ? "interactive" : "static"
      };
      if (r.node.value) item.value = r.node.value;
      if ((showMeta || jsonMode) && r.node.backendDOMNodeId) {
        try {
          const props = await cdp.getElementProperties(r.node.backendDOMNodeId);
          if (props.href) item.href = props.href;
          if (props.src) item.src = props.src;
          if (props.id) item.id = props.id;
          if (props.tag) item.tag = props.tag;
        } catch {
        }
      }
      if (showText && r.node.backendDOMNodeId) {
        try {
          item.text = await cdp.getInnerText(r.node.backendDOMNodeId);
        } catch {
        }
      }
      items.push(item);
    }
    return JSON.stringify({ results: items });
  }
  const lines = [];
  for (const r of results) {
    const tp = typePrefix(r.node);
    const coloredName = r.node.isDirectory ? `\x1B[1;34m${r.node.name}/\x1B[0m` : formatColoredName(r.node);
    let meta = "";
    if (showMeta && r.node.backendDOMNodeId) {
      try {
        const props = await cdp.getElementProperties(r.node.backendDOMNodeId);
        const parts = [];
        if (props.href) parts.push(`href=${props.href}`);
        if (props.src) parts.push(`src=${props.src}`);
        if (props.id) parts.push(`id=${props.id}`);
        if (props.tag) parts.push(`<${props.tag}>`);
        if (parts.length > 0) meta = `  \x1B[90m${parts.join(" ")}\x1B[0m`;
      } catch {
      }
    }
    let textPreview = "";
    if (showText && r.node.backendDOMNodeId) {
      try {
        const innerText = await cdp.getInnerText(r.node.backendDOMNodeId);
        textPreview = formatTextPreview(innerText, textLen);
      } catch {
      }
    }
    lines.push(`${tp} \x1B[90m${r.path}\x1B[0m${coloredName} \x1B[90m(${r.node.role})\x1B[0m${textPreview}${meta}`);
  }
  return lines.join("\r\n");
}
function expandTypeFilter(typeFilter) {
  const roles = /* @__PURE__ */ new Set();
  roles.add(typeFilter);
  const aliases = ROLE_ALIASES[typeFilter];
  if (aliases) {
    for (const a of aliases) roles.add(a);
  }
  return roles;
}
async function findRecursive(parentId, pathPrefix, pattern, expandedTypes, results, visited, limit, contentMatch = false) {
  if (visited.has(parentId)) return;
  if (limit > 0 && results.length >= limit) return;
  visited.add(parentId);
  const children = getChildVFSNodes(parentId, nodeMap);
  for (const child of children) {
    if (limit > 0 && results.length >= limit) return;
    const matchesType = !expandedTypes || expandedTypes.has(child.role.toLowerCase());
    let matchesPattern = !pattern || child.name.toLowerCase().includes(pattern) || child.role.toLowerCase().includes(pattern) || child.value && child.value.toLowerCase().includes(pattern);
    if (!matchesPattern && contentMatch && pattern && matchesType && child.backendDOMNodeId) {
      try {
        const text = await getCachedInnerText(child.backendDOMNodeId);
        matchesPattern = text.toLowerCase().includes(pattern);
      } catch {
      }
    }
    if (matchesPattern && matchesType) {
      results.push({ path: pathPrefix, node: child });
    }
    if (child.isDirectory) {
      await findRecursive(
        child.axNodeId,
        pathPrefix + child.name + "/",
        pattern,
        expandedTypes,
        results,
        visited,
        limit,
        contentMatch
      );
    }
  }
}
function collectAllDescendants(parentId, map, results, visited) {
  if (visited.has(parentId)) return;
  visited.add(parentId);
  const children = getChildVFSNodes(parentId, map);
  for (const child of children) {
    results.push(child);
    if (child.isDirectory) {
      collectAllDescendants(child.axNodeId, map, results, visited);
    }
  }
}
async function handleTree(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  const maxDepth = pa.positional[0] ? parseInt(pa.positional[0], 10) : 2;
  const currentId = getCurrentNodeId();
  const lines = [];
  const currentNode = nodeMap.get(currentId);
  const rootName = currentNode ? generateNodeName(currentNode) : "/";
  lines.push(`\x1B[1;34m${rootName}/\x1B[0m`);
  buildTreeLines(currentId, "", maxDepth, 0, lines);
  return lines.join("\r\n");
}
function buildTreeLines(parentId, prefix, maxDepth, depth, lines) {
  if (depth >= maxDepth) return;
  const children = getChildVFSNodes(parentId, nodeMap);
  children.forEach((child, i) => {
    const isLast = i === children.length - 1;
    const connector = isLast ? "└── " : "├── ";
    const childPrefix = isLast ? "    " : "│   ";
    const tp = typePrefix(child);
    const display = child.isDirectory ? `\x1B[1;34m${child.name}/\x1B[0m` : formatColoredName(child);
    lines.push(`${prefix}${connector}${tp} ${display}`);
    if (child.isDirectory) {
      buildTreeLines(child.axNodeId, prefix + childPrefix, maxDepth, depth + 1, lines);
    }
  });
}
async function handleRead(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  const maxDepth = pa.named["-d"] ? parseInt(pa.named["-d"], 10) : 5;
  const showMeta = pa.flags.has("--meta");
  const showText = pa.flags.has("--text");
  const textLen = pa.named["--textlen"] ? parseInt(pa.named["--textlen"], 10) : 120;
  const limit = pa.named["-n"] ? parseInt(pa.named["-n"], 10) : 0;
  let targetId;
  let targetName;
  if (pa.positional.length > 0) {
    const name = pa.positional[0];
    const currentId = getCurrentNodeId();
    const match = resolveByPath(currentId, name, nodeMap);
    if (!match) {
      return `\x1B[31mread: ${name}: No such file or directory\x1B[0m`;
    }
    targetId = match.axNodeId;
    targetName = match.name;
  } else {
    targetId = getCurrentNodeId();
    const node = nodeMap.get(targetId);
    targetName = node ? generateNodeName(node) : "/";
  }
  const lines = [];
  const counter = { count: 0 };
  const rootNode = nodeMap.get(targetId);
  const rootRole = rootNode?.role?.value ?? "group";
  lines.push(`${targetName} [${rootRole}]`);
  await buildReadLines(targetId, "  ", maxDepth, 0, lines, showMeta, showText, textLen, limit, counter);
  return lines.join("\r\n");
}
async function buildReadLines(parentId, indent, maxDepth, depth, lines, showMeta, showText, textLen, limit, counter) {
  if (depth >= maxDepth) return;
  if (limit > 0 && counter.count >= limit) return;
  const children = getChildVFSNodes(parentId, nodeMap);
  for (const child of children) {
    if (limit > 0 && counter.count >= limit) return;
    counter.count++;
    let line = `${indent}${child.name} [${child.role}]`;
    if (child.value) {
      const val = child.value.length > textLen ? child.value.slice(0, textLen) + "..." : child.value;
      line += ` "${val}"`;
    }
    if (showMeta && child.backendDOMNodeId) {
      try {
        const props = await cdp.getElementProperties(child.backendDOMNodeId);
        const parts = [];
        if (props.href) parts.push(`href=${props.href}`);
        if (props.src) parts.push(`src=${props.src}`);
        if (props.id) parts.push(`id=${props.id}`);
        if (parts.length > 0) line += `  {${parts.join(", ")}}`;
      } catch {
      }
    }
    if (showText && child.backendDOMNodeId) {
      try {
        const text = await cdp.getInnerText(child.backendDOMNodeId);
        const cleaned = text.trim().replace(/\s+/g, " ");
        if (cleaned) {
          const preview = cleaned.length > textLen ? cleaned.slice(0, textLen) + "..." : cleaned;
          line += `  \x1B[90m"${preview}"\x1B[0m`;
        }
      } catch {
      }
    }
    lines.push(line);
    if (child.isDirectory) {
      await buildReadLines(child.axNodeId, indent + "  ", maxDepth, depth + 1, lines, showMeta, showText, textLen, limit, counter);
    }
  }
}
async function handleWhoami() {
  ensureInsideTab();
  try {
    const url = await cdp.getPageUrl();
    const cookies = await chrome.cookies.getAll({ url });
    const sessionCookie = cookies.find(
      (c) => c.name.match(/session|sid|auth|token|jwt|user/i)
    );
    const lines = [];
    lines.push(`\x1B[1;36mURL:\x1B[0m ${url}`);
    if (sessionCookie) {
      lines.push(`\x1B[1;32mStatus:\x1B[0m Authenticated`);
      lines.push(`\x1B[1;33mVia:\x1B[0m ${sessionCookie.name}`);
      if (sessionCookie.expirationDate) {
        const expires = new Date(sessionCookie.expirationDate * 1e3).toISOString();
        lines.push(`\x1B[1;33mExpires:\x1B[0m ${expires}`);
      }
    } else {
      lines.push(`\x1B[1;33mStatus:\x1B[0m Guest (no session cookie detected)`);
    }
    lines.push(`\x1B[90mTotal cookies: ${cookies.length}\x1B[0m`);
    return lines.join("\r\n");
  } catch (err) {
    return `\x1B[31mError: ${err.message}\x1B[0m`;
  }
}
function handleHistory(args) {
  if (args.length > 0 && args[0] === "clear") {
    commandHistory = [];
    persistState();
    return "\x1B[32m✓ History cleared.\x1B[0m";
  }
  const pa = parseArgs(args);
  const limit = pa.named["-n"] ? parseInt(pa.named["-n"], 10) : 20;
  if (commandHistory.length === 0) {
    return "\x1B[90m(no history)\x1B[0m";
  }
  const start = Math.max(0, commandHistory.length - limit);
  const lines = [];
  for (let i = start; i < commandHistory.length; i++) {
    const num = String(i + 1).padStart(4, " ");
    lines.push(`\x1B[90m${num}\x1B[0m  ${commandHistory[i]}`);
  }
  return lines.join("\r\n");
}
function handleBookmark(args) {
  const pa = parseArgs(args);
  if (pa.flags.has("--delete") || pa.flags.has("-d")) {
    const name2 = pa.positional[0];
    if (!name2) return "\x1B[31mbookmark: specify a name to delete\x1B[0m";
    if (!bookmarks[name2]) return `\x1B[31mbookmark: '@${name2}' not found\x1B[0m`;
    delete bookmarks[name2];
    persistState();
    return `\x1B[32m✓ Bookmark '@${name2}' deleted.\x1B[0m`;
  }
  if (pa.positional.length === 0) {
    const keys = Object.keys(bookmarks);
    if (keys.length === 0) return "\x1B[90m(no bookmarks)\x1B[0m";
    const lines = ["\x1B[1;36mBookmarks:\x1B[0m"];
    for (const k of keys) {
      lines.push(`  \x1B[32m@${k}\x1B[0m  →  ~/${bookmarks[k].join("/")}`);
    }
    return lines.join("\r\n");
  }
  const name = pa.positional[0];
  if (pa.positional.length >= 2) {
    let rawPath = pa.positional.slice(1).join(" ");
    rawPath = rawPath.replace(/^~\//, "").replace(/^\//, "");
    const segments = rawPath.split("/").filter(Boolean);
    bookmarks[name] = segments;
    persistState();
    return `\x1B[32m✓ Bookmark '@${name}' → ~/${segments.join("/")}\x1B[0m`;
  }
  if (state.path.length === 0) {
    return "\x1B[31mbookmark: cannot bookmark browser root (~). Navigate into a path first.\x1B[0m";
  }
  bookmarks[name] = [...state.path];
  persistState();
  return `\x1B[32m✓ Bookmark '@${name}' → ~/${state.path.join("/")}\x1B[0m`;
}
async function handleDiff(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const pa = parseArgs(args);
  const jsonMode = pa.flags.has("--json");
  if (!previousSnapshot) {
    return "\x1B[33mNo snapshot available. A snapshot is automatically saved before each write/navigate command (click, type, submit, select, navigate, open, back, forward, scroll).\x1B[0m";
  }
  const current = captureSnapshot();
  const added = [];
  const removed = [];
  const changed = [];
  for (const [id, curr] of current) {
    const prev = previousSnapshot.get(id);
    if (!prev) {
      added.push({ id, entry: curr });
    } else if (prev.value !== curr.value || prev.childCount !== curr.childCount) {
      changed.push({ id, prev, curr });
    }
  }
  for (const [id, prev] of previousSnapshot) {
    if (!current.has(id)) {
      removed.push({ id, entry: prev });
    }
  }
  const totalChanges = added.length + removed.length + changed.length;
  if (totalChanges === 0) {
    if (jsonMode) return JSON.stringify({ changes: 0, added: [], removed: [], changed: [] });
    return "\x1B[32m✓ No changes detected.\x1B[0m";
  }
  if (jsonMode) {
    return JSON.stringify({
      changes: totalChanges,
      added: added.slice(0, 50).map((a) => ({ name: a.entry.name, role: a.entry.role, value: a.entry.value })),
      removed: removed.slice(0, 50).map((r) => ({ name: r.entry.name, role: r.entry.role, value: r.entry.value })),
      changed: changed.slice(0, 50).map((c) => ({ name: c.curr.name, role: c.curr.role, from: c.prev.value, to: c.curr.value }))
    });
  }
  const lines = [];
  lines.push(`\x1B[1;36mdiff: ${totalChanges} change${totalChanges !== 1 ? "s" : ""} detected\x1B[0m`);
  for (const a of added.slice(0, 30)) {
    lines.push(`  \x1B[32m+ ${a.entry.name}\x1B[0m \x1B[90m(${a.entry.role})\x1B[0m${a.entry.value ? ` "${a.entry.value.slice(0, 60)}"` : ""}`);
  }
  for (const r of removed.slice(0, 30)) {
    lines.push(`  \x1B[31m- ${r.entry.name}\x1B[0m \x1B[90m(${r.entry.role})\x1B[0m${r.entry.value ? ` "${r.entry.value.slice(0, 60)}"` : ""}`);
  }
  for (const c of changed.slice(0, 20)) {
    const fromVal = c.prev.value?.slice(0, 40) ?? "";
    const toVal = c.curr.value?.slice(0, 40) ?? "";
    lines.push(`  \x1B[33m~ ${c.curr.name}\x1B[0m \x1B[90m(${c.curr.role})\x1B[0m "${fromVal}" → "${toVal}"`);
  }
  if (added.length > 30 || removed.length > 30 || changed.length > 20) {
    lines.push(`  \x1B[90m... (truncated, use --json for full output)\x1B[0m`);
  }
  return lines.join("\r\n");
}
function handleEnv() {
  return Object.entries(state.env).map(([k, v]) => `\x1B[33m${k}\x1B[0m=${v}`).join("\r\n");
}
function handleExport(args) {
  if (args.length === 0) {
    return "\x1B[31mUsage: export KEY=VALUE (see export --help)\x1B[0m";
  }
  const joined = args.join(" ");
  const eqIndex = joined.indexOf("=");
  if (eqIndex === -1) {
    return "\x1B[31mUsage: export KEY=VALUE\x1B[0m";
  }
  const key = joined.slice(0, eqIndex).trim();
  const value = joined.slice(eqIndex + 1).trim();
  state.env[key] = value;
  persistState();
  return `\x1B[32m✓ ${key}=${value}\x1B[0m`;
}
async function handleNavigate(args) {
  if (args.length === 0) {
    return "\x1B[31mUsage: navigate <url> (see navigate --help)\x1B[0m";
  }
  ensureInsideTab();
  let url = args[0];
  if (!url.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//)) {
    url = "https://" + url;
  }
  const tabId = state.activeTabId;
  await cdp.detach();
  state.activeTabId = null;
  invalidateTreeCache();
  await chrome.tabs.update(tabId, { url });
  await new Promise((resolve) => {
    const listener = (id, info) => {
      if (id === tabId && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }, 5e3);
  });
  try {
    const { nodeCount } = await cdpSwitchToTab(tabId);
    const domStart = getDomStartIndex(state.path);
    if (domStart >= 0) {
      state.path = state.path.slice(0, domStart);
    }
    const tab = await chrome.tabs.get(tabId);
    return [
      `\x1B[32m✓ Navigated\x1B[0m`,
      `  \x1B[37mURL:   ${tab.url ?? url}\x1B[0m`,
      `  \x1B[37mTitle: ${tab.title ?? "unknown"}\x1B[0m`,
      `  \x1B[90mAX Nodes: ${nodeCount}\x1B[0m`,
      ""
    ].join("\r\n");
  } catch (err) {
    return `\x1B[32m✓ Navigated to ${url}\x1B[0m\r
\x1B[31mRe-attach failed: ${err.message}\x1B[0m`;
  }
}
async function handleOpen(args) {
  if (args.length === 0) {
    return "\x1B[31mUsage: open <url> (see open --help)\x1B[0m";
  }
  let url = args[0];
  if (!url.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//)) {
    url = "https://" + url;
  }
  const isolated = groupMode === "isolated" && sessionGroupId !== null;
  const tab = await chrome.tabs.create({ url, active: !isolated });
  if (!tab.id) return "\x1B[31mError: Failed to create tab.\x1B[0m";
  if (isolated) {
    createdTabIds.add(tab.id);
    try {
      await chrome.tabs.group({ tabIds: [tab.id], groupId: sessionGroupId });
    } catch {
    }
  }
  await new Promise((resolve) => {
    const listener = (id, info) => {
      if (id === tab.id && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }, 5e3);
  });
  try {
    const { nodeCount } = await cdpSwitchToTab(tab.id);
    state.path = ["tabs", String(tab.id)];
    const updatedTab = await chrome.tabs.get(tab.id);
    return [
      `\x1B[32m✓ Opened new tab\x1B[0m`,
      `  \x1B[37mURL:   ${updatedTab.url ?? url}\x1B[0m`,
      `  \x1B[37mTitle: ${updatedTab.title ?? "unknown"}\x1B[0m`,
      `  \x1B[90mAX Nodes: ${nodeCount}\x1B[0m`,
      ""
    ].join("\r\n");
  } catch (err) {
    state.path = ["tabs", String(tab.id)];
    return `\x1B[32m✓ Opened ${url}\x1B[0m\r
\x1B[31mAttach failed: ${err.message}\x1B[0m`;
  }
}
function handleConnect(args) {
  const pa = parseArgs(args);
  const port = pa.named["--port"] ? parseInt(pa.named["--port"], 10) : 9876;
  if (pa.positional.length === 0) {
    if (wsConnected) {
      return `\x1B[32mConnected\x1B[0m to MCP server on port ${wsPort}.\r
Run \x1B[33mdisconnect\x1B[0m to close.`;
    }
    if (wsEnabled && wsToken) {
      return `\x1B[33mConnecting\x1B[0m to MCP server on port ${wsPort}... (waiting for server)\r
Run \x1B[33mdisconnect\x1B[0m to cancel.`;
    }
    return "\x1B[31mUsage: connect <token> (see connect --help)\x1B[0m";
  }
  const token = pa.positional[0];
  wsToken = token;
  wsPort = port;
  wsEnabled = true;
  chrome.storage.local.set({ ws_enabled: true, ws_token: token, ws_port: port });
  wsConnect();
  return [
    "\x1B[1;31m┌─────────────────────────────────────────────────────────┐\x1B[0m",
    "\x1B[1;31m│\x1B[0m  \x1B[1;33m⚠  SECURITY WARNING\x1B[0m                                    \x1B[1;31m│\x1B[0m",
    "\x1B[1;31m│\x1B[0m                                                         \x1B[1;31m│\x1B[0m",
    "\x1B[1;31m│\x1B[0m  You are granting an external process (MCP server)      \x1B[1;31m│\x1B[0m",
    "\x1B[1;31m│\x1B[0m  the ability to execute commands in your browser.       \x1B[1;31m│\x1B[0m",
    "\x1B[1;31m│\x1B[0m                                                         \x1B[1;31m│\x1B[0m",
    "\x1B[1;31m│\x1B[0m  \x1B[37m• Only connect to MCP servers you started yourself\x1B[0m    \x1B[1;31m│\x1B[0m",
    "\x1B[1;31m│\x1B[0m  \x1B[37m• The MCP server controls what commands are allowed\x1B[0m   \x1B[1;31m│\x1B[0m",
    "\x1B[1;31m│\x1B[0m  \x1B[37m• Use --allow-write on the server to enable clicks\x1B[0m   \x1B[1;31m│\x1B[0m",
    "\x1B[1;31m│\x1B[0m  \x1B[37m• Run 'disconnect' to stop at any time\x1B[0m               \x1B[1;31m│\x1B[0m",
    "\x1B[1;31m└─────────────────────────────────────────────────────────┘\x1B[0m",
    "",
    `\x1B[32m✓ Connecting to MCP server on ws://127.0.0.1:${port}\x1B[0m`,
    ""
  ].join("\r\n");
}
function handleDisconnect() {
  if (!wsEnabled && !wsConnected) {
    return "\x1B[33mNot connected to any MCP server.\x1B[0m";
  }
  wsDisconnect();
  chrome.storage.local.set({ ws_enabled: false });
  return "\x1B[32m✓ Disconnected from MCP server.\x1B[0m";
}
async function handleDebug(args) {
  ensureInsideTab();
  await ensureFreshTree();
  const sub = args[0] ?? "stats";
  const currentId = getCurrentNodeId();
  if (sub === "stats") {
    const currentNode = nodeMap.get(currentId);
    const totalNodes = nodeMap.size;
    let ignoredCount = 0;
    let genericCount = 0;
    let withChildrenCount = 0;
    let iframeCount = 0;
    for (const node of nodeMap.values()) {
      if (node.ignored) ignoredCount++;
      if (node.role?.value === "generic") genericCount++;
      if (node.childIds && node.childIds.length > 0) withChildrenCount++;
      const r = node.role?.value ?? "";
      if (r === "Iframe" || r === "IframePresentational") iframeCount++;
    }
    return [
      "\x1B[1;36m--- Debug Stats ---\x1B[0m",
      `  Total AX nodes:   ${totalNodes}`,
      `  Ignored nodes:    ${ignoredCount}`,
      `  Generic nodes:    ${genericCount}`,
      `  With children:    ${withChildrenCount}`,
      `  Iframes:          ${iframeCount}`,
      `  CWD node ID:      ${currentId}`,
      `  CWD role:         ${currentNode?.role?.value ?? "?"}`,
      `  CWD name:         ${currentNode?.name?.value ?? "(none)"}`,
      `  CWD childIds:     ${currentNode?.childIds?.length ?? 0}`,
      `  CWD ignored:      ${currentNode?.ignored ?? false}`
    ].join("\r\n");
  }
  if (sub === "raw") {
    const currentNode = nodeMap.get(currentId);
    if (!currentNode?.childIds) return "No children";
    const lines = ["\x1B[1;36m--- Raw Children ---\x1B[0m"];
    for (const childId of currentNode.childIds.slice(0, 30)) {
      const child = nodeMap.get(childId);
      if (!child) {
        lines.push(`  \x1B[31m${childId}: NOT IN MAP\x1B[0m`);
        continue;
      }
      const role = child.role?.value ?? "?";
      const name = child.name?.value ?? "";
      const ign = child.ignored ? " \x1B[31m[IGNORED]\x1B[0m" : "";
      const nChildren = child.childIds?.length ?? 0;
      lines.push(`  ${childId}: ${role} "${name}" (${nChildren} children)${ign}`);
    }
    if ((currentNode.childIds?.length ?? 0) > 30) {
      lines.push(`  \x1B[90m... and ${currentNode.childIds.length - 30} more\x1B[0m`);
    }
    return lines.join("\r\n");
  }
  if (sub === "node") {
    const nodeId = args[1];
    if (!nodeId) return "\x1B[31mUsage: debug node <nodeId>\x1B[0m";
    const node = nodeMap.get(nodeId);
    if (!node) return `\x1B[31mNode ${nodeId} not found\x1B[0m`;
    return [
      `\x1B[1;36m--- Node ${nodeId} ---\x1B[0m`,
      `  role:     ${node.role?.value ?? "?"}`,
      `  name:     ${node.name?.value ?? "(none)"}`,
      `  ignored:  ${node.ignored ?? false}`,
      `  backend:  ${node.backendDOMNodeId ?? "none"}`,
      `  children: ${node.childIds?.length ?? 0} [${(node.childIds ?? []).slice(0, 5).join(", ")}${(node.childIds?.length ?? 0) > 5 ? "..." : ""}]`
    ].join("\r\n");
  }
  return COMMAND_HELP["debug"] ?? "debug stats | debug raw | debug node <id>";
}
//# sourceMappingURL=background.js.map
