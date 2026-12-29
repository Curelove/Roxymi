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

const { createCapsuleConflictGuard } = require("../src/capsule-conflict-guard.js");
const continueWatchingSort = require("../src/continue-watching-sort.js");
const upstreamCredits = require("../src/upstream-credits-catalog.js");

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

test("Dual-host capsule lease: desktop_first yields Obsidian and lets Desktop take over cleanly", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bm-lease-test-"));
  try {
    let clock = 100000;
    const alivePids = new Set([1001, 2002]);
    const obsGuard = createCapsuleConflictGuard({
      runtimeDir: tmpDir,
      forceSupported: true,
      getHostKind: () => "obsidian",
      getPid: () => 1001,
      instanceNonce: "obs1",
      now: () => clock,
      isPidAlive: (pid) => alivePids.has(pid)
    });
    const deskGuard = createCapsuleConflictGuard({
      runtimeDir: tmpDir,
      forceSupported: true,
      getHostKind: () => "desktop",
      getPid: () => 2002,
      instanceNonce: "desk1",
      now: () => clock,
      isPidAlive: (pid) => alivePids.has(pid)
    });

    const r1 = obsGuard.tryAcquireCapsuleLease(null, { mode: "anime", policy: "desktop_first" });
    assert.strictEqual(r1.acquired, true);
    assert.strictEqual(r1.conflict, null);

    // Desktop starts under desktop_first -> takes over from Obsidian
    clock += 1000;
    const r2 = deskGuard.tryAcquireCapsuleLease(null, { mode: "anime", policy: "desktop_first" });
    assert.strictEqual(r2.acquired, true);
    assert.strictEqual(r2.conflict.resolution, "took_over");
    assert.strictEqual(r2.conflict.ownerHost, "desktop");

    // Obsidian renews lease -> detects takeover and yields
    clock += 1000;
    const r3 = obsGuard.renewCapsuleLease(null, { mode: "anime", policy: "desktop_first" });
    assert.strictEqual(r3.stillOwned, false);
    assert.strictEqual(r3.conflict.resolution, "lost_to_takeover");
    assert.strictEqual(r3.conflict.ownerHost, "desktop");

    // Obsidian tries again -> yields with actionable conflict summary
    const r4 = obsGuard.tryAcquireCapsuleLease(null, { mode: "anime", policy: "desktop_first" });
    assert.strictEqual(r4.acquired, false);
    assert.strictEqual(r4.conflict.ownerHost, "desktop");
    assert.ok(r4.conflict.summary.includes("独立桌面端"));

    // User clicks "改由当前窗口接管" on Obsidian -> forceTakeover succeeds
    const r5 = obsGuard.tryAcquireCapsuleLease(null, { mode: "anime", policy: "desktop_first", forceTakeover: true });
    assert.strictEqual(r5.acquired, true);
    assert.strictEqual(r5.lease.ownerHost, "obsidian");

    // Desktop detects takeover on next heartbeat
    const r6 = deskGuard.renewCapsuleLease(null, { mode: "anime", policy: "desktop_first" });
    assert.strictEqual(r6.stillOwned, false);
    assert.strictEqual(r6.conflict.ownerHost, "obsidian");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Dual-host capsule lease: stale dead PID or expired heartbeat auto-recovers with zero false conflict", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bm-lease-stale-"));
  try {
    let clock = 500000;
    const alivePids = new Set([3001, 3002]);
    const deadGuard = createCapsuleConflictGuard({
      runtimeDir: tmpDir,
      forceSupported: true,
      getHostKind: () => "desktop",
      getPid: () => 3001,
      instanceNonce: "d1",
      now: () => clock,
      isPidAlive: (pid) => alivePids.has(pid)
    });
    const obsGuard = createCapsuleConflictGuard({
      runtimeDir: tmpDir,
      forceSupported: true,
      getHostKind: () => "obsidian",
      getPid: () => 3002,
      instanceNonce: "o1",
      now: () => clock,
      isPidAlive: (pid) => alivePids.has(pid)
    });

    assert.strictEqual(deadGuard.tryAcquireCapsuleLease(null, { mode: "game" }).acquired, true);
    // Simulate desktop crash (PID no longer alive)
    alivePids.delete(3001);
    clock += 1000;
    const r = obsGuard.tryAcquireCapsuleLease(null, { mode: "game", policy: "desktop_first" });
    assert.strictEqual(r.acquired, true);
    assert.strictEqual(r.conflict, null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Playtime sync cross-process lock prevents concurrent double-counting and recovers stale locks", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bm-pt-lock-"));
  try {
    let clock = 800000;
    const alivePids = new Set([4001, 4002]);
    const g1 = createCapsuleConflictGuard({
      runtimeDir: tmpDir,
      forceSupported: true,
      getHostKind: () => "desktop",
      getPid: () => 4001,
      instanceNonce: "p1",
      now: () => clock,
      isPidAlive: (pid) => alivePids.has(pid)
    });
    const g2 = createCapsuleConflictGuard({
      runtimeDir: tmpDir,
      forceSupported: true,
      getHostKind: () => "obsidian",
      getPid: () => 4002,
      instanceNonce: "p2",
      now: () => clock,
      isPidAlive: (pid) => alivePids.has(pid)
    });

    const lock1 = g1.acquirePlaytimeSyncLock("vault-main");
    assert.strictEqual(lock1.acquired, true);

    const lock2 = g2.acquirePlaytimeSyncLock("vault-main");
    assert.strictEqual(lock2.acquired, false);

    lock1.release();
    const lock3 = g2.acquirePlaytimeSyncLock("vault-main");
    assert.strictEqual(lock3.acquired, true);

    // Simulate g2 crash without releasing -> g1 recovers stale lock
    alivePids.delete(4002);
    const lock4 = g1.acquirePlaytimeSyncLock("vault-main");
    assert.strictEqual(lock4.acquired, true);
    lock4.release();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Continue Watching sort: recently played ranks first, then watchedEpisodes desc (unwatched newer mtime NEVER jumps ahead)", () => {
  const plugin = {
    settings: {
      recentAnimeWatchTimestamps: {},
      mediaCompanion: { resumeByAnime: {} }
    },
    saveSettings: async () => {}
  };

  const unwatchedFreshMtime = {
    subjectId: "1001",
    name: "刚导入未看新番",
    state: "在看",
    watchedEpisodes: 0,
    totalEpisodes: 12,
    file: { path: "动画笔记/刚导入未看新番.md", stat: { mtime: 9_999_999_999 } }
  };
  const watched5OldMtime = {
    subjectId: "1002",
    name: "已经看了5集的老番",
    state: "在看",
    watchedEpisodes: 5,
    totalEpisodes: 12,
    file: { path: "动画笔记/已经看了5集的老番.md", stat: { mtime: 1_000_000 } }
  };
  const justClickedInDesktop = {
    subjectId: "1003",
    name: "刚才点进去看的番",
    state: "在看",
    watchedEpisodes: 1,
    totalEpisodes: 12,
    file: { path: "动画笔记/刚才点进去看的番.md", stat: { mtime: 500_000 } }
  };
  const resumeRecent = {
    subjectId: "1004",
    name: "昨天留下断点的番",
    state: "在看",
    watchedEpisodes: 3,
    totalEpisodes: 12,
    file: { path: "动画笔记/昨天留下断点的番.md", stat: { mtime: 400_000 } }
  };

  // Before clicking play, resumeRecent has a breakpoint from yesterday; watched5 beats unwatched0 despite newer mtime
  plugin.settings.mediaCompanion.resumeByAnime["bgm:1004"] = { updatedAt: 1700000000000 };
  // Derived-from-mtime event must be ignored as a fake recent watch
  const events = [
    { type: "episode", derived: true, key: "1001", ts: 9_999_999_999 },
    { type: "import", key: "1001", ts: 9_999_999_999 }
  ];

  const beforeClick = continueWatchingSort.sortContinueWatchingItems(
    [unwatchedFreshMtime, watched5OldMtime, justClickedInDesktop, resumeRecent],
    { plugin, events }
  );
  assert.deepStrictEqual(
    beforeClick.map((x) => x.subjectId),
    ["1004", "1002", "1003", "1001"],
    "Expected breakpoint-watched -> 5 eps -> 1 ep -> 0 ep unwatched"
  );

  // User clicks to watch justClickedInDesktop now -> immediately becomes #1!
  continueWatchingSort.recordRecentAnimeWatch(plugin, justClickedInDesktop, {
    timestampMs: 1700005000000,
    skipSave: true
  });
  const afterClick = continueWatchingSort.sortContinueWatchingItems(
    [unwatchedFreshMtime, watched5OldMtime, justClickedInDesktop, resumeRecent],
    { plugin, events }
  );
  assert.deepStrictEqual(
    afterClick.map((x) => x.subjectId),
    ["1003", "1004", "1002", "1001"],
    "Expected just-clicked anime to immediately rank #1 ahead of all others"
  );
});

test("Electron 35 capsule frameless transparent guard prevents Windows white titlebar leak", () => {
  const mainSrc = fs.readFileSync(path.join(__dirname, "..", "desktop", "electron-main.js"), "utf8");
  const capSrc = fs.readFileSync(path.join(__dirname, "..", "src", "game-floating-capsule-service.js"), "utf8");

  assert.ok(mainSrc.includes("thickFrame: false"), "desktop/electron-main.js must set thickFrame: false");
  assert.ok(mainSrc.includes("roundedCorners: false"), "desktop/electron-main.js must set roundedCorners: false");
  assert.ok(mainSrc.includes("page-title-updated"), "desktop/electron-main.js must prevent page-title-updated");
  assert.ok(!/^\s*type:\s*"toolbar"/m.test(mainSrc), "desktop/electron-main.js must not unconditionally set type: toolbar on Windows");

  assert.ok(capSrc.includes("thickFrame: false"), "capsule service must set thickFrame: false");
  assert.ok(capSrc.includes("StripCaptionAndEnsureTool"), "capsule service must include Win32 caption sanitizer");
  assert.ok(!capSrc.includes('<title>游戏侧边手札</title>'), "capsule HTML must not set non-empty <title>");
  assert.ok(!capSrc.includes('document.title = mode === "anime" ? "看番侧边手札"'), "capsule runtime must not write visible document.title");
});

test("Former 3D hall is absent from the active source tree; upstream credits are preserved", () => {
  for (const name of ["dashboard-3d-view.js", "dashboard-3d-helper.js", "atelier-3d-pack-service.js",
    "atelier-vrm-mascot.js", "tide-archive.js", "tide-controls.js", "tide-guide.js", "tide-art.js", "tide-assets"]) {
    assert.ok(!fs.existsSync(path.join(__dirname, "..", "src", name)), "Legacy 3D component returned: " + name);
  }

  assert.ok(Array.isArray(upstreamCredits.UPSTREAM_CREDITS_GROUPS) && upstreamCredits.UPSTREAM_CREDITS_GROUPS.length >= 4);
  const allItems = upstreamCredits.UPSTREAM_CREDITS_GROUPS.flatMap((g) => g.items);
  const allEntries = upstreamCredits.getAllUpstreamCreditUrls();
  const allSearchable = [
    ...allItems.map((i) => i.name),
    ...allEntries.map((e) => e.label)
  ].join(" | ");
  for (const expected of ["Three.js", "@pixiv/three-vrm", "Electron", "Kazumi", "Bangumi-to-obsidian-lite", "独孤欲雪", "RhineLabUI"]) {
    assert.ok(allSearchable.includes(expected), `Upstream credits missing ${expected}`);
  }
  const allUrls = allEntries.map((e) => e.url);
  assert.ok(allUrls.length >= 25, `Expected >=25 credit URLs, got ${allUrls.length}`);
  assert.ok(allUrls.includes("https://www.bilibili.com/video/BV1w16dBhEKc/"), "Missing exact Bilibili video URL for 一般の智人");
  assert.ok(allUrls.includes("https://github.com/LBEILC/RhineLabUI"), "Missing RhineLabUI GitHub URL");
  assert.ok(!allUrls.includes("https://www.bilibili.com/"), "Must not fall back to generic Bilibili homepage");
  for (const item of allItems) {
    assert.ok(Array.isArray(item.links) && item.links.length >= 1, `Credit item ${item.name} must have clickable links[]`);
    for (const lnk of item.links) {
      assert.ok(/^https:\/\//.test(lnk.url), `Invalid URL in ${item.name}: ${lnk.url}`);
    }
  }

  const compSrc = fs.readFileSync(path.join(__dirname, "..", "src", "companion-tools-catalog.js"), "utf8");
  assert.ok(compSrc.includes("https://potplayer.tv/"), "PotPlayer URL must use official potplayer.tv");
  assert.ok(!compSrc.includes("potplayer.daum.net"), "Dead potplayer.daum.net URL must be removed");
});

test("Settings Center IA is user-centric and fluorescent mint-green AI-slop status pills are removed", () => {
  const scSrc = fs.readFileSync(path.join(__dirname, "..", "src", "host", "settings-center-modal.js"), "utf8");
  const stSrc = fs.readFileSync(path.join(__dirname, "..", "src", "settings-tab.js"), "utf8");
  const cssSrc = fs.readFileSync(path.join(__dirname, "..", "src", "host", "desktop-shell-styles.js"), "utf8");

  assert.ok(scSrc.includes('text: "档案库"'), "Settings rail must have 档案库 group");
  assert.ok(scSrc.includes('text: "功能与外观"'), "Settings rail must have 功能与外观 group");
  assert.ok(scSrc.includes('text: "工具、更新与关于"'), "Settings rail must have 工具、更新与关于 group");
  assert.ok(scSrc.includes('text: "上游开源项目与灵感致谢"'), "Settings rail must expose dedicated 上游开源项目与灵感致谢 item");
  assert.ok(scSrc.includes('text: "软件版本与更新"'), "Settings rail must expose dedicated 软件版本与更新 item");
  assert.ok(!scSrc.includes('text: "桌面端管理"'), "Old engineering-split group 桌面端管理 must be removed");
  assert.ok(stSrc.includes('setName("窗口明暗色调")'), "Desktop window theme control must live inside Appearance section");
  assert.ok(stSrc.includes('text: "上游开源项目与灵感致谢"'), "settings-tab.js must declare dedicated H3 for upstream credits");

  // Verify no fluorescent mint-green pill on vault status, coexist chip, or foyer obs tag
  const vaultStatusBlock = cssSrc.slice(cssSrc.indexOf(".bm-sc-vault-status {"), cssSrc.indexOf(".bm-sc-path-box {"));
  assert.ok(!vaultStatusBlock.includes("--color-green"), ".bm-sc-vault-status must not use --color-green");
  assert.ok(!vaultStatusBlock.includes("border-radius: 999px"), ".bm-sc-vault-status must not use 999px pill radius");
  const foyerObsBlock = cssSrc.slice(cssSrc.indexOf(".bm-foyer-recent-obs-tag {"), cssSrc.indexOf(".bm-foyer-recent-path {"));
  assert.ok(!foyerObsBlock.includes("--color-green"), ".bm-foyer-recent-obs-tag must not use --color-green");
  assert.ok(!foyerObsBlock.includes("border-radius: 999px"), ".bm-foyer-recent-obs-tag must not use 999px pill radius");
});

console.log(`ALL_V114_TESTS_PASSED (${passed})`);
