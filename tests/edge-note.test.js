"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");

const service = fs.readFileSync(path.resolve(__dirname, "../src/game-floating-capsule-service.js"), "utf8");
const preload = fs.readFileSync(path.resolve(__dirname, "../desktop/preload.js"), "utf8");

// Exercise the service via its public mount and real IPC listeners. A synthetic
// clock, player and lease keep these tests independent of the desktop and vault.
function fixture({ game = false, left = false, margin = 6, scale = 1, compact = false } = {}) {
  const disp = {
    id: 2, scaleFactor: scale,
    bounds: { x: left ? -1707 : 0, y: left ? -250 : 0, width: compact ? 412 : 2560, height: compact ? 504 : 1440 }
  };
  const status = { now: 1000, cursor: null, focusCalls: 0, resumed: 0, fails: false };
  let watch;
  class Overlay extends EventEmitter {
    constructor({ x, y, width, height }) {
      super();
      this.bounds = { x, y, width, height };
      this.webContents = new EventEmitter();
      this.webContents.send = (name, state) => { if (name === "bm-host-state") this.last = state; };
    }
    getPosition() { return [this.bounds.x, this.bounds.y]; }
    setPosition(x, y) { Object.assign(this.bounds, { x, y }); }
    getBounds() { return status.fails ? null : this.bounds; }
    isDestroyed() { return false; }
    setIgnoreMouseEvents(on) { this.through = on; }
    setShape(rects) { this.rects = rects; }
    setAlwaysOnTop() {}
    setFocusable() {}
    focus() { status.focusCalls++; this.emit("focus"); }
    blur() { this.emit("blur"); }
    showInactive() {}
    async loadFile() {}
  }
  const remote = {
    BrowserWindow: Overlay,
    screen: {
      getAllDisplays: () => [disp],
      getCursorScreenPoint: () => status.cursor,
      getDisplayNearestPoint: () => disp
    }
  };
  const services = {
    obsidian: {},
    "./platform-env.js": {
      tryRequireNode: name => name === "electron" ? { remote } : null,
      isDesktopNodeAvailable: () => true, isMobileEnv: () => false,
      getStandaloneHostBridge: () => ({ capsuleHtml: "virtual.html" })
    },
    "./v07-themes.js": { normalizeAppearance: () => ({}) },
    "./note-utils.js": {},
    "./capsule-conflict-guard.js": {
      normalizeDualHostPolicy: p => p, tryAcquireCapsuleLease: () => ({ acquired: true })
    },
    "./media-companion-core.js": {
      ensureAnimeCompanionSettings: () => ({}),
      pauseActiveCompanionPlayer: async () => ({ ok: true }),
      resumeActiveCompanionPlayerIfPausedByPlugin: async () => { status.resumed++; }
    }
  };
  const mod = {};
  vm.runInNewContext(service, {
    module: mod, require: s => services[s], Date: class extends Date { static now() { return status.now; } },
    setInterval: (cb, ms) => { if (ms === 90) watch = cb; return ms; }, clearInterval() {},
    setTimeout: (fn, ms) => ({ fn, ms }), clearTimeout() {}
  });
  const plugin = {
    settings: {
      gameCapsule: { dockDisplayId: 2, dockSide: left ? "left" : "right", edgeMargin: margin, taskbarPolicy: "keep_system" },
      gameCollection: game ? [{ id: "g", title: "sample" }] : []
    },
    saveSettings: async () => {}
  };
  if (game) mod.exports.activateGameSideCapsule(plugin, plugin.settings.gameCollection[0], { source: "preview" });
  else mod.exports.activateAnimeSideCapsule(plugin, { animeKey: "a", item: { name: "sample" } }, { greet: false });
  const rt = plugin._bmGameCapsuleRuntime;
  const win = rt.win;
  const send = (type, rest = {}) => win.webContents.emit("ipc-message", {}, "bm-cap-msg", { type, ...rest });
  const sample = (cursor, n = 1) => {
    status.cursor = cursor;
    for (let i = 0; i < n; i++) { status.now += 90; watch(); }
  };
  const inside = { x: win.bounds.x + 124, y: win.bounds.y + 150 };
  const out = { x: win.bounds.x - 24, y: inside.y };
  win.emit("ready-to-show");
  send("capsule-ready");
  send("set-expanded", { expanded: true });
  return { status, win, rt, sample, send, inside, out };
}

test("Both recorded pointer locations survive focus changes, then exit and resume once", async () => {
  for (const cursor of [{ x: 2407, y: 657 }, { x: 2227, y: 445 }]) {
    const { win, rt, sample, send, status, out } = fixture();
    await Promise.resolve();
    send("anime-draft-input", { text: "待续" });
    win.emit("blur");
    sample(cursor, 2);
    win.emit("focus");
    sample(cursor);
    win.emit("blur");
    sample(cursor, 75);
    assert.equal(rt.expanded, true);
    assert.equal(win.through, false);
    assert.equal(status.focusCalls, 1);
    assert.equal(status.resumed, 0);
    sample(out, 4);
    assert.equal(rt.expanded, false);
    assert.equal(rt.lastShapeMode, "expanded");
    assert.equal(rt.shapeShrinkTimer.ms, 360);
    rt.shapeShrinkTimer.fn();
    assert.equal(rt.lastShapeMode, "strip");
    sample(out, 4);
    assert.equal(status.resumed, 1);
    send("set-expanded", { expanded: true });
    assert.equal(win.last.anime.draft, "待续");
  }
});

test("An active editor, brief leave, missing sample and recovered focus all cancel close", () => {
  const { win, rt, sample, status, inside, out } = fixture();
  sample(out, 10);
  assert.ok(rt.expanded);
  win.emit("blur");
  for (const point of [inside, null, { x: NaN, y: 0 }]) {
    sample(out, 3);
    sample(point);
    assert.ok(rt.expanded);
  }
  sample(out, 3);
  status.fails = true;
  sample(out, 5);
  status.fails = false;
  sample(out, 3);
  status.now += 1200;
  sample(out, 3);
  win.emit("focus");
  sample(out, 12);
  assert.ok(rt.expanded);
  win.emit("blur");
  sample(out, 4);
  assert.ok(!rt.expanded);
});

test("Pinned, dragging and manually dismissed cards take priority in both modes", async () => {
  for (const game of [true, false]) {
    const { win, rt, send, sample, inside, out } = fixture({ game });
    send("set-pinned", { pinned: true });
    win.emit("blur");
    sample(out, 8);
    assert.ok(rt.expanded);
    send("set-pinned", { pinned: false });
    sample(inside);
    send("drag-start");
    win.emit("blur");
    sample(out, 5);
    assert.ok(rt.expanded && rt.dragging);
    sample(inside);
    send("drag-end");
    sample(inside);
    send("set-focusable", { focusable: true });
    send("set-expanded", { expanded: false });
    await Promise.resolve();
    assert.ok(!rt.expanded && !rt.focusOwnedNow);
  }
});

test("Left/right, compact, negative origin, 100–200% DPI and custom margins", () => {
  for (const game of [false, true]) for (const left of [false, true]) {
    for (const compact of [false, true]) for (const scale of [1, 1.25, 1.5, 2]) {
      for (const margin of [0, 6, 28]) {
        const { win, rt, sample, send, out } = fixture({ left, compact, scale, margin, game });
        const b = win.getBounds();
        win.emit("blur");
        if (game) send("draft-input", { text: "草稿" });
        for (const x of [b.x + 8, b.x + b.width - 9]) {
          for (const y of [b.y + 48, b.y + b.height - 15]) {
            sample({ x, y }, 8);
            assert.ok(rt.expanded && !win.through);
          }
        }
        sample(out, 6);
        assert.ok(!rt.expanded);
        if (game) assert.equal(win.last.game.draft, "草稿");
      }
    }
  }
});

test("Desktop preload exposes focus events and never fabricates failed samples", () => {
  const ipc = new EventEmitter();
  ipc.sendSync = () => null;
  const ctx = { process: {}, __dirname, require: name => name === "electron" ? { ipcRenderer: ipc } : require(name) };
  vm.runInNewContext(preload, ctx);
  const shim = ctx.__BANGUMI_STANDALONE_BRIDGE__.getCapsuleRemoteShim();
  const win = new shim.BrowserWindow({});
  assert.equal(win.getBounds(), null);
  assert.equal(shim.screen.getCursorScreenPoint(), null);
  const received = [];
  for (const event of ["blur", "focus"]) {
    win.on(event, () => received.push(event));
    ipc.emit("bm:capsule-win-event", {}, { event });
  }
  assert.deepEqual(received, ["blur", "focus"]);
  const blurHandler = service.match(/window\.addEventListener\("blur", \(\) => \{[\s\S]*?\n  \}\);/g);
  assert.equal(blurHandler.length, 1);
  assert.doesNotMatch(blurHandler[0], /set-expanded/);
});
