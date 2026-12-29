"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const os = require("os");
const http = require("http");
const Module = require("module");

/* ==================== Lightweight DOM Harness for Node Tests ==================== */

function createMockDomEnv() {
  class MockClassList {
    constructor(el) {
      this._el = el;
      this._set = new Set();
    }
    _syncFromAttr(val) {
      this._set = new Set(String(val || "").split(/\s+/).filter(Boolean));
    }
    _syncToAttr() {
      const s = Array.from(this._set).join(" ");
      if (s) this._el._attrs.set("class", s);
      else this._el._attrs.delete("class");
    }
    add(...tokens) {
      tokens.forEach((t) => String(t || "").split(/\s+/).filter(Boolean).forEach((x) => this._set.add(x)));
      this._syncToAttr();
    }
    remove(...tokens) {
      tokens.forEach((t) => String(t || "").split(/\s+/).filter(Boolean).forEach((x) => this._set.delete(x)));
      this._syncToAttr();
    }
    toggle(tok, force) {
      const has = this._set.has(tok);
      const next = force === undefined ? !has : Boolean(force);
      if (next) this._set.add(tok);
      else this._set.delete(tok);
      this._syncToAttr();
      return next;
    }
    contains(tok) {
      return this._set.has(tok);
    }
  }

  class MockNode {
    constructor(nodeType, ownerDocument) {
      this.nodeType = nodeType;
      this.ownerDocument = ownerDocument;
      this.parentNode = null;
      this.childNodes = [];
    }
    get firstChild() {
      return this.childNodes[0] || null;
    }
    get childElementCount() {
      return this.childNodes.filter((c) => c.nodeType === 1).length;
    }
    get children() {
      return this.childNodes.filter((c) => c.nodeType === 1);
    }
    appendChild(child) {
      if (!child) return child;
      if (child.nodeType === 11) {
        for (const sub of Array.from(child.childNodes)) {
          this.appendChild(sub);
        }
        return child;
      }
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    append(...nodes) {
      for (const n of nodes) {
        if (typeof n === "string") this.appendChild(this.ownerDocument.createTextNode(n));
        else if (n) this.appendChild(n);
      }
    }
    prepend(child) {
      if (!child) return child;
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.unshift(child);
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === this.ownerDocument.body || cur === this.ownerDocument.documentElement) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    get textContent() {
      if (this.nodeType === 3) return this.data;
      return this.childNodes.map((c) => c.textContent).join("");
    }
    set textContent(val) {
      while (this.firstChild) this.removeChild(this.firstChild);
      if (val !== "" && val !== null && val !== undefined) {
        this.appendChild(this.ownerDocument.createTextNode(String(val)));
      }
    }
  }

  class MockText extends MockNode {
    constructor(data, ownerDocument) {
      super(3, ownerDocument);
      this.data = String(data ?? "");
    }
  }

  class MockFragment extends MockNode {
    constructor(ownerDocument) {
      super(11, ownerDocument);
    }
  }

  class MockElement extends MockNode {
    constructor(tagName, ownerDocument, ns = "") {
      super(1, ownerDocument);
      this.tagName = String(tagName || "div").toUpperCase();
      this.namespaceURI = ns || "http://www.w3.org/1999/xhtml";
      this._attrs = new Map();
      this.classList = new MockClassList(this);
      this.style = {};
      this.dataset = {};
      this._listeners = new Map();
      this.value = "";
      this.checked = false;
      this.disabled = false;
      this.title = "";
      this.type = "";
      this.placeholder = "";
      this.min = "";
      this.max = "";
      this.step = "";
      this._innerHTML = "";
    }
    get className() {
      return this._attrs.get("class") || "";
    }
    set className(v) {
      this.classList._syncFromAttr(v);
      this.classList._syncToAttr();
    }
    get innerHTML() {
      return this._innerHTML;
    }
    set innerHTML(html) {
      this._innerHTML = String(html || "");
      while (this.firstChild) this.removeChild(this.firstChild);
      const trimmed = this._innerHTML.trim();
      const tagM = trimmed.match(/^<([a-zA-Z0-9_-]+)\b([^>]*)>([\s\S]*)<\/\1>$/);
      if (tagM) {
        const el = this.ownerDocument.createElement(tagM[1]);
        const attrStr = tagM[2] || "";
        for (const am of attrStr.matchAll(/([a-zA-Z0-9_:-]+)="([^"]*)"/g)) {
          el.setAttribute(am[1], am[2]);
        }
        el._innerHTML = tagM[3];
        this.appendChild(el);
      }
    }
    get content() {
      const frag = new MockFragment(this.ownerDocument);
      for (const c of this.childNodes) frag.childNodes.push(c);
      frag.firstElementChild = frag.childNodes.find((c) => c.nodeType === 1) || null;
      return frag;
    }
    setAttribute(k, v) {
      const key = String(k);
      const val = String(v);
      this._attrs.set(key, val);
      if (key === "class") this.classList._syncFromAttr(val);
    }
    getAttribute(k) {
      return this._attrs.has(k) ? this._attrs.get(k) : null;
    }
    hasAttribute(k) {
      return this._attrs.has(k);
    }
    removeAttribute(k) {
      this._attrs.delete(k);
      if (k === "class") this.classList._syncFromAttr("");
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(fn);
    }
    removeEventListener(type, fn) {
      const arr = this._listeners.get(type);
      if (!arr) return;
      this._listeners.set(type, arr.filter((x) => x !== fn));
    }
    dispatchEvent(ev) {
      if (!ev.target) ev.target = this;
      const arr = this._listeners.get(ev.type) || [];
      for (const fn of Array.from(arr)) fn.call(this, ev);
      return true;
    }
    click() {
      this.dispatchEvent({ type: "click", target: this, preventDefault() {}, stopPropagation() {} });
    }
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 180, height: 120, right: 180, bottom: 120 };
    }
    contains(node) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    closest(selector) {
      const cls = selector.replace(/^\./, "");
      let cur = this;
      while (cur && cur.nodeType === 1) {
        if (cur.classList.contains(cls)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children || []) {
          if (matchesSimpleSelector(c, sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) {
      const clean = sel.replace(/^:scope\s*>\s*/, "");
      if (sel.startsWith(":scope >")) {
        return (this.children || []).find((c) => matchesSimpleSelector(c, clean)) || null;
      }
      return this.querySelectorAll(clean)[0] || null;
    }
  }

  function matchesSimpleSelector(el, sel) {
    if (!el || el.nodeType !== 1) return false;
    const s = String(sel || "").trim();
    if (s.startsWith(".")) return el.classList.contains(s.slice(1));
    return el.tagName.toLowerCase() === s.toLowerCase();
  }

  class MockDocument extends MockNode {
    constructor() {
      super(9, null);
      this.ownerDocument = this;
      this._listeners = new Map();
      this.documentElement = new MockElement("html", this);
      this.head = new MockElement("head", this);
      this.body = new MockElement("body", this);
      this.documentElement.appendChild(this.head);
      this.documentElement.appendChild(this.body);
      this.defaultView = null;
    }
    createElement(tag) {
      return new MockElement(tag, this);
    }
    createElementNS(ns, tag) {
      return new MockElement(tag, this, ns);
    }
    createTextNode(text) {
      return new MockText(text, this);
    }
    createDocumentFragment() {
      return new MockFragment(this);
    }
    querySelector(sel) {
      return this.documentElement.querySelector(sel);
    }
    querySelectorAll(sel) {
      return this.documentElement.querySelectorAll(sel);
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(fn);
    }
    removeEventListener(type, fn) {
      const arr = this._listeners.get(type);
      if (!arr) return;
      this._listeners.set(type, arr.filter((x) => x !== fn));
    }
    dispatchEvent(ev) {
      const arr = this._listeners.get(ev.type) || [];
      for (const fn of Array.from(arr)) fn.call(this, ev);
    }
  }

  const doc = new MockDocument();
  const win = { document: doc, innerWidth: 1440, innerHeight: 940 };
  doc.defaultView = win;

  return {
    window: win,
    document: doc,
    Element: MockElement,
    Node: MockNode,
    DocumentFragment: MockFragment
  };
}

/* ==================== Load Host Modules & Shim ==================== */

const obsidianShim = require("../src/host/obsidian-shim.js");

const origLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === "obsidian") return obsidianShim;
  return origLoad.call(this, request, parent, isMain);
};
const fsVault = require("../src/host/fs-vault.js");
const platformEnv = require("../src/platform-env.js");
const noteUtils = require("../src/note-utils.js");
const noteViewer = require("../src/host/note-viewer-drawer.js");

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`[PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`[FAIL] ${name}`);
    console.error(err && err.stack ? err.stack : String(err));
  }
}

async function main() {
  /* ---- 1. obsidian-shim DOM / Modal / Setting / Notice / Menu / Icons / Platform ---- */
  await runTest("obsidian-shim installs DOM helpers and Modal builds full hierarchy with Esc/bg close", () => {
    const dom = createMockDomEnv();
    const prev = {
      window: global.window,
      document: global.document,
      Element: global.Element,
      Node: global.Node,
      DocumentFragment: global.DocumentFragment
    };
    Object.assign(global, dom);
    obsidianShim.installDomShims(dom);

    try {
      const host = dom.document.body.createDiv({ cls: "alpha beta", text: "hi" });
      assert.strictEqual(host.classList.contains("alpha"), true);
      assert.strictEqual(host.classList.contains("beta"), true);
      assert.strictEqual(host.textContent, "hi");

      const child = host.createSpan({ cls: "badge", attr: { "data-k": "1" } });
      child.addClass("x y").removeClass("x").toggleClass("z", true).setText("ok");
      assert.strictEqual(child.hasClass("y"), true);
      assert.strictEqual(child.hasClass("x"), false);
      assert.strictEqual(child.hasClass("z"), true);
      assert.strictEqual(child.getAttribute("data-k"), "1");
      assert.strictEqual(child.textContent, "ok");

      host.empty();
      assert.strictEqual(host.childNodes.length, 0);

      let closedCount = 0;
      const modal = new obsidianShim.Modal({});
      modal.onOpen = () => {
        modal.setTitle("测试标题");
        modal.contentEl.createDiv({ cls: "inner-box", text: "正文" });
      };
      modal.onClose = () => {
        closedCount += 1;
      };
      modal.open();
      assert.ok(modal.containerEl.isConnected);
      assert.ok(modal.modalEl.hasClass("bm7-root"));
      assert.ok(modal.containerEl.querySelector(".modal-bg"));
      assert.ok(modal.containerEl.querySelector(".modal-close-button"));
      assert.strictEqual(modal.titleEl.textContent, "测试标题");

      // Esc closes topmost modal
      dom.document.dispatchEvent({ type: "keydown", key: "Escape", preventDefault() {}, stopPropagation() {} });
      assert.strictEqual(closedCount, 1);
      assert.strictEqual(modal.containerEl.isConnected, false);

      // Re-open & bg click closes
      modal.open();
      assert.strictEqual(modal.containerEl.isConnected, true);
      modal.bgEl.dispatchEvent({ type: "click", target: modal.bgEl });
      assert.strictEqual(closedCount, 2);
      assert.strictEqual(modal.containerEl.isConnected, false);
    } finally {
      Object.assign(global, prev);
    }
  });

  await runTest("obsidian-shim Setting supports Text/TextArea/Toggle/Dropdown/Button/Slider/setDisabled, plus Notice/Menu/Icons", () => {
    const dom = createMockDomEnv();
    const prev = {
      window: global.window,
      document: global.document,
      Element: global.Element,
      Node: global.Node,
      DocumentFragment: global.DocumentFragment
    };
    Object.assign(global, dom);
    obsidianShim.installDomShims(dom);

    try {
      const root = dom.document.body.createDiv("settings-box");
      let textVal = "";
      let areaVal = "";
      let toggleVal = false;
      let dropVal = "";
      let sliderVal = 0;
      let btnClicked = 0;

      const s1 = new obsidianShim.Setting(root)
        .setName("名称")
        .setDesc("说明")
        .addText((t) => t.setPlaceholder("ph").setValue("init").onChange((v) => { textVal = v; }))
        .addTextArea((ta) => ta.setValue("a0").onChange((v) => { areaVal = v; }))
        .addToggle((tg) => {
          tg.setValue(true).onChange((v) => { toggleVal = v; });
          assert.ok(tg.toggleEl.querySelector("input"), "ToggleComponent must contain inner <input>");
          assert.strictEqual(tg.toggleEl.hasClass("is-enabled"), true);
          tg.toggleEl.click();
          assert.strictEqual(tg.toggleEl.hasClass("is-enabled"), false);
        })
        .addDropdown((dd) => dd.addOptions({ a: "甲", b: "乙" }).setValue("b").onChange((v) => { dropVal = v; }))
        .addSlider((sl) => sl.setLimits(0, 100, 5).setValue(40).setDynamicTooltip().onChange((v) => { sliderVal = v; }))
        .addButton((bt) => bt.setButtonText("确定").setCta().onClick(() => { btnClicked += 1; }));

      const inp = s1.controlEl.querySelector("input");
      inp.value = "hello";
      inp.dispatchEvent({ type: "input" });
      assert.strictEqual(textVal, "hello");

      const area = s1.controlEl.querySelector("textarea");
      area.value = "multi";
      area.dispatchEvent({ type: "input" });
      assert.strictEqual(areaVal, "multi");

      assert.strictEqual(toggleVal, false);
      const sel = s1.controlEl.querySelector("select");
      sel.value = "a";
      sel.dispatchEvent({ type: "change" });
      assert.strictEqual(dropVal, "a");

      const rng = s1.controlEl.querySelectorAll("input")[2];
      rng.value = "75";
      rng.dispatchEvent({ type: "input" });
      assert.strictEqual(sliderVal, 75);

      const btn = s1.controlEl.querySelector("button");
      btn.click();
      assert.strictEqual(btnClicked, 1);

      s1.setDisabled(true);
      assert.strictEqual(btn.disabled, true);
      btn.click();
      assert.strictEqual(btnClicked, 1, "disabled button must ignore click");

      // Notice
      const notice = new obsidianShim.Notice("保存成功", 0);
      assert.strictEqual(notice.noticeEl.textContent, "保存成功");
      notice.setMessage("已更新");
      assert.strictEqual(notice.noticeEl.textContent, "已更新");
      notice.hide();
      assert.strictEqual(notice.noticeEl.isConnected, false);

      // Menu
      let menuHit = "";
      const menu = new obsidianShim.Menu();
      menu.addItem((mi) => mi.setTitle("打开笔记").setIcon("file-text").onClick(() => { menuHit = "note"; }));
      menu.addSeparator();
      menu.addItem((mi) => mi.setTitle("禁用项").setDisabled(true).onClick(() => { menuHit = "bad"; }));
      menu.showAtPosition({ x: 50, y: 60 });
      const items = dom.document.body.querySelectorAll(".menu-item");
      assert.strictEqual(items.length, 2);
      items[1].click();
      assert.strictEqual(menuHit, "", "disabled menu item must not fire");
      items[0].click();
      assert.strictEqual(menuHit, "note");

      // Icons
      obsidianShim.addIcon("bm-test-custom", '<circle cx="50" cy="50" r="30"/>');
      assert.ok(obsidianShim.getIconIds().includes("bm-test-custom"));
      assert.ok(obsidianShim.getIconIds().includes("sparkles"));
      const iconHost = dom.document.body.createDiv();
      obsidianShim.setIcon(iconHost, "bm-test-custom");
      assert.strictEqual(iconHost.childElementCount, 1);

      assert.strictEqual(obsidianShim.normalizePath("动画笔记\\2024//番剧.md/"), "动画笔记/2024/番剧.md");
      assert.strictEqual(obsidianShim.Platform.isDesktop, true);
      assert.strictEqual(obsidianShim.Platform.isMobile, false);
    } finally {
      Object.assign(global, prev);
    }
  });

  await runTest("obsidian-shim requestUrl performs real local HTTP GET with headers & throw option", async () => {
    const server = http.createServer((req, res) => {
      if (req.url === "/ok") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ua: req.headers["user-agent"] || "", ok: true }));
      } else {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("missing");
      }
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const port = server.address().port;

    try {
      const okRes = await obsidianShim.requestUrl({
        url: `http://127.0.0.1:${port}/ok`,
        headers: { "User-Agent": "BangumiShimTest/1.0" }
      });
      assert.strictEqual(okRes.status, 200);
      assert.strictEqual(okRes.json.ok, true);
      assert.strictEqual(okRes.json.ua, "BangumiShimTest/1.0");

      const noThrow = await obsidianShim.requestUrl({ url: `http://127.0.0.1:${port}/missing`, throw: false });
      assert.strictEqual(noThrow.status, 404);
      assert.strictEqual(noThrow.text, "missing");

      let threw = false;
      try {
        await obsidianShim.requestUrl({ url: `http://127.0.0.1:${port}/missing` });
      } catch (e) {
        threw = e.status === 404;
      }
      assert.strictEqual(threw, true);
    } finally {
      server.close();
    }
  });

  /* ---- 2. fs-vault scanning, metadataCache, wikilinks, resource URLs, trash & fs.watch ---- */
  await runTest("StandaloneVault & MetadataCache index Frontmatter, wikilinks, resources, trash & external fs.watch", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bm-vault-test-"));
    const trashedPaths = [];
    let app = null;

    try {
      fs.mkdirSync(path.join(tmpRoot, "动画笔记"), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, "附件", "动画封面"), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, ".obsidian", "plugins", "bangumi-manager"), { recursive: true });

      fs.writeFileSync(
        path.join(tmpRoot, "动画笔记", "葬送的芙莉莲.md"),
        [
          "---",
          "中文名: 葬送的芙莉莲",
          "观看状态: 在看",
          "我的评分: 9.5",
          "tags:",
          "  - bangumi",
          "  - 奇幻",
          "cover: 附件/动画封面/frieren.png",
          "---",
          "",
          "关联 [[孤独摇滚！]] 与 ![[frieren.png]] #旅途"
        ].join("\n"),
        "utf8"
      );
      fs.writeFileSync(
        path.join(tmpRoot, "动画笔记", "孤独摇滚！.md"),
        "---\n中文名: 孤独摇滚！\ntags: [bangumi, 音乐]\n---\n\n正文",
        "utf8"
      );
      fs.writeFileSync(path.join(tmpRoot, "附件", "动画封面", "frieren.png"), Buffer.from([137, 80, 78, 71]));

      app = fsVault.createStandaloneApp({
        vaultPath: tmpRoot,
        trashItemFn: async (abs) => {
          trashedPaths.push(abs);
          if (fs.existsSync(abs)) fs.unlinkSync(abs);
        }
      });

      const mdFiles = app.vault.getMarkdownFiles();
      assert.strictEqual(mdFiles.length, 2);

      const frierenFile = app.vault.getAbstractFileByPath("动画笔记/葬送的芙莉莲.md");
      assert.ok(frierenFile && frierenFile.basename === "葬送的芙莉莲");

      const cache = app.metadataCache.getFileCache(frierenFile);
      assert.strictEqual(cache.frontmatter.中文名, "葬送的芙莉莲");
      assert.strictEqual(cache.frontmatter.tags, "bangumi, 奇幻");
      assert.ok(cache.tags.some((t) => t.tag === "#旅途"));
      assert.ok(cache.links.some((l) => l.link === "孤独摇滚！"));
      assert.ok(cache.embeds.some((e) => e.link === "frieren.png"));

      const destImg = app.metadataCache.getFirstLinkpathDest("frieren.png", frierenFile.path);
      assert.ok(destImg && destImg.path === "附件/动画封面/frieren.png");
      const destNote = app.metadataCache.getFirstLinkpathDest("孤独摇滚！", frierenFile.path);
      assert.ok(destNote && destNote.path === "动画笔记/孤独摇滚！.md");

      const resUrl = app.vault.getResourcePath(destImg);
      assert.strictEqual(
        resUrl,
        "bm-vault://local/%E9%99%84%E4%BB%B6/%E5%8A%A8%E7%94%BB%E5%B0%81%E9%9D%A2/frieren.png"
      );

      // Watch external modification & creation while suppressing self-write
      const events = [];
      app.vault.on("create", (f) => events.push(`create:${f.path}`));
      app.vault.on("modify", (f) => events.push(`modify:${f.path}`));

      const selfCreated = await app.vault.create("动画笔记/自写测试.md", "---\n中文名: 自写\n---\n");
      assert.strictEqual(events.filter((e) => e === "create:动画笔记/自写测试.md").length, 1);

      // Write externally directly to disk and wait for fs.watch debounce
      fs.writeFileSync(path.join(tmpRoot, "动画笔记", "外部新建.md"), "---\n中文名: 外部\n---\n", "utf8");
      await new Promise((r) => setTimeout(r, 520));
      assert.ok(app.vault.getFileByPath("动画笔记/外部新建.md"), "fs.watch must detect externally created file");
      assert.ok(events.includes("create:动画笔记/外部新建.md"));

      // Trash file via fileManager
      await app.fileManager.trashFile(selfCreated);
      assert.strictEqual(trashedPaths.length, 1);
      assert.strictEqual(app.vault.getFileByPath("动画笔记/自写测试.md"), null);
    } finally {
      if (app) app.dispose();
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  /* ---- 3. data.json mtime conflict merge & .bak rotation + soft lock ---- */
  await runTest("PluginDataStore merges external mtime conflict field-by-field, rotates max 5 .bak files, and manages soft lock", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bm-datastore-test-"));
    const pluginDir = path.join(tmpRoot, ".obsidian", "plugins", "bangumi-manager");
    fs.mkdirSync(pluginDir, { recursive: true });
    const dataPath = path.join(pluginDir, "data.json");

    try {
      const initial = {
        bangumiUserId: "old-user",
        deskLayoutMode: "scroll",
        archiveAppearance: { theme: "follow", motion: false },
        characterCollection: [{ id: "c1", name: "洛琪希" }]
      };
      fs.writeFileSync(dataPath, JSON.stringify(initial, null, 2), "utf8");

      let conflictEvents = 0;
      const store = new fsVault.PluginDataStore({
        vaultBasePath: tmpRoot,
        pluginId: "bangumi-manager",
        onConflictMerged: () => {
          conflictEvents += 1;
        }
      });
      store.acquireSoftLock();
      assert.ok(fs.existsSync(store.getLockFilePath()), "soft lock file should exist");

      const loaded = await store.readData();
      assert.strictEqual(loaded.bangumiUserId, "old-user");

      // Simulate external Obsidian write modifying bangumiUserId and adding c2, bumping mtime
      const externalDisk = {
        bangumiUserId: "obsidian-user-999",
        deskLayoutMode: "scroll",
        archiveAppearance: { theme: "follow", motion: false },
        characterCollection: [
          { id: "c1", name: "洛琪希" },
          { id: "c2", name: "希露菲" }
        ]
      };
      fs.writeFileSync(dataPath, JSON.stringify(externalDisk, null, 2), "utf8");
      const futureTime = new Date(Date.now() + 3000);
      fs.utimesSync(dataPath, futureTime, futureTime);

      // Standalone changes deskLayoutMode + archiveAppearance.theme
      const localEdited = JSON.parse(JSON.stringify(loaded));
      localEdited.deskLayoutMode = "grid";
      localEdited.archiveAppearance.theme = "roxy";
      await store.writeData(localEdited);

      assert.strictEqual(conflictEvents, 1);
      const afterDisk = JSON.parse(fs.readFileSync(dataPath, "utf8"));
      assert.strictEqual(afterDisk.bangumiUserId, "obsidian-user-999", "External bangumiUserId must be preserved");
      assert.strictEqual(afterDisk.deskLayoutMode, "grid", "Local deskLayoutMode edit must be applied");
      assert.strictEqual(afterDisk.archiveAppearance.theme, "roxy", "Nested local theme edit must be applied");
      assert.strictEqual(afterDisk.characterCollection.length, 2, "Externally added keyed item must be preserved");

      // Trigger 7 more conflicts -> must rotate .bak to at most 5 files
      for (let i = 0; i < 7; i++) {
        const bump = Object.assign({}, afterDisk, { externalCounter: i });
        fs.writeFileSync(dataPath, JSON.stringify(bump, null, 2), "utf8");
        const ft = new Date(Date.now() + 6000 + i * 2000);
        fs.utimesSync(dataPath, ft, ft);
        await store.writeData(Object.assign({}, afterDisk, { deskLayoutMode: i % 2 === 0 ? "scroll" : "grid" }));
        await new Promise((r) => setTimeout(r, 15));
      }
      const dirFiles = fs.readdirSync(pluginDir);
      const bakFiles = dirFiles.filter((f) => /^data\.json\.conflict\..+\.bak$/.test(f));
      const tmpFiles = dirFiles.filter((f) => f.includes(".tmp."));
      assert.ok(bakFiles.length >= 1 && bakFiles.length <= 5, `Expected <=5 .bak files, got ${bakFiles.length}`);
      assert.strictEqual(tmpFiles.length, 0, "Atomic rename must leave zero tmp files");

      store.releaseSoftLock();
      assert.strictEqual(fs.existsSync(store.getLockFilePath()), false, "releaseSoftLock must remove lock owned by pid");
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  /* ---- 4. platform-env standalone detection & bundled asset priority/fallback ---- */
  await runTest("platform-env respects vault asset override and falls back to bundled assets in standalone mode", async () => {
    const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), "bm-plat-vault-"));
    const tmpBundled = fs.mkdtempSync(path.join(os.tmpdir(), "bm-plat-bundled-"));
    const prevBridge = globalThis.__BANGUMI_STANDALONE_BRIDGE__;
    const prevFlag = globalThis.__BANGUMI_STANDALONE_DESKTOP__;

    try {
      fs.mkdirSync(path.join(tmpBundled, "roxy"), { recursive: true });
      fs.writeFileSync(path.join(tmpBundled, "roxy", "roxy_explain.png"), Buffer.from("BUNDLED_PNG"));
      fs.writeFileSync(path.join(tmpBundled, "roxy", "roxy_warn.png"), Buffer.from("BUNDLED_WARN"));

      fs.mkdirSync(path.join(tmpVault, ".obsidian", "plugins", "bangumi-manager", "assets", "roxy"), { recursive: true });
      fs.writeFileSync(
        path.join(tmpVault, ".obsidian", "plugins", "bangumi-manager", "assets", "roxy", "roxy_explain.png"),
        Buffer.from("CUSTOM_OVERRIDE_PNG")
      );

      globalThis.__BANGUMI_STANDALONE_DESKTOP__ = true;
      globalThis.__BANGUMI_STANDALONE_BRIDGE__ = {
        isStandaloneDesktop: true,
        getBundledAssetsRoot: () => tmpBundled
      };

      assert.strictEqual(platformEnv.isStandaloneDesktop(), true);

      const app = fsVault.createStandaloneApp({
        vaultPath: tmpVault,
        bundledAssetsRoot: tmpBundled
      });
      const fakePlugin = {
        app,
        manifest: { id: "bangumi-manager", dir: ".obsidian/plugins/bangumi-manager" }
      };

      // Vault override wins
      assert.strictEqual(await platformEnv.pluginAssetExists(fakePlugin, "assets/roxy/roxy_explain.png"), true);
      const overrideAb = await platformEnv.readPluginAssetBinary(fakePlugin, "assets/roxy/roxy_explain.png");
      assert.strictEqual(Buffer.from(overrideAb).toString("utf8"), "CUSTOM_OVERRIDE_PNG");
      assert.strictEqual(
        platformEnv.getPluginAssetResourceUrl(fakePlugin, "assets/roxy/roxy_explain.png"),
        "bm-vault://local/.obsidian/plugins/bangumi-manager/assets/roxy/roxy_explain.png"
      );

      // Missing in vault -> fallback to bundled resources/assets
      assert.strictEqual(await platformEnv.pluginAssetExists(fakePlugin, "assets/roxy/roxy_warn.png"), true);
      const bundledAb = await platformEnv.readPluginAssetBinary(fakePlugin, "assets/roxy/roxy_warn.png");
      assert.strictEqual(Buffer.from(bundledAb).toString("utf8"), "BUNDLED_WARN");
      assert.strictEqual(
        platformEnv.getPluginAssetResourceUrl(fakePlugin, "assets/roxy/roxy_warn.png"),
        "bm-fs://bundled/roxy/roxy_warn.png"
      );

      // Unbundled asset -> returns false / empty
      assert.strictEqual(await platformEnv.pluginAssetExists(fakePlugin, "assets/guide/demo.mp4"), false);
      assert.strictEqual(platformEnv.getPluginAssetResourceUrl(fakePlugin, "assets/guide/demo.mp4"), "");

      app.dispose();
    } finally {
      globalThis.__BANGUMI_STANDALONE_BRIDGE__ = prevBridge;
      globalThis.__BANGUMI_STANDALONE_DESKTOP__ = prevFlag;
      fs.rmSync(tmpVault, { recursive: true, force: true });
      fs.rmSync(tmpBundled, { recursive: true, force: true });
    }
  });

  await runTest("note-viewer-drawer renders frontmatter, callout, line breaks, and bm-vault images", () => {
    const dom = createMockDomEnv();
    const prev = {
      window: global.window,
      document: global.document,
      Element: global.Element,
      Node: global.Node,
      DocumentFragment: global.DocumentFragment
    };
    Object.assign(global, dom);
    obsidianShim.installDomShims(dom);

    try {
      const host = dom.document.body.createDiv();
      const fakeApp = {
        vault: {
          getAbstractFileByPath: (p) => (p === "附件/cover.jpg" ? { path: p } : null),
          getResourcePath: (f) => `bm-vault://local/${encodeURI(f.path)}`,
          adapter: { getResourcePath: (p) => `bm-vault://local/${encodeURI(p)}` }
        },
        metadataCache: {
          getFirstLinkpathDest: (lp) => (lp === "cover.jpg" ? { path: "附件/cover.jpg" } : null)
        }
      };
      const md = [
        "---",
        "中文名: 迷宫饭",
        "观看状态: 已看",
        "cover: 附件/cover.jpg",
        "---",
        "",
        "**已观看集数：** 24",
        "**本地文件夹：** 无",
        "",
        "> [!bookinfo|noicon]+ 迷宫饭",
        "> ![[cover.jpg]]"
      ].join("\n");

      noteViewer.renderMarkdownDocument(host, md, {
        app: fakeApp,
        file: { path: "动画笔记/迷宫饭.md", basename: "迷宫饭" },
        onClickTimecode: () => {}
      });

      assert.ok(host.querySelector(".bm-nd-frontmatter-card"));
      assert.ok(host.querySelector(".bm-nd-fm-cover"));
      assert.ok(!host.textContent.includes("[!bookinfo"), "Callout marker should be stripped cleanly");
      assert.ok(host.textContent.includes("迷宫饭"));
      assert.ok(host.querySelectorAll("br").length >= 1, "Single line breaks in metadata paragraphs must be preserved");
      assert.ok(host.querySelector(".bm-nd-inline-img").src.startsWith("bm-vault://local/"));
    } finally {
      Object.assign(global, prev);
    }
  });

  await runTest("PluginDataStore.getCoexistenceStatus only detects real Obsidian workspace traces", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bm-coex-test-"));
    try {
      const pluginDir = path.join(tmpRoot, ".obsidian", "plugins", "bangumi-manager");
      fs.mkdirSync(pluginDir, { recursive: true });
      fs.writeFileSync(path.join(pluginDir, "data.json"), "{}", "utf8");

      const store = new fsVault.PluginDataStore({ vaultBasePath: tmpRoot, pluginId: "bangumi-manager" });
      const plainStatus = store.getCoexistenceStatus();
      assert.strictEqual(plainStatus.hasObsidianDir, true);
      assert.strictEqual(plainStatus.hasObsidianWorkspace, false, "Plain standalone vault must not trigger Obsidian badge");
      assert.strictEqual(plainStatus.obsidianRecentlyActive, false);

      fs.writeFileSync(path.join(tmpRoot, ".obsidian", "app.json"), "{}", "utf8");
      const obsStatus = store.getCoexistenceStatus();
      assert.strictEqual(obsStatus.hasObsidianWorkspace, true, "Presence of app.json must indicate real Obsidian workspace");

      fs.writeFileSync(path.join(tmpRoot, ".obsidian", "workspace.json"), "{}", "utf8");
      const activeStatus = store.getCoexistenceStatus();
      assert.strictEqual(activeStatus.obsidianRecentlyActive, true);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  await runTest("note-viewer-drawer formats dossier fields, hides raw HTML comments/iframes cleanly, and uses natural tags", () => {
    const dom = createMockDomEnv();
    const prev = {
      window: global.window,
      document: global.document,
      Element: global.Element,
      Node: global.Node,
      DocumentFragment: global.DocumentFragment
    };
    Object.assign(global, dom);
    obsidianShim.installDomShims(dom);

    try {
      const host = dom.document.body.createDiv();
      const fakeApp = {
        vault: { getAbstractFileByPath: () => null, getResourcePath: () => "", adapter: { getResourcePath: () => "" } },
        metadataCache: { getFirstLinkpathDest: () => null }
      };
      const md = [
        "---",
        "中文名: 迷宫饭",
        "记录日期: \"20261115\"",
        "下载路径: \"无\"",
        "tags:",
        "  - bangumi",
        "  - 奇幻",
        "  - 美食",
        "---",
        "",
        "<div class=\"bangumi-netaba-controls\" data-netaba-controls=\"true\"></div>",
        "<div style=\"width:100%\"><iframe src=\"https://netaba.re/subject/395378\"></iframe></div>",
        "<!-- 观片手札注释 -->",
        "> [!quote] [EP04] 12:34 炉火旁的分镜很棒"
      ].join("\n");

      let clickedTs = null;
      noteViewer.renderMarkdownDocument(host, md, {
        app: fakeApp,
        file: { path: "动画笔记/迷宫饭.md", basename: "迷宫饭" },
        onClickTimecode: (ts, ep) => {
          clickedTs = { ts, ep };
        }
      });

      assert.ok(host.textContent.includes("2026-11-15"), "Record date 20261115 should format cleanly");
      assert.ok(!host.textContent.includes("下载路径"), "Empty noise value '无' should be suppressed");
      assert.ok(!host.textContent.includes("bangumi-netaba-controls"), "Raw HTML control div must not appear as text");
      assert.ok(!host.textContent.includes("观片手札注释"), "HTML comments must not leak into reading view");
      assert.ok(host.querySelector(".bm-nd-embed-link-card"), "Iframe should convert to interactive browser card");
      assert.ok(!host.textContent.includes("#bangumi") && host.textContent.includes("#奇幻"), "Boilerplate #bangumi tag omitted when specific tags exist");

      const tsBtn = host.querySelector(".bm-nd-timecode-btn");
      assert.ok(tsBtn, "Timecode button should render");
      tsBtn.click();
      assert.deepStrictEqual(clickedTs, { ts: "12:34", ep: 4 });
    } finally {
      Object.assign(global, prev);
    }
  });

  /* ---- 5. Standalone Host Bridge priority & Electron 35 renderer shell bypass ---- */
  await runTest("Standalone desktop prioritizes host bridge for openPath/showItemInFolder/openExternal/trashItem/readShortcutLink without calling renderer electron.shell", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bm-bridge-test-"));
    const sampleFile = path.join(tmpRoot, "ep01.mp4");
    const lnkFile = path.join(tmpRoot, "game.lnk");
    fs.writeFileSync(sampleFile, "video");
    fs.writeFileSync(lnkFile, "lnk");

    const prevBridge = globalThis.__BANGUMI_STANDALONE_BRIDGE__;
    const prevFlag = globalThis.__BANGUMI_STANDALONE_DESKTOP__;
    const origModuleLoad = Module._load;
    const bridgeCalls = [];
    const rendererShellCalls = [];

    try {
      Module._load = function patchedLoadWithElectron(request, parent, isMain) {
        if (request === "electron") {
          return {
            shell: {
              openPath: () => { rendererShellCalls.push("openPath"); return new Promise(() => {}); },
              showItemInFolder: () => rendererShellCalls.push("showItemInFolder"),
              openExternal: () => { rendererShellCalls.push("openExternal"); return new Promise(() => {}); },
              trashItem: async () => rendererShellCalls.push("trashItem"),
              readShortcutLink: () => { rendererShellCalls.push("readShortcutLink"); return null; }
            }
          };
        }
        return origModuleLoad.call(this, request, parent, isMain);
      };

      globalThis.__BANGUMI_STANDALONE_DESKTOP__ = true;
      globalThis.__BANGUMI_STANDALONE_BRIDGE__ = {
        isStandaloneDesktop: true,
        openPath: async (p) => { bridgeCalls.push(["openPath", p]); return true; },
        showItemInFolder: (p) => { bridgeCalls.push(["showItemInFolder", p]); return true; },
        openExternal: (u) => { bridgeCalls.push(["openExternal", u]); return true; },
        trashItem: async (p) => { bridgeCalls.push(["trashItem", p]); fs.unlinkSync(p); return true; },
        readShortcutLink: (p) => { bridgeCalls.push(["readShortcutLink", p]); return { target: sampleFile }; }
      };

      assert.strictEqual(await noteUtils.openLocalPathSafely(sampleFile), true);
      assert.strictEqual(platformEnv.revealItemInFolderCrossPlatform(sampleFile), true);
      assert.strictEqual(platformEnv.openExternalUrlInSystemBrowser("https://bgm.tv/subject/1"), true);
      assert.strictEqual(platformEnv.openExternalUriCrossPlatform("steam://rungameid/123"), true);
      assert.strictEqual(platformEnv.openExternalUriCrossPlatform("javascript:alert(1)"), false);
      assert.deepStrictEqual(platformEnv.readShortcutLinkCrossPlatform(lnkFile), { target: sampleFile });

      const trashRes = await platformEnv.trashLocalPathCrossPlatform(sampleFile);
      assert.strictEqual(trashRes.ok, true);
      assert.strictEqual(fs.existsSync(sampleFile), false);

      assert.strictEqual(rendererShellCalls.length, 0, "Renderer electron.shell must NOT be called in standalone desktop");
      assert.deepStrictEqual(
        bridgeCalls.map((c) => c[0]),
        ["openPath", "showItemInFolder", "openExternal", "openExternal", "readShortcutLink", "trashItem"]
      );
    } finally {
      Module._load = origModuleLoad;
      globalThis.__BANGUMI_STANDALONE_BRIDGE__ = prevBridge;
      globalThis.__BANGUMI_STANDALONE_DESKTOP__ = prevFlag;
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  /* ---- 6. Bidirectional realtime PluginDataStore watcher & StandaloneVault nested folder sync ---- */
  await runTest("PluginDataStore fs.watch debounces external data.json updates, suppresses self-writes, and merges unsaved local edits", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bm-watch-sync-"));
    const pluginDir = path.join(tmpRoot, ".obsidian", "plugins", "bangumi-manager");
    fs.mkdirSync(pluginDir, { recursive: true });
    const dataPath = path.join(pluginDir, "data.json");

    let store = null;
    try {
      const initial = {
        bangumiUserId: "u1",
        deskLayoutMode: "scroll",
        watchedNotesCount: 3,
        archiveAppearance: { theme: "follow", motion: false }
      };
      fs.writeFileSync(dataPath, JSON.stringify(initial, null, 2), "utf8");

      let liveLocal = JSON.parse(JSON.stringify(initial));
      const externalEvents = [];
      let conflictCalls = 0;

      store = new fsVault.PluginDataStore({
        vaultBasePath: tmpRoot,
        pluginId: "bangumi-manager",
        getLocalData: () => liveLocal,
        onConflictMerged: () => {
          conflictCalls += 1;
        },
        onExternalDataChange: (merged, info) => {
          externalEvents.push({ merged, info });
          liveLocal = JSON.parse(JSON.stringify(merged));
        }
      });

      await store.readData();
      store.startWatching();

      // 1) Self-write must NOT fire external event
      liveLocal.deskLayoutMode = "grid";
      await store.writeData(liveLocal);
      await new Promise((r) => setTimeout(r, 380));
      assert.strictEqual(externalEvents.length, 0, "Self-write must be suppressed by hash guard");

      // 2) External write while local has unsaved edit on another field -> merges cleanly without clobbering
      liveLocal.archiveAppearance.theme = "roxy"; // unsaved local edit
      const extWrite = Object.assign({}, JSON.parse(fs.readFileSync(dataPath, "utf8")), {
        bangumiUserId: "obsidian-updated-id"
      });
      fs.writeFileSync(dataPath, JSON.stringify(extWrite, null, 2), "utf8");

      await new Promise((r) => setTimeout(r, 450));
      assert.strictEqual(externalEvents.length, 1, "External data.json change must trigger watcher");
      assert.strictEqual(liveLocal.bangumiUserId, "obsidian-updated-id", "External bangumiUserId must be absorbed");
      assert.strictEqual(liveLocal.archiveAppearance.theme, "roxy", "Unsaved local theme edit must survive");
      assert.strictEqual(conflictCalls, 1, "True concurrent dirty merge must rotate .bak and signal conflict");

      // 3) Same-tick rapid write conflict detection in writeData (via SHA-256 hash)
      await store.writeData(liveLocal);
      const diskNow = JSON.parse(fs.readFileSync(dataPath, "utf8"));
      diskNow.watchedNotesCount = 99;
      fs.writeFileSync(dataPath, JSON.stringify(diskNow, null, 2), "utf8");
      // Keep original mtime to simulate same-millisecond filesystem tick!
      const stAfter = fs.statSync(dataPath);
      fs.utimesSync(dataPath, new Date(store._lastReadMtimeMs), new Date(store._lastReadMtimeMs));
      void stAfter;
      liveLocal.deskLayoutMode = "scroll";
      const fakePlugin = new obsidianShim.Plugin({
        _writePluginData: async (_id, payload) => await store.writeData(payload)
      }, { id: "bangumi-manager" });
      await fakePlugin.saveData(liveLocal);
      assert.strictEqual(liveLocal.watchedNotesCount, 99, "Plugin.saveData must reconcile conflict-merged disk fields back into live settings");
      assert.strictEqual(liveLocal.deskLayoutMode, "scroll", "Local edit must also persist");
      assert.strictEqual(
        externalEvents.some((e) => e.info?.conflictMerged === true && e.merged?.watchedNotesCount === 99),
        true,
        "Conflict merge during writeData must notify external change listener with merged data"
      );
    } finally {
      if (store) store.dispose();
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  await runTest("StandaloneVault fs.watch detects external subfolder creation and folder deletion for markdown notes", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bm-vault-dirwatch-"));
    let app = null;
    try {
      fs.mkdirSync(path.join(tmpRoot, "动画笔记"), { recursive: true });
      app = fsVault.createStandaloneApp({ vaultPath: tmpRoot });

      const events = [];
      app.vault.on("create", (af) => events.push(`create:${af.path}`));
      app.vault.on("delete", (af) => events.push(`delete:${af.path}`));

      // External client creates nested folder + note simultaneously
      const subDir = path.join(tmpRoot, "动画笔记", "2026年10月");
      fs.mkdirSync(subDir, { recursive: true });
      fs.writeFileSync(path.join(subDir, "金牌得主.md"), "---\n中文名: 金牌得主\n---\n正文", "utf8");

      await new Promise((r) => setTimeout(r, 520));
      const noteFile = app.vault.getFileByPath("动画笔记/2026年10月/金牌得主.md");
      assert.ok(noteFile, "Nested externally created .md file must be indexed");
      assert.strictEqual(app.metadataCache.getFileCache(noteFile)?.frontmatter?.中文名, "金牌得主");

      // External client deletes the folder -> child .md note must emit delete and leave index
      fs.rmSync(subDir, { recursive: true, force: true });
      await new Promise((r) => setTimeout(r, 520));
      assert.strictEqual(app.vault.getFileByPath("动画笔记/2026年10月/金牌得主.md"), null);
      assert.ok(events.includes("delete:动画笔记/2026年10月/金牌得主.md"));
    } finally {
      if (app) app.dispose();
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
