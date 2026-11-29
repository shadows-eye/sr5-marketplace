/**
 * Lightweight Node DOM & Foundry VTT v14 stub for unit-testing MarketShouterApp
 * and BasketService without a browser.
 */

class StubClassList {
    constructor(el) {
        this._el = el;
        this._set = new Set();
    }

    _syncFromString(str) {
        this._set = new Set(String(str || "").split(/\s+/).filter(Boolean));
    }

    _syncToAttr() {
        this._el._attrs.class = Array.from(this._set).join(" ");
    }

    add(...tokens) {
        let changed = false;
        for (const t of tokens) {
            if (t && !this._set.has(t)) {
                this._set.add(t);
                changed = true;
            }
        }
        if (changed) {
            this._syncToAttr();
            this._el._notifyMutation("attributes", "class");
        }
    }

    remove(...tokens) {
        let changed = false;
        for (const t of tokens) {
            if (this._set.delete(t)) changed = true;
        }
        if (changed) {
            this._syncToAttr();
            this._el._notifyMutation("attributes", "class");
        }
    }

    toggle(token, force) {
        const shouldAdd = force !== undefined ? Boolean(force) : !this._set.has(token);
        if (shouldAdd) this.add(token);
        else this.remove(token);
        return shouldAdd;
    }

    contains(token) {
        return this._set.has(token);
    }

    toString() {
        return Array.from(this._set).join(" ");
    }
}

export class StubElement {
    constructor(tagName = "div", ownerDocument = null) {
        this.tagName = tagName.toUpperCase();
        this.ownerDocument = ownerDocument;
        this.parentNode = null;
        this.children = [];
        this._attrs = {};
        this._listeners = new Map();
        this._textContent = "";
        this._innerHTML = "";
        this._value = "";
        this.selectionStart = 0;
        this.selectionEnd = 0;
        this.offsetWidth = 0;
        this._rect = { top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 };
        this.styleWrites = [];
        this.classList = new StubClassList(this);
        this.dataset = {};
        this._observers = new Set();

        const rawStyle = {};
        const self = this;
        this.style = new Proxy(rawStyle, {
            set(target, prop, val) {
                const strVal = val === undefined || val === null ? "" : String(val);
                self.styleWrites.push({ prop: String(prop), value: strVal });
                target[prop] = strVal;
                self._notifyMutation("attributes", "style");
                return true;
            },
            get(target, prop) {
                return target[prop] ?? "";
            }
        });
    }

    get id() { return this._attrs.id || ""; }
    set id(val) { this._attrs.id = String(val); }

    get className() { return this.classList.toString(); }
    set className(val) {
        this.classList._syncFromString(val);
        this.classList._syncToAttr();
        this._notifyMutation("attributes", "class");
    }

    get textContent() { return this._textContent; }
    set textContent(val) { this._textContent = String(val ?? ""); }

    get innerHTML() { return this._innerHTML; }
    set innerHTML(val) { this._innerHTML = String(val ?? ""); }

    get value() { return this._value; }
    set value(val) { this._value = String(val ?? ""); }

    setAttribute(name, value) {
        const str = String(value);
        this._attrs[name] = str;
        if (name === "class") this.classList._syncFromString(str);
        if (name.startsWith("data-")) {
            const camel = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
            this.dataset[camel] = str;
        }
        this._notifyMutation("attributes", name);
    }

    getAttribute(name) {
        return name in this._attrs ? this._attrs[name] : null;
    }

    appendChild(child) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        child.ownerDocument = this.ownerDocument;
        this.children.push(child);
        this._notifyMutation("childList", null, [child], []);
        return child;
    }

    removeChild(child) {
        const idx = this.children.indexOf(child);
        if (idx !== -1) {
            this.children.splice(idx, 1);
            child.parentNode = null;
            this._notifyMutation("childList", null, [], [child]);
        }
        return child;
    }

    remove() {
        if (this.parentNode) this.parentNode.removeChild(this);
    }

    contains(node) {
        if (!node) return false;
        if (node === this) return true;
        return this.children.some((c) => c.contains(node));
    }

    addEventListener(type, fn) {
        if (!this._listeners.has(type)) this._listeners.set(type, new Set());
        this._listeners.get(type).add(fn);
    }

    removeEventListener(type, fn) {
        this._listeners.get(type)?.delete(fn);
    }

    dispatchEvent(event) {
        const ev = typeof event === "string" ? { type: event } : event;
        ev.target ??= this;
        ev.currentTarget = this;
        ev.preventDefault ??= () => {};
        ev.stopPropagation ??= () => {};
        for (const fn of this._listeners.get(ev.type) || []) {
            fn.call(this, ev);
        }
        return true;
    }

    focus() {
        if (this.ownerDocument) {
            this.ownerDocument.activeElement = this;
        }
        this.dispatchEvent({ type: "focus", target: this });
        this.dispatchEvent({ type: "focusin", target: this });
    }

    blur(relatedTarget = null) {
        if (this.ownerDocument && this.ownerDocument.activeElement === this) {
            this.ownerDocument.activeElement = relatedTarget;
        }
        this.dispatchEvent({ type: "blur", target: this, relatedTarget });
        this.dispatchEvent({ type: "focusout", target: this, relatedTarget });
    }

    setSelectionRange(start, end) {
        this.selectionStart = start;
        this.selectionEnd = end;
    }

    getBoundingClientRect() {
        return { ...this._rect };
    }

    _matchesSimpleSelector(sel) {
        const trimmed = sel.trim();
        if (!trimmed) return false;

        const parts = trimmed.split(/\s+/);
        if (parts.length > 1) {
            // Match last segment on self and walk ancestors for preceding segments
            if (!this._matchesCompound(parts[parts.length - 1])) return false;
            let curr = this.parentNode;
            for (let i = parts.length - 2; i >= 0; i--) {
                while (curr && !curr._matchesCompound(parts[i])) {
                    curr = curr.parentNode;
                }
                if (!curr) return false;
                curr = curr.parentNode;
            }
            return true;
        }
        return this._matchesCompound(trimmed);
    }

    _matchesCompound(compound) {
        // Handle :not(...) clauses
        let rest = compound;
        const notMatches = [...rest.matchAll(/:not\(([^)]+)\)/g)];
        for (const m of notMatches) {
            if (this._matchesCompound(m[1])) return false;
        }
        rest = rest.replace(/:not\([^)]+\)/g, "");

        const idMatches = [...rest.matchAll(/#([A-Za-z0-9_-]+)/g)];
        for (const m of idMatches) {
            if (this.id !== m[1]) return false;
        }
        rest = rest.replace(/#[A-Za-z0-9_-]+/g, "");

        const classMatches = [...rest.matchAll(/\.([A-Za-z0-9_-]+)/g)];
        for (const m of classMatches) {
            if (!this.classList.contains(m[1])) return false;
        }
        rest = rest.replace(/\.[A-Za-z0-9_-]+/g, "");

        if (rest && !/^[a-zA-Z0-9_-]+$/.test(rest)) return false;
        if (rest && this.tagName.toLowerCase() !== rest.toLowerCase()) return false;
        return true;
    }

    _matchesSelectorList(selector) {
        return selector.split(",").some((s) => this._matchesSimpleSelector(s));
    }

    querySelectorAll(selector) {
        const out = [];
        const walk = (node) => {
            for (const child of node.children) {
                if (child._matchesSelectorList(selector)) out.push(child);
                walk(child);
            }
        };
        walk(this);
        return out;
    }

    querySelector(selector) {
        return this.querySelectorAll(selector)[0] ?? null;
    }

    _notifyMutation(type, attributeName = null, addedNodes = [], removedNodes = []) {
        const record = { type, target: this, attributeName, addedNodes, removedNodes };
        let curr = this;
        while (curr) {
            for (const entry of curr._observers) {
                const { observer, options } = entry;
                if (curr !== this && !options.subtree) continue;
                if (type === "attributes" && !options.attributes) continue;
                if (type === "attributes" && options.attributeFilter && !options.attributeFilter.includes(attributeName)) continue;
                if (type === "childList" && !options.childList) continue;
                observer._enqueue(record);
            }
            curr = curr.parentNode;
        }
    }
}

export class StubDocument {
    constructor() {
        this.body = new StubElement("body", this);
        this.activeElement = null;
        this._listeners = new Map();
    }

    createElement(tag) {
        return new StubElement(tag, this);
    }

    getElementById(id) {
        return this.body.querySelector(`#${id}`);
    }

    querySelector(sel) {
        return this.body.querySelector(sel);
    }

    querySelectorAll(sel) {
        return this.body.querySelectorAll(sel);
    }

    addEventListener(type, fn) {
        if (!this._listeners.has(type)) this._listeners.set(type, new Set());
        this._listeners.get(type).add(fn);
    }

    removeEventListener(type, fn) {
        this._listeners.get(type)?.delete(fn);
    }

    dispatchEvent(event) {
        for (const fn of this._listeners.get(event.type) || []) {
            fn(event);
        }
    }
}

export class StubMutationObserver {
    static instances = [];

    constructor(callback) {
        this.callback = callback;
        this._registrations = [];
        this._pending = [];
        StubMutationObserver.instances.push(this);
    }

    observe(target, options = {}) {
        const entry = { observer: this, target, options };
        target._observers.add(entry);
        this._registrations.push(entry);
    }

    disconnect() {
        for (const entry of this._registrations) {
            entry.target._observers.delete(entry);
        }
        this._registrations = [];
        this._pending = [];
    }

    _enqueue(record) {
        this._pending.push(record);
        // Fire synchronously in microtask-like flush or directly so loops show immediately
        queueMicrotask(() => {
            if (this._pending.length === 0) return;
            const batch = this._pending.splice(0);
            this.callback(batch, this);
        });
    }
}

export class StubResizeObserver {
    static instances = [];

    constructor(callback) {
        this.callback = callback;
        this.targets = new Set();
        StubResizeObserver.instances.push(this);
    }

    observe(target) {
        this.targets.add(target);
    }

    unobserve(target) {
        this.targets.delete(target);
    }

    disconnect() {
        this.targets.clear();
    }

    trigger(target = null) {
        const entries = (target ? [target] : Array.from(this.targets)).map((t) => ({ target: t }));
        if (entries.length > 0) this.callback(entries, this);
    }
}

export function buildMarketShouterDom(doc, context = {}) {
    const root = doc.createElement("div");
    root.id = "marketshouter";
    root.className = "marketshouter-app sr5-marketplace window-app";

    const container = doc.createElement("div");
    container.className = `marketshouter-container pos-${context.positionClass || "top-right"}${context.isExpanded ? " is-expanded" : ""}`;
    if (context.initialPositionStyle) {
        for (const decl of context.initialPositionStyle.split(";")) {
            const [k, v] = decl.split(":").map((s) => s.trim());
            if (k && v) container.style[k] = v;
        }
        container.styleWrites.length = 0;
    }

    const bar = doc.createElement("div");
    bar.className = "marketshouter-bar";

    const searchWrap = doc.createElement("div");
    searchWrap.className = "marketshouter-search-wrap";

    const searchInput = doc.createElement("input");
    searchInput.className = "marketshouter-search";
    searchInput.value = context.searchQuery || "";

    const clearBtn = doc.createElement("i");
    clearBtn.className = `fas fa-times marketshouter-clear-btn${context.searchQuery ? "" : " is-hidden"}`;

    searchWrap.appendChild(searchInput);
    searchWrap.appendChild(clearBtn);
    bar.appendChild(searchWrap);

    const iconsArea = doc.createElement("div");
    iconsArea.className = "marketshouter-icons-area";

    if (context.isGM) {
        const megaBtn = doc.createElement("button");
        megaBtn.className = "marketshouter-icon-btn marketshouter-megaphone-btn";
        megaBtn.setAttribute("data-action", "openReview");
        const megaIcon = doc.createElement("i");
        megaIcon.className = "fas fa-bullhorn";
        megaBtn.appendChild(megaIcon);
        if ((context.pendingCount || 0) > 0) {
            const badge = doc.createElement("span");
            badge.className = "marketshouter-badge megaphone-badge";
            badge.textContent = String(context.pendingCount);
            megaBtn.appendChild(badge);
        }
        iconsArea.appendChild(megaBtn);
    }

    const shopBtn = doc.createElement("button");
    shopBtn.className = "marketshouter-icon-btn marketshouter-shop-btn";
    shopBtn.setAttribute("data-action", "openMarketplace");
    iconsArea.appendChild(shopBtn);

    const basketBtn = doc.createElement("button");
    basketBtn.className = "marketshouter-icon-btn marketshouter-basket-btn";
    basketBtn.setAttribute("data-action", "openCart");
    const basketIcon = doc.createElement("i");
    basketIcon.className = "fas fa-shopping-basket";
    basketBtn.appendChild(basketIcon);
    if ((context.itemCount || 0) > 0) {
        const badge = doc.createElement("span");
        badge.className = "marketshouter-badge";
        badge.textContent = String(context.itemCount);
        basketBtn.appendChild(badge);
    }
    iconsArea.appendChild(basketBtn);

    bar.appendChild(iconsArea);
    container.appendChild(bar);

    const resultsPanel = doc.createElement("div");
    resultsPanel.className = "marketshouter-results is-hidden";
    const resultsHeader = doc.createElement("div");
    resultsHeader.className = "marketshouter-results-header";
    const countSpan = doc.createElement("span");
    countSpan.className = "results-count";
    resultsHeader.appendChild(countSpan);
    const resultsList = doc.createElement("ul");
    resultsList.className = "marketshouter-results-list";
    resultsPanel.appendChild(resultsHeader);
    resultsPanel.appendChild(resultsList);
    container.appendChild(resultsPanel);

    root.appendChild(container);
    return root;
}

export function installFoundryEnvironment(options = {}) {
    const doc = new StubDocument();
    StubMutationObserver.instances = [];
    StubResizeObserver.instances = [];

    let rafSeq = 1;
    const rafCallbacks = new Map();
    const requestAnimationFrameStub = (cb) => {
        const id = rafSeq++;
        rafCallbacks.set(id, cb);
        return id;
    };
    const cancelAnimationFrameStub = (id) => {
        rafCallbacks.delete(id);
    };
    const flushAnimationFrames = () => {
        const entries = Array.from(rafCallbacks.entries());
        rafCallbacks.clear();
        for (const [, cb] of entries) cb(16);
    };

    const windowListeners = new Map();
    const windowStub = {
        innerWidth: options.innerWidth ?? 1440,
        innerHeight: options.innerHeight ?? 900,
        document: doc,
        addEventListener(type, fn) {
            if (!windowListeners.has(type)) windowListeners.set(type, new Set());
            windowListeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            windowListeners.get(type)?.delete(fn);
        },
        dispatchEvent(ev) {
            for (const fn of windowListeners.get(ev.type) || []) fn(ev);
        }
    };

    const instances = new Map();
    const hooksMap = new Map();

    class StubApplicationV2 {
        constructor(appOptions = {}) {
            this.options = appOptions;
            this.element = null;
            this.rendered = false;
            this.renderCount = 0;
        }
        static get DEFAULT_OPTIONS() {
            return { actions: {}, classes: [], window: {} };
        }
        async _prepareContext() { return {}; }
        _preRender() {}
        _onRender() {}
        async render(forceOrOptions = false) {
            const opts = typeof forceOrOptions === "boolean" ? { force: forceOrOptions } : (forceOrOptions || {});
            this._preRender({}, opts);
            const ctx = await this._prepareContext(opts);
            this.renderCount += 1;
            const prev = this.element;
            this.element = buildMarketShouterDom(doc, ctx);
            if (prev?.parentNode) {
                prev.parentNode.removeChild(prev);
            }
            doc.body.appendChild(this.element);
            this.rendered = true;
            this._onRender(ctx, opts);
            return this;
        }
        async close() {
            this.rendered = false;
            if (this.element?.parentNode) this.element.parentNode.removeChild(this.element);
            this.element = null;
            return this;
        }
    }

    const deepGet = (obj, path) => path.split(".").reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);

    const setFlagCalls = [];
    const defaultUser = options.user || {
        id: "user-1",
        isGM: false,
        flags: { "sr5-marketplace": { basket: { shoppingCartItems: [] } } },
        getFlag(scope, key) {
            return this.flags?.[scope]?.[key];
        },
        async setFlag(scope, key, val) {
            setFlagCalls.push({ userId: this.id, scope, key, val });
            this.flags[scope] ??= {};
            this.flags[scope][key] = val;
            return this;
        }
    };

    const usersList = options.users || [defaultUser];
    const usersCollection = {
        get: (id) => usersList.find((u) => u.id === id),
        filter: (fn) => usersList.filter(fn),
        [Symbol.iterator]: () => usersList[Symbol.iterator]()
    };

    const settingsState = {
        "sr5-marketplace.marketshouterPosition": options.position || "top-right",
        "sr5-marketplace.allowWorldItemsInMarket": true,
        "sr5-marketplace.allowedCompendiums": null
    };

    globalThis.document = doc;
    globalThis.window = windowStub;
    globalThis.MutationObserver = StubMutationObserver;
    globalThis.ResizeObserver = StubResizeObserver;
    globalThis.requestAnimationFrame = requestAnimationFrameStub;
    globalThis.cancelAnimationFrame = cancelAnimationFrameStub;
    globalThis.Hooks = {
        on(name, fn) {
            if (!hooksMap.has(name)) hooksMap.set(name, new Set());
            hooksMap.get(name).add(fn);
        },
        once() {},
        callAll(name, ...args) {
            for (const fn of hooksMap.get(name) || []) fn(...args);
        }
    };
    globalThis.ui = {
        sidebar: { collapsed: options.sidebarCollapsed ?? false },
        notifications: { warn() {}, error() {}, info() {} }
    };
    globalThis.canvas = options.canvas || {
        ready: true,
        tokens: { controlled: [], placeables: [] },
        scene: { regions: [] }
    };
    globalThis.fromUuid = options.fromUuid || (async () => null);
    globalThis.foundry = {
        applications: {
            api: {
                ApplicationV2: StubApplicationV2,
                HandlebarsApplicationMixin: (Base) => class extends Base {}
            },
            instances
        },
        utils: {
            mergeObject: (a, b) => {
                const out = { ...a };
                for (const [k, v] of Object.entries(b || {})) {
                    if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) {
                        out[k] = globalThis.foundry.utils.mergeObject(out[k], v);
                    } else {
                        out[k] = v;
                    }
                }
                return out;
            },
            deepClone: (o) => structuredClone(o),
            randomID: () => "stub-id-1",
            hasProperty: (obj, path) => deepGet(obj, path) !== undefined,
            getProperty: (obj, path) => deepGet(obj, path),
            setProperty: (obj, path, value) => {
                const parts = path.split(".");
                let curr = obj;
                for (let i = 0; i < parts.length - 1; i++) {
                    curr[parts[i]] ??= {};
                    curr = curr[parts[i]];
                }
                curr[parts[parts.length - 1]] = value;
                return true;
            }
        }
    };
    globalThis.game = {
        ready: true,
        user: defaultUser,
        users: usersCollection,
        packs: [],
        items: [],
        actors: [],
        modules: new Map(),
        i18n: {
            lang: "en",
            localize: (k) => k,
            format: (k, d) => `${k}:${JSON.stringify(d)}`
        },
        settings: {
            get: (ns, key) => settingsState[`${ns}.${key}`],
            set: async (ns, key, val) => { settingsState[`${ns}.${key}`] = val; }
        },
        sr5marketplace: {
            api: {
                marketplace: {
                    getPendingRequestCount: () => options.pendingCount ?? 0
                },
                itemBuilder: {
                    open: () => {}
                }
            }
        }
    };

    return {
        doc,
        windowStub,
        instances,
        setFlagCalls,
        settingsState,
        flushAnimationFrames,
        StubMutationObserver,
        StubResizeObserver
    };
}
