"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const Module = require("module");

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "obsidian") {
    return {
      Platform: { isMobile: false, isDesktop: true, isWin: true },
      Notice: function () {},
      Modal: class {},
      Menu: class {},
      Setting: class {},
      normalizePath: (p) => String(p || "").replace(/\\/g, "/")
    };
  }
  return origLoad.apply(this, arguments);
};

const capsuleSvc = require("../src/game-floating-capsule-service.js");
const forensicsSvc = require("../src/overlay-forensics-service.js");

let passed = 0;
const asyncTests = [];
function test(name, fn) {
  asyncTests.push({ name, fn });
}

test("parseNativeHwndBuffer decodes both Node Buffer and Electron 35 IPC-cloned Uint8Array", () => {
  const b64 = Buffer.alloc(8);
  b64.writeBigUInt64LE(32639206n, 0);
  assert.strictEqual(capsuleSvc.parseNativeHwndBuffer(b64), 32639206);

  // Simulate Electron 35 ipcRenderer.sendSync structured clone -> plain Uint8Array (no Buffer methods)
  const plainU8 = new Uint8Array(b64.buffer.slice(b64.byteOffset, b64.byteOffset + 8));
  assert.strictEqual(typeof plainU8.readBigUInt64LE, "undefined");
  assert.strictEqual(capsuleSvc.parseNativeHwndBuffer(plainU8), 32639206);

  // 32-bit fallback Uint8Array
  const u32 = new Uint8Array(4);
  new DataView(u32.buffer).setUint32(0, 0x00123456, true);
  assert.strictEqual(capsuleSvc.parseNativeHwndBuffer(u32), 0x00123456);

  // Invalid / empty inputs safely return 0
  assert.strictEqual(capsuleSvc.parseNativeHwndBuffer(null), 0);
  assert.strictEqual(capsuleSvc.parseNativeHwndBuffer(new Uint8Array(2)), 0);
});

test("computeCapsuleWindowShapeRects physically clips out top titlebar zone in all collapsed states", () => {
  const base = {
    width: 476,
    height: 608,
    dockSide: "right",
    stripWidth: 6,
    stripHeight: 84,
    edgeMargin: 6
  };

  // 1. Idle collapsed strip: tight right sliver, top >= 200px (top titlebar y=0..40 is completely outside OS HRGN)
  const stripRight = capsuleSvc.computeCapsuleWindowShapeRects(base);
  assert.strictEqual(stripRight.mode, "strip");
  assert.strictEqual(stripRight.rects.length, 1);
  assert.ok(stripRight.rects[0].y >= 200, `Expected strip y>=200, got ${stripRight.rects[0].y}`);
  assert.ok(stripRight.rects[0].width <= 72, `Expected narrow edge strip width<=72, got ${stripRight.rects[0].width}`);
  assert.strictEqual(stripRight.rects[0].x + stripRight.rects[0].width, 476);

  // 2. Left dock side aligns x=0
  const stripLeft = capsuleSvc.computeCapsuleWindowShapeRects(Object.assign({}, base, { dockSide: "left" }));
  assert.strictEqual(stripLeft.rects[0].x, 0);
  assert.ok(stripLeft.rects[0].y >= 200);

  // 3. Hover / greeting pill: wide enough for pill + shadow, still strictly below top titlebar zone
  const pill = capsuleSvc.computeCapsuleWindowShapeRects(Object.assign({}, base, { greetingActive: true }));
  assert.strictEqual(pill.mode, "pill");
  assert.ok(pill.rects[0].y >= 200, `Expected pill y>=200, got ${pill.rects[0].y}`);
  assert.ok(pill.rects[0].width >= 280 && pill.rects[0].width <= 360);

  // 4. Completion bar: covers completion bar, still strictly below top titlebar zone
  const comp = capsuleSvc.computeCapsuleWindowShapeRects(Object.assign({}, base, { completionPrompt: true }));
  assert.strictEqual(comp.mode, "completion");
  assert.ok(comp.rects[0].y >= 200, `Expected completion y>=200, got ${comp.rects[0].y}`);
  assert.ok(comp.rects[0].width >= 440 && comp.rects[0].width <= 476);

  // 5. Expanded & dragging ALWAYS keep OS kernel top-guard y >= 40 (NEVER clear to [] exposing topbar)
  const exp = capsuleSvc.computeCapsuleWindowShapeRects(Object.assign({}, base, { height: 648, expanded: true }));
  assert.strictEqual(exp.mode, "expanded");
  assert.deepStrictEqual(exp.rects, [{ x: 0, y: 40, width: 476, height: 608 }]);

  const drag = capsuleSvc.computeCapsuleWindowShapeRects(Object.assign({}, base, { height: 648, dragging: true }));
  assert.strictEqual(drag.mode, "dragging");
  assert.strictEqual(drag.rects.length, 1);
  assert.ok(drag.rects[0].y >= 48, `Expected collapsed drag y>=48, got ${drag.rects[0].y}`);

  // 6. Concealed clips to 0x0 empty region
  const concealed = capsuleSvc.computeCapsuleWindowShapeRects(Object.assign({}, base, { concealed: true }));
  assert.strictEqual(concealed.mode, "concealed");
  assert.deepStrictEqual(concealed.rects, [{ x: 0, y: 0, width: 0, height: 0 }]);
});

test("classifyWin32OverlayWindow flags leaked titlebars & horizontal bars while sparing healthy clipped capsule and taskbar", () => {
  // Healthy clipped capsule (no caption, ncTop=0, windowRgnType=2)
  const healthyCapsule = {
    hwnd: 9001,
    pid: 1234,
    processName: "Bangumi-Manager.exe",
    className: "Chrome_WidgetWin_1",
    style: 0x14000000,
    exStyle: 0x080800a8,
    nonClientTopHeight: 0,
    dwmCloaked: 0,
    windowRgnType: 2,
    windowRect: { left: 2084, top: 301, right: 2560, bottom: 909, width: 476, height: 608 }
  };
  const vHealthy = forensicsSvc.classifyWin32OverlayWindow(healthyCapsule, {
    ourCapsuleHwnd: 9001,
    capsuleExpanded: false
  });
  assert.strictEqual(vHealthy.isOurCapsuleHwnd, true);
  assert.strictEqual(vHealthy.isSuspiciousOverlayBar, false);

  // Leaked DWM caption bar on topmost layered Electron window
  const leakedCaption = Object.assign({}, healthyCapsule, {
    style: 0x14c00000,
    nonClientTopHeight: 32,
    windowRgnType: 0
  });
  const vLeaked = forensicsSvc.classifyWin32OverlayWindow(leakedCaption, {
    ourCapsuleHwnd: 9001,
    capsuleExpanded: false
  });
  assert.strictEqual(vLeaked.isSuspiciousOverlayBar, true);
  assert.ok(vLeaked.suspicionReasons.includes("topmost_layered_with_caption_or_nc_top"));
  assert.ok(vLeaked.suspicionReasons.includes("unclipped_large_electron_clickthrough_overlay"));

  // Unknown third-party topmost horizontal bar
  const strayBar = {
    hwnd: 7777,
    pid: 5555,
    processName: "MysteryOverlay.exe",
    className: "OverlayBarWnd",
    style: 0x94000000,
    exStyle: 0x08080028,
    nonClientTopHeight: 0,
    dwmCloaked: 0,
    windowRgnType: 0,
    windowRect: { left: 2040, top: 305, right: 2540, bottom: 365, width: 500, height: 60 }
  };
  const vStray = forensicsSvc.classifyWin32OverlayWindow(strayBar, { ourCapsuleHwnd: 9001 });
  assert.strictEqual(vStray.isSuspiciousOverlayBar, true);
  assert.ok(vStray.suspicionReasons.includes("topmost_horizontal_bar_geometry"));

  // Windows Taskbar (Shell_TrayWnd) must never be flagged
  const taskbar = {
    hwnd: 1111,
    pid: 2222,
    processName: "explorer.exe",
    className: "Shell_TrayWnd",
    style: 0x96000000,
    exStyle: 0x00000088,
    nonClientTopHeight: 0,
    dwmCloaked: 0,
    windowRgnType: 0,
    windowRect: { left: 0, top: 1392, right: 2560, bottom: 1440, width: 2560, height: 48 }
  };
  assert.strictEqual(forensicsSvc.classifyWin32OverlayWindow(taskbar, {}).isSuspiciousOverlayBar, false);
});

test("captureOverlayForensicsReport writes timestamped JSON + latest JSON and summarizes suspicious windows", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bm-forensics-test-"));
  try {
    const fakePlugin = {
      manifest: { version: "1.1.2" },
      settings: { gameCapsule: { enabled: true }, animeCompanion: { enabled: true } }
    };
    const res = await forensicsSvc.captureOverlayForensicsReport(fakePlugin, {
      diagnosticsDir: tmpDir,
      showNotice: false,
      copyToClipboard: false,
      captureCrop: false,
      reason: "unit_test",
      mockWin32Runner: async () => ({
        ok: true,
        data: {
          cursor: { x: 2200, y: 330 },
          foregroundHwnd: 8888,
          monitors: [{ left: 0, top: 0, right: 2560, bottom: 1440, width: 2560, height: 1440, dpi: 96, scaleFactor: 1, primary: true }],
          underCursorStack: [],
          windows: [
            {
              zIndex: 1,
              hwnd: 7777,
              pid: 4321,
              processName: "RogueBar.exe",
              exePath: "C:\\Tools\\RogueBar.exe",
              className: "TopBarClass",
              title: "",
              style: 0x14c00000,
              exStyle: 0x08080028,
              isForeground: false,
              dwmCloaked: 0,
              nonClientTopHeight: 32,
              windowRect: { left: 2084, top: 301, right: 2560, bottom: 341, width: 476, height: 40 },
              clientRect: { screenLeft: 2084, screenTop: 333, width: 476, height: 8 },
              dwmExtendedFrameBounds: { left: 2084, top: 301, right: 2560, bottom: 341 },
              windowRgnType: 0,
              windowRgnBox: { left: 0, top: 0, right: 0, bottom: 0 }
            }
          ]
        }
      })
    });

    assert.strictEqual(res.ok, true);
    assert.ok(fs.existsSync(res.jsonPath));
    assert.ok(fs.existsSync(res.latestPath));
    assert.strictEqual(res.report.suspiciousWindows.length, 1);
    assert.strictEqual(res.report.suspiciousWindows[0].processName, "RogueBar.exe");
    assert.ok(res.summaryText.includes("RogueBar.exe"));
    assert.ok(res.summaryText.includes(res.jsonPath));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Source guards: hardened Win32/DWM/setShape and built-in forensics hooks are wired across Desktop and Obsidian", () => {
  const mainElectron = fs.readFileSync(path.join(__dirname, "..", "desktop", "electron-main.js"), "utf8");
  const preload = fs.readFileSync(path.join(__dirname, "..", "desktop", "preload.js"), "utf8");
  const capSrc = fs.readFileSync(path.join(__dirname, "..", "src", "game-floating-capsule-service.js"), "utf8");
  const settingsSrc = fs.readFileSync(path.join(__dirname, "..", "src", "settings-tab.js"), "utf8");
  const mainJs = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  const cpSrc = fs.readFileSync(path.join(__dirname, "..", "src", "host", "command-palette-modal.js"), "utf8");

  assert.ok(mainElectron.includes('backgroundMaterial: "none"'));
  assert.ok(mainElectron.includes('op === "setShape"'));
  assert.ok(mainElectron.includes('win.on("blur"'));
  assert.ok(preload.includes("setShape(rects)"));

  assert.ok(capSrc.includes("DwmSetWindowAttribute"));
  assert.ok(capSrc.includes("0x0020u")); // SWP_FRAMECHANGED
  assert.ok(capSrc.includes("computeCapsuleWindowShapeRects"));
  assert.ok(capSrc.includes("parseNativeHwndBuffer"));
  assert.ok(capSrc.includes("!isWin && typeof rt.win.setVisibleOnAllWorkspaces"));
  assert.ok(capSrc.includes('backgroundMaterial: "none"'));

  assert.ok(settingsSrc.includes("异常横条 / 置顶浮窗现场抓证与重置"));
  assert.ok(mainJs.includes('id: "capture-overlay-forensics"'));
  assert.ok(mainJs.includes('id: "force-reset-floating-capsule"'));
  assert.ok(cpSrc.includes("排查异常横条：3 秒后抓取置顶浮窗现场报告"));
});

(async () => {
  for (const t of asyncTests) {
    try {
      await t.fn();
      passed += 1;
      console.log(`PASS: ${t.name}`);
    } catch (err) {
      console.error(`FAIL: ${t.name}`);
      console.error(err);
      process.exitCode = 1;
    }
  }
  if (!process.exitCode) {
    console.log(`ALL_V116_TESTS_PASSED (${passed})`);
  }
})();
