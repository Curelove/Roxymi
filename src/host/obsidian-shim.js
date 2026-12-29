"use strict";

/**
 * Obsidian API Thin Shim for Bangumi Manager Standalone Desktop (Electron)
 * ------------------------------------------------------------------------
 * Only bundled when running `node build.js --desktop` (never included in Obsidian `main.js`).
 */

function getBridge() {
  if (typeof globalThis !== "undefined" && globalThis.__BANGUMI_STANDALONE_BRIDGE__) {
    return globalThis.__BANGUMI_STANDALONE_BRIDGE__;
  }
  if (typeof window !== "undefined" && window.__BANGUMI_STANDALONE_BRIDGE__) {
    return window.__BANGUMI_STANDALONE_BRIDGE__;
  }
  return null;
}

/* ============================== normalizePath & Platform ============================== */

function normalizePath(rawPath) {
  let s = String(rawPath || "").replace(/\\/g, "/");
  s = s.replace(/\/{2,}/g, "/");
  s = s.replace(/^\/+/, "").replace(/\/+$/, "");
  return s;
}

const Platform = {
  isDesktop: true,
  isDesktopApp: true,
  isMobile: false,
  isMobileApp: false,
  isPhone: false,
  isTablet: false,
  isIosApp: false,
  isAndroidApp: false,
  isSafari: false,
  get isWin() {
    return typeof process !== "undefined" ? process.platform === "win32" : true;
  },
  get isMacOS() {
    return typeof process !== "undefined" ? process.platform === "darwin" : false;
  },
  get isLinux() {
    return typeof process !== "undefined" ? process.platform === "linux" : false;
  },
  resourcePathPrefix: "bm-fs://local/"
};

/* ============================== DOM Prototype Helpers ============================== */

function splitClassList(clsInput) {
  if (!clsInput) return [];
  const rawList = Array.isArray(clsInput) ? clsInput : [clsInput];
  const out = [];
  for (const item of rawList) {
    if (!item) continue;
    for (const part of String(item).split(/\s+/)) {
      if (part) out.push(part);
    }
  }
  return out;
}

function applyDomElementInfo(el, o) {
  if (!el || o === undefined || o === null) return el;
  if (typeof o === "string") {
    const classes = splitClassList(o);
    if (classes.length) el.classList.add(...classes);
    return el;
  }
  if (typeof o !== "object") return el;

  if (o.cls) {
    const classes = splitClassList(o.cls);
    if (classes.length) el.classList.add(...classes);
  }
  if (o.text !== undefined && o.text !== null) {
    el.textContent = o.text instanceof Node ? "" : String(o.text);
    if (o.text instanceof Node) el.appendChild(o.text);
  }
  if (o.attr && typeof o.attr === "object") {
    for (const [k, v] of Object.entries(o.attr)) {
      if (v === null || v === false || v === undefined) {
        el.removeAttribute(k);
      } else {
        el.setAttribute(k, v === true ? "" : String(v));
      }
    }
  }
  if (o.title !== undefined && o.title !== null) el.title = String(o.title);
  if (o.type !== undefined && o.type !== null && "type" in el) el.type = String(o.type);
  if (o.value !== undefined && o.value !== null && "value" in el) el.value = String(o.value);
  if (o.placeholder !== undefined && o.placeholder !== null && "placeholder" in el) {
    el.placeholder = String(o.placeholder);
  }
  if (o.href !== undefined && o.href !== null && "href" in el) el.href = String(o.href);
  return el;
}

function installDomShims(targetGlobal = typeof globalThis !== "undefined" ? globalThis : null) {
  const g = targetGlobal || globalThis;
  const doc = g && g.document ? g.document : typeof document !== "undefined" ? document : null;
  const ElemProto = g && g.Element ? g.Element.prototype : typeof Element !== "undefined" ? Element.prototype : null;
  const FragProto =
    g && g.DocumentFragment
      ? g.DocumentFragment.prototype
      : typeof DocumentFragment !== "undefined"
      ? DocumentFragment.prototype
      : null;

  const attachContainerMethods = (proto) => {
    if (!proto) return;
    if (!proto.createEl) {
      proto.createEl = function createEl(tag, o, callback) {
        const ownerDoc = this.ownerDocument || doc;
        const el = ownerDoc.createElement(String(tag || "div"));
        applyDomElementInfo(el, o);
        const targetParent = o && typeof o === "object" && o.parent ? o.parent : this;
        if (o && typeof o === "object" && o.prepend && typeof targetParent.prepend === "function") {
          targetParent.prepend(el);
        } else {
          targetParent.appendChild(el);
        }
        if (typeof callback === "function") callback(el);
        return el;
      };
    }
    if (!proto.createDiv) {
      proto.createDiv = function createDiv(o, callback) {
        return this.createEl("div", o, callback);
      };
    }
    if (!proto.createSpan) {
      proto.createSpan = function createSpan(o, callback) {
        return this.createEl("span", o, callback);
      };
    }
    if (!proto.createSvg) {
      proto.createSvg = function createSvg(tag, o, callback) {
        const ownerDoc = this.ownerDocument || doc;
        const el = ownerDoc.createElementNS("http://www.w3.org/2000/svg", String(tag || "svg"));
        applyDomElementInfo(el, o);
        this.appendChild(el);
        if (typeof callback === "function") callback(el);
        return el;
      };
    }
    if (!proto.empty) {
      proto.empty = function empty() {
        while (this.firstChild) {
          this.removeChild(this.firstChild);
        }
        return this;
      };
    }
    if (!proto.appendText) {
      proto.appendText = function appendText(val) {
        const ownerDoc = this.ownerDocument || doc;
        this.appendChild(ownerDoc.createTextNode(val == null ? "" : String(val)));
        return this;
      };
    }
  };

  attachContainerMethods(FragProto);

  if (ElemProto) {
    attachContainerMethods(ElemProto);
    if (!ElemProto.addClass) {
      ElemProto.addClass = function addClass(...classes) {
        const list = splitClassList(classes);
        if (list.length) this.classList.add(...list);
        return this;
      };
    }
    if (!ElemProto.removeClass) {
      ElemProto.removeClass = function removeClass(...classes) {
        const list = splitClassList(classes);
        if (list.length) this.classList.remove(...list);
        return this;
      };
    }
    if (!ElemProto.toggleClass) {
      ElemProto.toggleClass = function toggleClass(classes, force) {
        const list = splitClassList(classes);
        for (const cls of list) {
          if (force === undefined) this.classList.toggle(cls);
          else this.classList.toggle(cls, Boolean(force));
        }
        return this;
      };
    }
    if (!ElemProto.hasClass) {
      ElemProto.hasClass = function hasClass(cls) {
        return this.classList.contains(String(cls || ""));
      };
    }
    if (!ElemProto.setText) {
      ElemProto.setText = function setText(val) {
        this.textContent = val == null ? "" : String(val);
        return this;
      };
    }
    if (!ElemProto.setAttr) {
      ElemProto.setAttr = function setAttr(qualifiedName, val) {
        if (val === null || val === false || val === undefined) {
          this.removeAttribute(qualifiedName);
        } else {
          this.setAttribute(qualifiedName, val === true ? "" : String(val));
        }
        return this;
      };
    }
    if (!ElemProto.setAttrs) {
      ElemProto.setAttrs = function setAttrs(attrs) {
        if (attrs && typeof attrs === "object") {
          for (const [k, v] of Object.entries(attrs)) {
            this.setAttr(k, v);
          }
        }
        return this;
      };
    }
    if (!ElemProto.show) {
      ElemProto.show = function show() {
        if (this.style && this.style.display === "none") {
          this.style.display = this._bmPrevDisplay || "";
        }
        return this;
      };
    }
    if (!ElemProto.hide) {
      ElemProto.hide = function hide() {
        if (this.style && this.style.display !== "none") {
          this._bmPrevDisplay = this.style.display;
          this.style.display = "none";
        }
        return this;
      };
    }
    if (!ElemProto.isShown) {
      ElemProto.isShown = function isShown() {
        return this.style ? this.style.display !== "none" : true;
      };
    }
    if (!ElemProto.detach) {
      ElemProto.detach = function detach() {
        if (typeof this.remove === "function") this.remove();
        else if (this.parentNode) this.parentNode.removeChild(this);
        return this;
      };
    }
  }
}

if (typeof Element !== "undefined") {
  installDomShims(globalThis);
}

/* ============================== Icons (Lucide + Custom addIcon) ============================== */

const LUCIDE_ICON_PATHS = {
  book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
  "book-open": '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  "check-circle": '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  clapperboard: '<path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z"/><path d="m6.2 5.3 3.1 3.9"/><path d="m12.4 3.4 3.1 4"/><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  "external-link": '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  "file-text": '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8M16 13H8M16 17H8"/>',
  film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4"/>',
  filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  "folder-heart": '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/><path d="M14.5 11.5a2 2 0 0 0-2.5 1.9 2 2 0 0 0-2.5-1.9 2.2 2.2 0 0 0-1.5 2.1c0 1.8 4 4.1 4 4.1s4-2.3 4-4.1a2.2 2.2 0 0 0-1.5-2.1Z"/>',
  gamepad: '<line x1="6" x2="10" y1="12" y2="12"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="15" x2="15.01" y1="13" y2="13"/><line x1="18" x2="18.01" y1="11" y2="11"/><rect width="20" height="12" x="2" y="6" rx="2"/>',
  "gamepad-2": '<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/>',
  grip: '<circle cx="12" cy="5" r="1"/><circle cx="19" cy="5" r="1"/><circle cx="5" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="12" cy="19" r="1"/><circle cx="19" cy="19" r="1"/><circle cx="5" cy="19" r="1"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  "help-circle": '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  importer: '<path d="M12 3v12"/><path d="m8 11 4 4 4-4"/><path d="M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  label: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  "layout-grid": '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  library: '<path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  list: '<line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/><line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/><line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/>',
  "message-square": '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  minus: '<path d="M5 12h14"/>',
  note: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8M16 13H8M16 17H8"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
  pen: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  pencil: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  refresh: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  "refresh-cw": '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  remove: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  rss: '<path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/>',
  salon: '<rect width="18" height="18" x="3" y="3" rx="2"/><rect width="10" height="10" x="7" y="7" rx="1"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M3 12h2M19 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
  shuffle: '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>',
  sparkle: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
  sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
  timer: '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  "trash-2": '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
  "trending-up": '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  tv: '<rect width="20" height="15" x="2" y="7" rx="2"/><polyline points="17 2 12 7 7 2"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  wall: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  wand: '<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72Z"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/>',
  "x-circle": '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  "folder-open": '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  "chevron-down": '<path d="m6 9 6 6 6-6"/>',
  "chevron-right": '<path d="m9 18 6-6-6-6"/>',
  monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sliders: '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/>',
  save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
  "alert-circle": '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
};

const CUSTOM_ICON_REGISTRY = new Map();

function addIcon(iconId, svgContent) {
  if (!iconId) return;
  CUSTOM_ICON_REGISTRY.set(String(iconId), String(svgContent || ""));
}

function getIconIds() {
  const keys = new Set(Object.keys(LUCIDE_ICON_PATHS));
  for (const k of CUSTOM_ICON_REGISTRY.keys()) keys.add(k);
  return Array.from(keys);
}

function setIcon(parentEl, iconId) {
  if (!parentEl) return;
  const doc = parentEl.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (!doc) return;
  while (parentEl.firstChild) parentEl.removeChild(parentEl.firstChild);

  const id = String(iconId || "").trim();
  const custom = CUSTOM_ICON_REGISTRY.get(id);
  const tpl = doc.createElement("template");
  if (custom) {
    const trimmed = custom.trim();
    if (/^<svg\b/i.test(trimmed)) {
      tpl.innerHTML = trimmed;
    } else {
      tpl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="18" height="18" class="svg-icon ${id}">${trimmed}</svg>`;
    }
  } else {
    const body = LUCIDE_ICON_PATHS[id] || LUCIDE_ICON_PATHS.sparkles;
    tpl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-${id}">${body}</svg>`;
  }
  const svgNode = tpl.content && tpl.content.firstElementChild;
  if (svgNode) parentEl.appendChild(svgNode);
}

/* ============================== Events & Component ============================== */

class Events {
  constructor() {
    this._events = new Map();
  }

  on(name, callback, ctx) {
    if (typeof callback !== "function") return null;
    if (!this._events.has(name)) this._events.set(name, new Set());
    const ref = { name, callback, ctx, owner: this };
    this._events.get(name).add(ref);
    return ref;
  }

  off(name, callback) {
    const bucket = this._events.get(name);
    if (!bucket) return;
    for (const ref of Array.from(bucket)) {
      if (ref.callback === callback) bucket.delete(ref);
    }
  }

  offref(ref) {
    if (!ref || !ref.name) return;
    const bucket = this._events.get(ref.name);
    if (bucket) bucket.delete(ref);
  }

  trigger(name, ...args) {
    const bucket = this._events.get(name);
    if (!bucket) return;
    for (const ref of Array.from(bucket)) {
      try {
        ref.callback.apply(ref.ctx || null, args);
      } catch (err) {
        console.warn(`[StandaloneShim] Event "${name}" listener error:`, err);
      }
    }
  }
}

class Component {
  constructor() {
    this._loaded = false;
    this._children = [];
    this._cleanups = [];
    this._eventRefs = [];
    this._intervals = [];
    this._domEvents = [];
  }

  load() {
    if (this._loaded) return;
    this._loaded = true;
    this.onload();
    for (const c of this._children) {
      if (c && typeof c.load === "function") c.load();
    }
  }

  unload() {
    if (!this._loaded) return;
    this._loaded = false;
    for (const c of Array.from(this._children)) {
      if (c && typeof c.unload === "function") c.unload();
    }
    this.onunload();
    for (const fn of this._cleanups.splice(0)) {
      try {
        fn();
      } catch (_) {}
    }
    for (const ref of this._eventRefs.splice(0)) {
      try {
        if (ref && ref.owner && typeof ref.owner.offref === "function") {
          ref.owner.offref(ref);
        }
      } catch (_) {}
    }
    for (const id of this._intervals.splice(0)) {
      try {
        clearInterval(id);
      } catch (_) {}
    }
    for (const d of this._domEvents.splice(0)) {
      try {
        d.el.removeEventListener(d.type, d.cb, d.opts);
      } catch (_) {}
    }
  }

  onload() {}
  onunload() {}

  addChild(child) {
    if (child) {
      this._children.push(child);
      if (this._loaded && typeof child.load === "function") child.load();
    }
    return child;
  }

  removeChild(child) {
    const idx = this._children.indexOf(child);
    if (idx >= 0) {
      this._children.splice(idx, 1);
      if (child && typeof child.unload === "function") child.unload();
    }
    return child;
  }

  register(cb) {
    if (typeof cb === "function") this._cleanups.push(cb);
  }

  registerEvent(eventRef) {
    if (eventRef) this._eventRefs.push(eventRef);
  }

  registerInterval(id) {
    if (id !== undefined && id !== null) this._intervals.push(id);
    return id;
  }

  registerDomEvent(el, type, cb, opts) {
    if (!el || typeof el.addEventListener !== "function") return;
    el.addEventListener(type, cb, opts);
    this._domEvents.push({ el, type, cb, opts });
  }
}

/* ============================== Plugin / SettingTab / ItemView ============================== */

class Plugin extends Component {
  constructor(app, manifest) {
    super();
    this.app = app;
    this.manifest = manifest || { id: "bangumi-manager", name: "Bangumi Manager", version: "1.1.2" };
  }

  async loadData() {
    if (this.app && typeof this.app._readPluginData === "function") {
      return await this.app._readPluginData(this.manifest?.id || "bangumi-manager");
    }
    return null;
  }

  async saveData(data) {
    if (this.app && typeof this.app._writePluginData === "function") {
      const saved = await this.app._writePluginData(this.manifest?.id || "bangumi-manager", data);
      if (
        saved &&
        typeof saved === "object" &&
        !Array.isArray(saved) &&
        data &&
        typeof data === "object" &&
        !Array.isArray(data) &&
        saved !== data
      ) {
        for (const key of Object.keys(data)) {
          if (!Object.prototype.hasOwnProperty.call(saved, key)) {
            delete data[key];
          }
        }
        Object.assign(data, saved);
      }
      return saved;
    }
  }

  addRibbonIcon(icon, title, callback) {
    const doc = typeof document !== "undefined" ? document : null;
    if (!doc) return { remove() {} };
    const stub = doc.createElement("div");
    stub.className = "side-dock-ribbon-action bm-standalone-ribbon-stub";
    stub.title = String(title || "");
    stub.setAttribute("aria-label", String(title || ""));
    if (typeof callback === "function") stub.addEventListener("click", callback);
    setIcon(stub, icon);
    return stub;
  }

  addCommand(cmd) {
    if (this.app && Array.isArray(this.app._commands) && cmd) {
      this.app._commands.push(cmd);
    }
    return cmd;
  }

  addSettingTab(tab) {
    if (this.app && Array.isArray(this.app._settingTabs) && tab) {
      this.app._settingTabs.push(tab);
    }
  }

  registerView(type, viewCreator) {
    if (this.app?.workspace && typeof this.app.workspace._registerView === "function") {
      this.app.workspace._registerView(type, viewCreator);
    }
  }

  registerMarkdownPostProcessor(processor) {
    if (this.app && Array.isArray(this.app._markdownPostProcessors)) {
      this.app._markdownPostProcessors.push(processor);
    }
    return processor;
  }

  registerMarkdownCodeBlockProcessor(lang, handler) {
    if (this.app && this.app._markdownCodeBlockProcessors instanceof Map) {
      this.app._markdownCodeBlockProcessors.set(lang, handler);
    }
  }
}

class PluginSettingTab {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
    const doc = typeof document !== "undefined" ? document : null;
    this.containerEl = doc ? doc.createElement("div") : null;
    if (this.containerEl) this.containerEl.className = "vertical-tab-content bm-setting-tab-root";
  }
  display() {}
  hide() {}
}

class ItemView extends Component {
  constructor(leaf) {
    super();
    this.leaf = leaf;
    this.app = leaf?.app || globalThis.__bmStandaloneApp || null;
    const doc = typeof document !== "undefined" ? document : null;
    this.containerEl = doc ? doc.createElement("div") : null;
    if (this.containerEl) {
      this.containerEl.className = "workspace-leaf-content";
      this.headerEl = doc.createElement("div");
      this.headerEl.className = "view-header";
      this.contentEl = doc.createElement("div");
      this.contentEl.className = "view-content";
      this.containerEl.appendChild(this.headerEl);
      this.containerEl.appendChild(this.contentEl);
    } else {
      this.headerEl = null;
      this.contentEl = null;
    }
  }
  getViewType() {
    return "";
  }
  getDisplayText() {
    return "";
  }
  getIcon() {
    return "file-text";
  }
  async onOpen() {}
  async onClose() {}
  onResize() {}
  getState() {
    return {};
  }
  async setState() {}
}

/* ============================== Notice ============================== */

function ensureNoticeContainer(doc) {
  let host = doc.body.querySelector(":scope > .notice-container");
  if (!host) {
    host = doc.createElement("div");
    host.className = "notice-container";
    doc.body.appendChild(host);
  }
  return host;
}

function syncOverlayThemeAttrs(el, doc) {
  if (!el || typeof el.setAttribute !== "function" || !doc || typeof doc.querySelector !== "function") return;
  if (el.classList && !el.classList.contains("bm7-root")) {
    el.classList.add("bm7-root");
  }
  const source = doc.querySelector(".curator-desk-root") || doc.querySelector("#bm-desktop-root");
  if (!source || typeof source.getAttribute !== "function") return;
  for (const attr of ["data-bm7-theme", "data-bm7-motion", "data-bm7-motion-tier", "data-bm8-cel-fx"]) {
    const val = source.getAttribute(attr);
    if (val) el.setAttribute(attr, val);
  }
}

class Notice {
  constructor(message, duration = 4000) {
    this.duration = duration;
    this._timer = null;
    const doc = typeof document !== "undefined" ? document : null;
    if (!doc || !doc.body) {
      this.noticeEl = { setText() {}, empty() {}, remove() {} };
      return;
    }
    const container = ensureNoticeContainer(doc);
    this.noticeEl = doc.createElement("div");
    this.noticeEl.className = "notice bm7-root";
    syncOverlayThemeAttrs(this.noticeEl, doc);
    this.setMessage(message);
    this.noticeEl.addEventListener("click", () => this.hide());
    container.appendChild(this.noticeEl);
    if (Number(duration) > 0) {
      this._timer = setTimeout(() => this.hide(), Number(duration));
    }
  }

  setMessage(message) {
    if (!this.noticeEl || !this.noticeEl.ownerDocument) return this;
    while (this.noticeEl.firstChild) this.noticeEl.removeChild(this.noticeEl.firstChild);
    if (message instanceof Node) {
      this.noticeEl.appendChild(message);
    } else {
      this.noticeEl.textContent = message == null ? "" : String(message);
    }
    return this;
  }

  hide() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    if (this.noticeEl && typeof this.noticeEl.remove === "function") {
      this.noticeEl.remove();
    }
  }
}

/* ============================== Modal ============================== */

const OPEN_MODAL_STACK = [];
let modalEscInstalled = false;

function handleGlobalModalKeyDown(ev) {
  if (ev.key !== "Escape" || OPEN_MODAL_STACK.length === 0) return;
  if (
    typeof document !== "undefined" &&
    document.querySelector(".bm7-pop:not(.is-leaving), .bm11-watch-drawer:not(.is-leaving)")
  ) {
    return;
  }
  const topModal = OPEN_MODAL_STACK[OPEN_MODAL_STACK.length - 1];
  if (topModal && topModal.shouldCloseOnEscape !== false) {
    ev.preventDefault();
    ev.stopPropagation();
    topModal.close();
  }
}

class Modal {
  constructor(app) {
    this.app = app || globalThis.__bmStandaloneApp || null;
    this._isOpen = false;
    this.shouldRestoreSelection = true;
    this.shouldCloseOnEscape = true;
    this.shouldCloseOnClickOutside = true;
    this.scope = { register() {} };

    const doc = typeof document !== "undefined" ? document : null;
    if (!doc) {
      this.containerEl = {};
      this.bgEl = {};
      this.modalEl = {};
      this.headerEl = {};
      this.titleEl = {};
      this.contentEl = {};
      return;
    }

    this.containerEl = doc.createElement("div");
    this.containerEl.className = "modal-container mod-dim";

    this.bgEl = doc.createElement("div");
    this.bgEl.className = "modal-bg";
    this.bgEl.addEventListener("click", (ev) => {
      if (ev.target === this.bgEl && this.shouldCloseOnClickOutside !== false) {
        this.close();
      }
    });

    this.modalEl = doc.createElement("div");
    this.modalEl.className = "modal bm7-root";
    this.modalEl.setAttribute("role", "dialog");
    this.modalEl.setAttribute("aria-modal", "true");

    this.closeButtonEl = doc.createElement("div");
    this.closeButtonEl.className = "modal-close-button";
    this.closeButtonEl.setAttribute("role", "button");
    this.closeButtonEl.setAttribute("tabindex", "0");
    this.closeButtonEl.setAttribute("aria-label", "关闭");
    this.closeButtonEl.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.close();
    });
    this.closeButtonEl.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        this.close();
      }
    });

    this.headerEl = doc.createElement("div");
    this.headerEl.className = "modal-header";
    this.titleEl = doc.createElement("div");
    this.titleEl.className = "modal-title";
    this.headerEl.appendChild(this.titleEl);

    this.contentEl = doc.createElement("div");
    this.contentEl.className = "modal-content";

    this.modalEl.appendChild(this.closeButtonEl);
    this.modalEl.appendChild(this.headerEl);
    this.modalEl.appendChild(this.contentEl);

    this.containerEl.appendChild(this.bgEl);
    this.containerEl.appendChild(this.modalEl);
  }

  setTitle(title) {
    if (this.titleEl) {
      this.titleEl.textContent = title == null ? "" : String(title);
    }
    return this;
  }

  open() {
    if (this._isOpen) return;
    this._isOpen = true;
    const doc = typeof document !== "undefined" ? document : null;
    if (doc && doc.body && this.containerEl instanceof Node) {
      installDomShims(doc.defaultView || globalThis);
      syncOverlayThemeAttrs(this.modalEl, doc);
      doc.body.appendChild(this.containerEl);
      OPEN_MODAL_STACK.push(this);
      if (!modalEscInstalled) {
        doc.addEventListener("keydown", handleGlobalModalKeyDown, true);
        modalEscInstalled = true;
      }
    }
    try {
      const ret = this.onOpen();
      if (ret && typeof ret.catch === "function") {
        ret.catch((err) => console.error("[StandaloneModal] onOpen error:", err));
      }
    } catch (err) {
      console.error("[StandaloneModal] onOpen error:", err);
    }
  }

  close() {
    if (!this._isOpen) return;
    this._isOpen = false;
    const idx = OPEN_MODAL_STACK.lastIndexOf(this);
    if (idx >= 0) OPEN_MODAL_STACK.splice(idx, 1);
    const doc = typeof document !== "undefined" ? document : null;
    if (OPEN_MODAL_STACK.length === 0 && modalEscInstalled && doc) {
      doc.removeEventListener("keydown", handleGlobalModalKeyDown, true);
      modalEscInstalled = false;
    }
    try {
      this.onClose();
    } catch (err) {
      console.error("[StandaloneModal] onClose error:", err);
    }
    if (this.containerEl && typeof this.containerEl.remove === "function") {
      this.containerEl.remove();
    }
  }

  onOpen() {}
  onClose() {}
}

/* ============================== Menu ============================== */

let activeMenuCleanup = null;

function closeActiveMenu() {
  if (typeof activeMenuCleanup === "function") {
    const fn = activeMenuCleanup;
    activeMenuCleanup = null;
    fn();
  }
}

class MenuItem {
  constructor() {
    this._title = "";
    this._icon = "";
    this._checked = null;
    this._disabled = false;
    this._isLabel = false;
    this._section = "";
    this._onClick = null;
  }
  setTitle(title) {
    this._title = title == null ? "" : String(title);
    return this;
  }
  setIcon(iconId) {
    this._icon = iconId ? String(iconId) : "";
    return this;
  }
  setChecked(checked) {
    this._checked = checked;
    return this;
  }
  setDisabled(disabled) {
    this._disabled = Boolean(disabled);
    return this;
  }
  setIsLabel(isLabel) {
    this._isLabel = Boolean(isLabel);
    return this;
  }
  setSection(sec) {
    this._section = String(sec || "");
    return this;
  }
  onClick(cb) {
    this._onClick = cb;
    return this;
  }
}

class Menu {
  constructor() {
    this._entries = [];
  }

  addItem(cb) {
    const item = new MenuItem();
    if (typeof cb === "function") cb(item);
    this._entries.push({ kind: "item", item });
    return this;
  }

  addSeparator() {
    this._entries.push({ kind: "separator" });
    return this;
  }

  hide() {
    closeActiveMenu();
    return this;
  }

  close() {
    return this.hide();
  }

  showAtMouseEvent(ev) {
    const x = ev && typeof ev.clientX === "number" ? ev.clientX : 24;
    const y = ev && typeof ev.clientY === "number" ? ev.clientY : 24;
    return this.showAtPosition({ x, y });
  }

  showAtPosition(pos) {
    closeActiveMenu();
    const doc = typeof document !== "undefined" ? document : null;
    if (!doc || !doc.body) return this;

    const menuEl = doc.createElement("div");
    menuEl.className = "menu bm-standalone-menu bm7-root";
    menuEl.setAttribute("role", "menu");
    syncOverlayThemeAttrs(menuEl, doc);

    for (const entry of this._entries) {
      if (entry.kind === "separator") {
        const sep = doc.createElement("div");
        sep.className = "menu-separator";
        menuEl.appendChild(sep);
        continue;
      }
      const it = entry.item;
      const row = doc.createElement("div");
      row.className = "menu-item";
      if (it._disabled) row.classList.add("is-disabled");
      if (it._isLabel) row.classList.add("is-label");
      if (it._checked === true) row.classList.add("is-checked");

      const iconEl = doc.createElement("div");
      iconEl.className = "menu-item-icon";
      if (it._icon) setIcon(iconEl, it._icon);
      else if (it._checked === true) setIcon(iconEl, "check");
      row.appendChild(iconEl);

      const titleEl = doc.createElement("div");
      titleEl.className = "menu-item-title";
      titleEl.textContent = it._title;
      row.appendChild(titleEl);

      if (!it._disabled && !it._isLabel) {
        row.addEventListener("click", (ev) => {
          ev.stopPropagation();
          closeActiveMenu();
          if (typeof it._onClick === "function") {
            try {
              it._onClick(ev);
            } catch (err) {
              console.error("[StandaloneMenu] onClick error:", err);
            }
          }
        });
      }
      menuEl.appendChild(row);
    }

    menuEl.style.position = "fixed";
    menuEl.style.left = "0px";
    menuEl.style.top = "0px";
    menuEl.style.visibility = "hidden";
    doc.body.appendChild(menuEl);

    const vw = (typeof window !== "undefined" ? window.innerWidth : 1280) || 1280;
    const vh = (typeof window !== "undefined" ? window.innerHeight : 800) || 800;
    const rect = menuEl.getBoundingClientRect();
    const rawX = Number(pos?.x) || 0;
    const rawY = Number(pos?.y) || 0;
    const left = Math.max(8, Math.min(rawX, vw - (rect.width || 200) - 8));
    const top = Math.max(8, Math.min(rawY, vh - (rect.height || 160) - 8));
    menuEl.style.left = `${Math.round(left)}px`;
    menuEl.style.top = `${Math.round(top)}px`;
    menuEl.style.visibility = "visible";

    const onOutside = (ev) => {
      if (!menuEl.contains(ev.target)) {
        closeActiveMenu();
      }
    };
    const onEsc = (ev) => {
      if (ev.key === "Escape") closeActiveMenu();
    };
    setTimeout(() => {
      doc.addEventListener("pointerdown", onOutside, true);
      doc.addEventListener("keydown", onEsc, true);
    }, 0);

    activeMenuCleanup = () => {
      doc.removeEventListener("pointerdown", onOutside, true);
      doc.removeEventListener("keydown", onEsc, true);
      menuEl.remove();
    };
    return this;
  }
}

/* ============================== Setting & Components ============================== */

class BaseComponent {
  constructor() {
    this.disabled = false;
  }
  setDisabled(disabled) {
    this.disabled = Boolean(disabled);
    return this;
  }
  then(cb) {
    if (typeof cb === "function") cb(this);
    return this;
  }
}

class TextComponent extends BaseComponent {
  constructor(containerEl) {
    super();
    const doc = containerEl.ownerDocument || document;
    this.inputEl = doc.createElement("input");
    this.inputEl.type = "text";
    this._onChangeCb = null;
    this.inputEl.addEventListener("input", () => {
      if (typeof this._onChangeCb === "function") this._onChangeCb(this.inputEl.value);
    });
    containerEl.appendChild(this.inputEl);
  }
  getValue() {
    return this.inputEl.value;
  }
  setValue(val) {
    this.inputEl.value = val == null ? "" : String(val);
    return this;
  }
  setPlaceholder(ph) {
    this.inputEl.placeholder = ph == null ? "" : String(ph);
    return this;
  }
  setDisabled(disabled) {
    super.setDisabled(disabled);
    this.inputEl.disabled = this.disabled;
    return this;
  }
  onChange(cb) {
    this._onChangeCb = cb;
    return this;
  }
}

class TextAreaComponent extends BaseComponent {
  constructor(containerEl) {
    super();
    const doc = containerEl.ownerDocument || document;
    this.inputEl = doc.createElement("textarea");
    this._onChangeCb = null;
    this.inputEl.addEventListener("input", () => {
      if (typeof this._onChangeCb === "function") this._onChangeCb(this.inputEl.value);
    });
    containerEl.appendChild(this.inputEl);
  }
  getValue() {
    return this.inputEl.value;
  }
  setValue(val) {
    this.inputEl.value = val == null ? "" : String(val);
    return this;
  }
  setPlaceholder(ph) {
    this.inputEl.placeholder = ph == null ? "" : String(ph);
    return this;
  }
  setDisabled(disabled) {
    super.setDisabled(disabled);
    this.inputEl.disabled = this.disabled;
    return this;
  }
  onChange(cb) {
    this._onChangeCb = cb;
    return this;
  }
}

class ToggleComponent extends BaseComponent {
  constructor(containerEl) {
    super();
    const doc = containerEl.ownerDocument || document;
    this.toggleEl = doc.createElement("div");
    this.toggleEl.className = "checkbox-container";
    this.toggleEl.tabIndex = 0;
    this.toggleEl.setAttribute("role", "switch");
    this.toggleEl.setAttribute("aria-checked", "false");

    this.inputEl = doc.createElement("input");
    this.inputEl.type = "checkbox";
    this.inputEl.tabIndex = -1;
    this.toggleEl.appendChild(this.inputEl);

    this._onChangeCb = null;
    const toggleAction = (ev) => {
      if (ev) ev.preventDefault();
      if (this.disabled || this.inputEl.disabled) return;
      const next = !this.inputEl.checked;
      this.setValue(next);
      if (typeof this._onChangeCb === "function") this._onChangeCb(next);
    };
    this.toggleEl.addEventListener("click", toggleAction);
    this.toggleEl.addEventListener("keydown", (ev) => {
      if (ev.key === " " || ev.key === "Enter") toggleAction(ev);
    });
    containerEl.appendChild(this.toggleEl);
  }
  getValue() {
    return Boolean(this.inputEl.checked);
  }
  setValue(val) {
    const on = Boolean(val);
    this.inputEl.checked = on;
    this.toggleEl.classList.toggle("is-enabled", on);
    this.toggleEl.setAttribute("aria-checked", on ? "true" : "false");
    return this;
  }
  setDisabled(disabled) {
    super.setDisabled(disabled);
    this.inputEl.disabled = this.disabled;
    this.toggleEl.classList.toggle("is-disabled", this.disabled);
    return this;
  }
  setTooltip(tip) {
    this.toggleEl.title = tip == null ? "" : String(tip);
    return this;
  }
  onChange(cb) {
    this._onChangeCb = cb;
    return this;
  }
}

class DropdownComponent extends BaseComponent {
  constructor(containerEl) {
    super();
    const doc = containerEl.ownerDocument || document;
    this.selectEl = doc.createElement("select");
    this.selectEl.className = "dropdown";
    this._onChangeCb = null;
    this.selectEl.addEventListener("change", () => {
      if (typeof this._onChangeCb === "function") this._onChangeCb(this.selectEl.value);
    });
    containerEl.appendChild(this.selectEl);
  }
  addOption(value, display) {
    const doc = this.selectEl.ownerDocument || document;
    const opt = doc.createElement("option");
    opt.value = String(value);
    opt.textContent = display == null ? String(value) : String(display);
    this.selectEl.appendChild(opt);
    return this;
  }
  addOptions(options) {
    if (options && typeof options === "object") {
      for (const [k, v] of Object.entries(options)) {
        this.addOption(k, v);
      }
    }
    return this;
  }
  getValue() {
    return this.selectEl.value;
  }
  setValue(val) {
    this.selectEl.value = val == null ? "" : String(val);
    return this;
  }
  setDisabled(disabled) {
    super.setDisabled(disabled);
    this.selectEl.disabled = this.disabled;
    return this;
  }
  onChange(cb) {
    this._onChangeCb = cb;
    return this;
  }
}

class ButtonComponent extends BaseComponent {
  constructor(containerEl) {
    super();
    const doc = containerEl.ownerDocument || document;
    this.buttonEl = doc.createElement("button");
    this.buttonEl.type = "button";
    this._onClickCb = null;
    this.buttonEl.addEventListener("click", (ev) => {
      if (this.disabled || this.buttonEl.disabled) return;
      if (typeof this._onClickCb === "function") this._onClickCb(ev);
    });
    containerEl.appendChild(this.buttonEl);
  }
  setButtonText(text) {
    this.buttonEl.textContent = text == null ? "" : String(text);
    return this;
  }
  setIcon(iconId) {
    setIcon(this.buttonEl, iconId);
    return this;
  }
  setCta() {
    this.buttonEl.classList.add("mod-cta");
    return this;
  }
  removeCta() {
    this.buttonEl.classList.remove("mod-cta");
    return this;
  }
  setWarning() {
    this.buttonEl.classList.add("mod-warning");
    return this;
  }
  setTooltip(tip) {
    this.buttonEl.title = tip == null ? "" : String(tip);
    return this;
  }
  setDisabled(disabled) {
    super.setDisabled(disabled);
    this.buttonEl.disabled = this.disabled;
    return this;
  }
  onClick(cb) {
    this._onClickCb = cb;
    return this;
  }
}

class SliderComponent extends BaseComponent {
  constructor(containerEl) {
    super();
    const doc = containerEl.ownerDocument || document;
    this._wrapEl = doc.createElement("div");
    this._wrapEl.className = "bm-slider-wrap";

    this.sliderEl = doc.createElement("input");
    this.sliderEl.type = "range";
    this.sliderEl.className = "slider";
    this._valueBadge = null;
    this._onChangeCb = null;

    const syncTooltip = () => {
      if (this._valueBadge) {
        this._valueBadge.textContent = String(this.sliderEl.value);
      }
      this.sliderEl.title = String(this.sliderEl.value);
    };

    this.sliderEl.addEventListener("input", () => {
      syncTooltip();
      if (typeof this._onChangeCb === "function") {
        this._onChangeCb(Number(this.sliderEl.value));
      }
    });
    this._wrapEl.appendChild(this.sliderEl);
    containerEl.appendChild(this._wrapEl);
    this._syncTooltip = syncTooltip;
  }
  setLimits(min, max, step) {
    this.sliderEl.min = String(min);
    this.sliderEl.max = String(max);
    this.sliderEl.step = step === "any" ? "any" : String(step ?? 1);
    return this;
  }
  getValue() {
    return Number(this.sliderEl.value);
  }
  setValue(val) {
    this.sliderEl.value = String(val);
    this._syncTooltip();
    return this;
  }
  setDynamicTooltip() {
    if (!this._valueBadge) {
      const doc = this.sliderEl.ownerDocument || document;
      this._valueBadge = doc.createElement("span");
      this._valueBadge.className = "bm-slider-value";
      this._wrapEl.appendChild(this._valueBadge);
      this._syncTooltip();
    }
    return this;
  }
  setDisabled(disabled) {
    super.setDisabled(disabled);
    this.sliderEl.disabled = this.disabled;
    return this;
  }
  onChange(cb) {
    this._onChangeCb = cb;
    return this;
  }
}

class Setting {
  constructor(containerEl) {
    const doc = containerEl?.ownerDocument || (typeof document !== "undefined" ? document : null);
    if (!doc) {
      throw new Error("Setting requires a DOM document");
    }
    this.components = [];
    this.settingEl = doc.createElement("div");
    this.settingEl.className = "setting-item";

    this.infoEl = doc.createElement("div");
    this.infoEl.className = "setting-item-info";

    this.nameEl = doc.createElement("div");
    this.nameEl.className = "setting-item-name";

    this.descEl = doc.createElement("div");
    this.descEl.className = "setting-item-description";

    this.controlEl = doc.createElement("div");
    this.controlEl.className = "setting-item-control";

    this.infoEl.appendChild(this.nameEl);
    this.infoEl.appendChild(this.descEl);
    this.settingEl.appendChild(this.infoEl);
    this.settingEl.appendChild(this.controlEl);

    if (containerEl && typeof containerEl.appendChild === "function") {
      containerEl.appendChild(this.settingEl);
    }
  }

  setName(name) {
    while (this.nameEl.firstChild) this.nameEl.removeChild(this.nameEl.firstChild);
    if (name instanceof Node) this.nameEl.appendChild(name);
    else this.nameEl.textContent = name == null ? "" : String(name);
    return this;
  }

  setDesc(desc) {
    while (this.descEl.firstChild) this.descEl.removeChild(this.descEl.firstChild);
    if (desc instanceof Node) this.descEl.appendChild(desc);
    else this.descEl.textContent = desc == null ? "" : String(desc);
    return this;
  }

  setClass(cls) {
    const list = splitClassList(cls);
    if (list.length) this.settingEl.classList.add(...list);
    return this;
  }

  setHeading() {
    this.settingEl.classList.add("setting-item-heading");
    return this;
  }

  setTooltip(tip) {
    this.settingEl.title = tip == null ? "" : String(tip);
    return this;
  }

  setDisabled(disabled) {
    const dis = Boolean(disabled);
    this.settingEl.classList.toggle("is-disabled", dis);
    for (const comp of this.components) {
      if (comp && typeof comp.setDisabled === "function") comp.setDisabled(dis);
    }
    return this;
  }

  addText(cb) {
    const comp = new TextComponent(this.controlEl);
    this.components.push(comp);
    if (typeof cb === "function") cb(comp);
    return this;
  }

  addTextArea(cb) {
    const comp = new TextAreaComponent(this.controlEl);
    this.components.push(comp);
    if (typeof cb === "function") cb(comp);
    return this;
  }

  addToggle(cb) {
    this.settingEl.classList.add("mod-toggle");
    const comp = new ToggleComponent(this.controlEl);
    this.components.push(comp);
    if (typeof cb === "function") cb(comp);
    return this;
  }

  addDropdown(cb) {
    const comp = new DropdownComponent(this.controlEl);
    this.components.push(comp);
    if (typeof cb === "function") cb(comp);
    return this;
  }

  addButton(cb) {
    const comp = new ButtonComponent(this.controlEl);
    this.components.push(comp);
    if (typeof cb === "function") cb(comp);
    return this;
  }

  addSlider(cb) {
    const comp = new SliderComponent(this.controlEl);
    this.components.push(comp);
    if (typeof cb === "function") cb(comp);
    return this;
  }

  then(cb) {
    if (typeof cb === "function") cb(this);
    return this;
  }
}

/* ============================== requestUrl (Zero-CORS IPC / Node Fallback) ============================== */

function rawBytesToArrayBuffer(raw) {
  if (!raw) return new ArrayBuffer(0);
  if (raw instanceof ArrayBuffer) return raw;
  if (ArrayBuffer.isView(raw)) {
    return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  }
  return new Uint8Array(raw).buffer;
}

function buildRequestUrlResponse(status, headers, arrayBuffer) {
  const ab = rawBytesToArrayBuffer(arrayBuffer);
  let decodedText = null;
  const getText = () => {
    if (decodedText !== null) return decodedText;
    try {
      decodedText = new TextDecoder("utf-8").decode(new Uint8Array(ab));
    } catch (_) {
      decodedText = "";
    }
    return decodedText;
  };
  let parsedJson;
  let jsonParsed = false;
  const getJson = () => {
    if (jsonParsed) return parsedJson;
    jsonParsed = true;
    try {
      const t = getText();
      parsedJson = t ? JSON.parse(t) : null;
    } catch (_) {
      parsedJson = null;
    }
    return parsedJson;
  };

  return {
    status: Number(status) || 0,
    headers: headers || {},
    arrayBuffer: ab,
    get text() {
      return getText();
    },
    get json() {
      return getJson();
    }
  };
}

async function nodeHttpRequestFallback(req) {
  const targetUrl = new URL(req.url);
  const lib = targetUrl.protocol === "https:" ? require("https") : require("http");
  return await new Promise((resolve, reject) => {
    const headers = Object.assign({}, req.headers || {});
    if (req.contentType && !headers["Content-Type"] && !headers["content-type"]) {
      headers["Content-Type"] = req.contentType;
    }
    const r = lib.request(
      targetUrl,
      {
        method: req.method || "GET",
        headers
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const buf = Buffer.concat(chunks);
          const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
          resolve(buildRequestUrlResponse(res.statusCode || 0, res.headers || {}, ab));
        });
      }
    );
    r.on("error", reject);
    r.setTimeout(25000, () => {
      r.destroy(new Error("Request timeout"));
    });
    if (req.body !== undefined && req.body !== null) {
      if (typeof req.body === "string") r.write(req.body);
      else if (req.body instanceof ArrayBuffer) r.write(Buffer.from(req.body));
      else if (ArrayBuffer.isView(req.body)) r.write(Buffer.from(req.body.buffer, req.body.byteOffset, req.body.byteLength));
      else r.write(String(req.body));
    }
    r.end();
  });
}

async function requestUrl(request) {
  const opts = typeof request === "string" ? { url: request } : Object.assign({}, request || {});
  const url = String(opts.url || "").trim();
  if (!url) throw new Error("requestUrl: missing url");

  const bridge = getBridge();
  let resp;
  if (bridge && typeof bridge.requestUrl === "function") {
    const raw = await bridge.requestUrl({
      url,
      method: opts.method || "GET",
      headers: opts.headers || {},
      body: opts.body,
      contentType: opts.contentType || ""
    });
    resp = buildRequestUrlResponse(raw?.status, raw?.headers, raw?.buffer);
  } else {
    resp = await nodeHttpRequestFallback({
      url,
      method: opts.method || "GET",
      headers: opts.headers || {},
      body: opts.body,
      contentType: opts.contentType || ""
    });
  }

  if (opts.throw !== false && resp.status >= 400) {
    const err = new Error(`Request failed, status ${resp.status}`);
    err.status = resp.status;
    err.response = resp;
    throw err;
  }
  return resp;
}

module.exports = {
  Plugin,
  PluginSettingTab,
  ItemView,
  Modal,
  Notice,
  Menu,
  MenuItem,
  Setting,
  TextComponent,
  TextAreaComponent,
  ToggleComponent,
  DropdownComponent,
  ButtonComponent,
  SliderComponent,
  Component,
  Events,
  Platform,
  normalizePath,
  addIcon,
  setIcon,
  getIconIds,
  requestUrl,
  installDomShims,
  syncOverlayThemeAttrs
};
