// The few DOM features the small view modules use, so their wiring can be tested in Node. Not a browser: layout,
// CSS and focus order still need a real one.
class FakeNode {
  constructor(tag, document) {
    Object.assign(this, { tagName: tag.toUpperCase(), ownerDocument: document, parentNode: null, childNodes: [], attributes: new Map(), listeners: new Map() });
    this.className = "";
    const names = () => this.className.split(/\s+/).filter(Boolean);
    this.classList = {
      contains: (name) => names().includes(name),
      add: (name) => this.classList.toggle(name, true),
      remove: (name) => this.classList.toggle(name, false),
      toggle: (name, force = !names().includes(name)) => {
        this.className = [...names().filter((other) => other !== name), ...(force ? [name] : [])].join(" ");
        return force;
      },
    };
  }

  setAttribute(name, value) { if (name === "class") this.className = String(value); else this.attributes.set(name, String(value)); }
  // As on real inputs, the attribute is the value until a script sets one.
  get value() { return this.setValue ?? this.getAttribute("value") ?? ""; }
  set value(value) { this.setValue = String(value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  get children() { return this.childNodes.filter((node) => node instanceof FakeNode); }
  get textContent() { return this.childNodes.map((node) => (typeof node === "string" ? node : node.textContent)).join(""); }
  set textContent(text) { this.replaceChildren(...(text === "" ? [] : [String(text)])); }
  append(...nodes) {
    for (const node of nodes) {
      if (node instanceof FakeNode) {
        node.parentNode?.childNodes.splice(node.parentNode.childNodes.indexOf(node), 1);
        node.parentNode = this;
      }
      this.childNodes.push(node instanceof FakeNode ? node : String(node));
    }
  }
  replaceChildren(...nodes) {
    for (const node of this.children) node.parentNode = null;
    this.childNodes = [];
    this.append(...nodes);
    if (this.ownerDocument.activeElement && !this.ownerDocument.activeElement.isConnected) this.ownerDocument.activeElement = null;
  }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentNode?.isConnected); }
  contains(node) { return Boolean(node) && (node === this || this.contains(node.parentNode)); }
  *walk() { for (const child of this.children) { yield child; yield* child.walk(); } }
  /** Supports `[name]`, `.class` and a tag name. */
  querySelectorAll(selector) {
    const test = selector.startsWith("[") ? (node) => node.attributes.has(selector.slice(1, -1))
      : selector.startsWith(".") ? (node) => node.classList.contains(selector.slice(1)) : (node) => node.tagName === selector.toUpperCase();
    return [...this.walk()].filter(test);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  focus() { if (this.isConnected) this.ownerDocument.activeElement = this; }
  getBoundingClientRect() { return { width: 400, height: 160 }; }
  addEventListener(type, listener) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]); }
  async fire(type, fields = {}) {
    const event = { type, target: this, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...fields };
    for (let node = this; node && !event.stopped; node = node.parentNode) for (const listener of node.listeners.get(type) ?? []) await listener(event);
    return event;
  }
  click() { return this.disabled ? undefined : this.fire("click"); }
}

/** A document for `globalThis.document`, with `div(...)` to make connected containers. */
export function fakeDocument() {
  const document = { activeElement: null, createElement: (tag) => new FakeNode(tag, document), createElementNS: (_ns, tag) => new FakeNode(tag, document) };
  document.body = document.createElement("body");
  document.div = () => {
    const node = document.createElement("div");
    document.body.append(node);
    return node;
  };
  return document;
}

export const byText = (root, text) => [...root.walk()].find((node) => ["BUTTON", "A"].includes(node.tagName) && node.textContent.includes(text)) ?? null;
