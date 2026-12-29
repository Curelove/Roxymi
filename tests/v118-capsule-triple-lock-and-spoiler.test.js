"use strict";

const assert = require("assert");
const fs = require("fs");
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
const commentsSvc = require("../src/subject-comments.js");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

test("Triple-Lock Capsule Shape: EVERY visible state enforces non-empty OS HRGN with y >= CAPSULE_TOP_GUARD_PX (40px)", () => {
  assert.ok(capsuleSvc.CAPSULE_TOP_GUARD_PX >= 40, "Top guard must be >= 40px");
  const base = { width: 476, height: 648, dockSide: "right", stripWidth: 6, stripHeight: 84, edgeMargin: 6 };
  const states = [
    { name: "strip_right", p: base },
    { name: "strip_left", p: { ...base, dockSide: "left" } },
    { name: "pill_hover", p: { ...base, hoverAwake: true } },
    { name: "pill_greeting", p: { ...base, greetingActive: true } },
    { name: "completion", p: { ...base, completionPrompt: true } },
    { name: "dragging_collapsed", p: { ...base, dragging: true, expanded: false } },
    { name: "dragging_expanded", p: { ...base, dragging: true, expanded: true } },
    { name: "expanded", p: { ...base, expanded: true } }
  ];

  for (const s of states) {
    const plan = capsuleSvc.computeCapsuleWindowShapeRects(s.p);
    assert.ok(Array.isArray(plan.rects) && plan.rects.length === 1, `${s.name}: must return exactly 1 rect, never []`);
    const r = plan.rects[0];
    assert.ok(r.y >= capsuleSvc.CAPSULE_TOP_GUARD_PX, `${s.name}: rect.y (${r.y}) must exclude top guard 0..${capsuleSvc.CAPSULE_TOP_GUARD_PX - 1}`);
    assert.ok(r.width > 0 && r.height > 0, `${s.name}: rect dimensions must be positive`);
    assert.ok(r.y + r.height <= s.p.height, `${s.name}: rect bottom must fit inside window height`);
  }
});

test("Source guards: DWMNCRP_DISABLED is removed; pointerdown never leaks drag-start; set-expanded & watchdog resync setShape", () => {
  const capSrc = fs.readFileSync(path.join(__dirname, "..", "src", "game-floating-capsule-service.js"), "utf8");

  // Lock 1: DWMWA_NCRENDERING_POLICY = DWMNCRP_DISABLED(1) must NOT be invoked (causes classic GDI 22px blue-white titlebar on setAlwaysOnTop)
  assert.ok(!/DwmSetWindowAttribute\s*\(\s*h\s*,\s*2\s*,/.test(capSrc), "Must NOT call DwmSetWindowAttribute(h, 2, DWMNCRP_DISABLED)");

  // Lock 2: pointerdown handler must NOT emit drag-start before movement threshold (> 5px)
  const pdownIdx = capSrc.indexOf('handleEl.addEventListener("pointerdown"');
  const pmoveIdx = capSrc.indexOf('handleEl.addEventListener("pointermove"', pdownIdx);
  assert.ok(pdownIdx > 0 && pmoveIdx > pdownIdx, "attachDragAndClick handlers must exist");
  const pdownBody = capSrc.slice(pdownIdx, pmoveIdx);
  assert.ok(!pdownBody.includes('send("drag-start")'), "pointerdown must NOT send drag-start before movement > 5px");
  assert.ok(capSrc.includes('handleEl.addEventListener("lostpointercapture"'), "Must handle lostpointercapture to end drag cleanly");
  assert.ok(capSrc.includes("drag-watchdog-reset"), "Host watcher must auto-recover stuck drag state");

  // Lock 3: set-expanded & anime-space-resume-collapse must reset dragging & sync setShape
  const expIdx = capSrc.indexOf('if (msg.type === "set-expanded")');
  const expSlice = capSrc.slice(expIdx, expIdx + 260);
  assert.ok(expSlice.includes("rt.dragging = false"), "set-expanded must clear rt.dragging");
  assert.ok(expSlice.includes("syncCapsuleWindowShape"), "set-expanded must call syncCapsuleWindowShape");
});

test("Forensics summary prioritizes our own capsule anomaly ahead of third-party desktop widgets", () => {
  const thirdParty = Array.from({ length: 10 }, (_, i) => ({
    hwnd: 1000 + i,
    pid: 2000,
    processName: "PaperTodo.exe",
    className: "HwndWrapper",
    nonClientTopHeight: 0,
    windowRect: { left: -2560, top: 100 + i * 70, width: 576, height: 69 },
    isOurCapsuleHwnd: false,
    isSuspiciousOverlayBar: true,
    suspicionReasons: ["topmost_horizontal_bar_geometry"]
  }));
  const ours = {
    hwnd: 134504,
    pid: 17688,
    processName: "Bangumi-Manager.exe",
    className: "Chrome_WidgetWin_1",
    nonClientTopHeight: 0,
    windowRect: { left: 2084, top: 301, width: 476, height: 648 },
    isOurCapsuleHwnd: true,
    isSuspiciousOverlayBar: true,
    suspicionReasons: ["our_capsule_frame_or_region_anomaly"]
  };
  const summary = forensicsSvc.buildForensicsSummaryText(
    {
      capturedAtIso: "2026-12-27T08:00:00.000Z",
      environment: { hostKind: "desktop", electronVersion: "35.7.5", pluginVersion: "1.1.2" },
      capsule: { mounted: true, hwnd: 134504, mode: "anime", shapeMode: "strip", expanded: false },
      win32: { windows: [...thirdParty, ours] },
      suspiciousWindows: [...thirdParty, ours]
    },
    "C:\\diag\\report.json",
    "C:\\diag\\crop.png"
  );
  const firstSusIdx = summary.indexOf("· 可疑窗口：");
  const ourTagIdx = summary.indexOf("[本端胶囊异常]");
  assert.ok(ourTagIdx > firstSusIdx && ourTagIdx < firstSusIdx + 30, "Our capsule anomaly must appear FIRST in summary");
});

test("Short comments ignore-spoiler preference defaults to false, persists on toggle, and works with state==='已看'", () => {
  let saves = 0;
  const plugin = {
    settings: {},
    saveSettings: async () => { saves += 1; }
  };
  const watchingItem = { subjectId: "554779", name: "学生会也有洞！", state: "在看" };
  const finishedItem = { subjectId: "253", name: "星际牛仔", state: "已看" };

  // Default: ignoreSpoiler is false -> watching hidden, finished revealed
  assert.strictEqual(commentsSvc.isIgnoreSpoilerEnabled(plugin), false);
  assert.strictEqual(commentsSvc.shouldRevealCommentsByDefault(plugin, watchingItem), false);
  assert.strictEqual(commentsSvc.shouldRevealCommentsByDefault(plugin, finishedItem), true);

  // User checks "无视剧透" -> persists true and reveals watching items immediately
  assert.strictEqual(commentsSvc.setIgnoreSpoilerEnabled(plugin, true), true);
  assert.strictEqual(plugin.settings.bangumiCommentsIgnoreSpoiler, true);
  assert.strictEqual(saves, 1);
  assert.strictEqual(commentsSvc.shouldRevealCommentsByDefault(plugin, watchingItem), true);
  assert.strictEqual(commentsSvc.shouldRevealCommentsByDefault(plugin, finishedItem), true);

  // User unchecks "无视剧透" -> restores spoiler shield for watching while keeping finished revealed
  assert.strictEqual(commentsSvc.setIgnoreSpoilerEnabled(plugin, false), false);
  assert.strictEqual(plugin.settings.bangumiCommentsIgnoreSpoiler, false);
  assert.strictEqual(saves, 2);
  assert.strictEqual(commentsSvc.shouldRevealCommentsByDefault(plugin, watchingItem), false);
  assert.strictEqual(commentsSvc.shouldRevealCommentsByDefault(plugin, finishedItem), true);

  // Static check: UI includes persistent checkbox label "无视剧透" and honest hint
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "subject-comments.js"), "utf8");
  assert.ok(src.includes("无视剧透"), "UI must expose persistent '无视剧透' checkbox");
  assert.ok(src.includes("bm-talk-ignore-spoiler"), "UI must bind dedicated ignore-spoiler style class");
  assert.ok(src.includes("bm-talk-spoiler-hint"), "UI must explain Bangumi comments lack spoiler tags when folded");
});

if (!process.exitCode) {
  console.log(`\nALL v1.1.8 CAPSULE TRIPLE-LOCK & SPOILER TOGGLE TESTS PASSED (${passed} assertions)`);
}
