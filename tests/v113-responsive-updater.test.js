"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const Module = require("module");

// Mock minimal `obsidian` for Node unit test environment
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "obsidian") {
    return {
      Platform: { isMobile: false, isDesktop: true, isWin: true },
      Notice: function () {},
      Modal: class {},
      Menu: class {},
      Setting: class {},
      Plugin: class {},
      PluginSettingTab: class {},
      ItemView: class {},
      TFile: class {},
      TFolder: class {},
      normalizePath: (p) => String(p || "").replace(/\\/g, "/"),
      setIcon: () => {},
      requestUrl: async () => ({ status: 200, text: "", arrayBuffer: new ArrayBuffer(0) })
    };
  }
  return origLoad.apply(this, arguments);
};

const { computeModeBarPriorityPlan } = require("../src/dashboard-2d-desk.js");
const appUpdater = require("../src/app-updater-service.js");
const desktopUpdater = require("../desktop/desktop-updater-main.js");

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`[PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`[FAIL] ${name}:`, err && err.stack ? err.stack : err);
  }
}

/** Build a minimal uncompressed (Store=0) ZIP buffer in pure JS for security tests */
function makeMinimalZip(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf8");
    const dataBuf = Buffer.isBuffer(e.data) ? e.data : Buffer.from(String(e.data || ""), "utf8");
    const extAttr = e.isSymlink ? (0o120777 << 16) >>> 0 : 0;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(0, 8); // store
    lfh.writeUInt32LE(0, 14);
    lfh.writeUInt32LE(dataBuf.length, 18);
    lfh.writeUInt32LE(dataBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    localParts.push(lfh, nameBuf, dataBuf);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(0x031e, 4); // Unix creator so extAttr mode bits apply
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(0, 10);
    cdh.writeUInt32LE(0, 16);
    cdh.writeUInt32LE(dataBuf.length, 20);
    cdh.writeUInt32LE(dataBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt32LE(extAttr, 38);
    cdh.writeUInt32LE(offset, 42);
    cdParts.push(cdh, nameBuf);

    offset += lfh.length + nameBuf.length + dataBuf.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdBuf, eocd]);
}

async function main() {
  const ordered = ["desk", "catalog", "ratings", "character", "gallery", "voice", "game"];
  // Realistic large-vault widths matching a large local library ("在看 25 · 新更 19", "286", "276", "8", "1", "1", "4")
  const largeMetrics = {
    orderedModes: ordered,
    tabWidthsNormal: { desk: 192, catalog: 132, ratings: 132, character: 120, gallery: 118, voice: 118, game: 118 },
    tabWidthsCompact: { desk: 176, catalog: 118, ratings: 118, character: 106, gallery: 104, voice: 104, game: 104 },
    tabWidthsUltra: { desk: 150, catalog: 96, ratings: 96, character: 86, gallery: 84, voice: 84, game: 84 },
    ribbonFullWidth: 186,
    ribbonShortWidth: 130,
    ribbonIconWidth: 72,
    ribbonSearchOnlyWidth: 34,
    moreTriggerWidth: 80,
    moreTriggerUltraWidth: 54
  };

  await runTest("computeModeBarPriorityPlan guarantees zero-wrap partition across 1920px->300px with 286-item wide badges", () => {
    for (const activeMode of ["desk", "ratings", "game"]) {
      let prev = null;
      for (let w = 1920; w >= 300; w -= 20) {
        const plan = computeModeBarPriorityPlan(w, {
          ...largeMetrics,
          activeMode,
          prevStageRank: prev?.stageRank,
          prevVisibleCount: prev?.visibleModes?.length
        });
        prev = plan;
        // Exact disjoint partition of all 7 halls
        const union = [...plan.visibleModes, ...plan.hiddenModes];
        assert.strictEqual(union.length, 7, `width=${w}: partition length must be 7`);
        assert.strictEqual(new Set(union).size, 7, `width=${w}: partition must have no duplicates`);
        // Active hall ALWAYS visible outside
        assert.ok(plan.visibleModes.includes(activeMode), `width=${w}: activeMode ${activeMode} must stay visible`);
        // Budget fit verification (when > 1 visible tab)
        if (plan.visibleModes.length > 1) {
          const wMap = plan.ultraCompact
            ? largeMetrics.tabWidthsUltra
            : plan.tabDensity === "compact"
            ? largeMetrics.tabWidthsCompact
            : largeMetrics.tabWidthsNormal;
          const gap = plan.tabDensity === "compact" ? 2 : 3;
          const pad = plan.tabDensity === "compact" ? 8 : 10;
          const tabsW =
            plan.visibleModes.reduce((s, m) => s + wMap[m], 0) +
            Math.max(0, plan.visibleModes.length - 1) * gap +
            pad +
            (plan.hasOverflow ? (plan.ultraCompact ? largeMetrics.moreTriggerUltraWidth : largeMetrics.moreTriggerWidth) + gap : 0);
          const ribW =
            plan.ribbonMode === "full"
              ? largeMetrics.ribbonFullWidth
              : plan.ribbonMode === "short"
              ? largeMetrics.ribbonShortWidth
              : plan.hideReorderBtn
              ? largeMetrics.ribbonSearchOnlyWidth
              : largeMetrics.ribbonIconWidth;
          assert.ok(tabsW + 8 + ribW <= w, `width=${w} active=${activeMode}: computed ${tabsW + 8 + ribW}px overflows ${w}px`);
        }
      }
    }
  });

  await runTest("computeModeBarPriorityPlan respects reorder mode and hysteresis anti-jitter", () => {
    const reorderPlan = computeModeBarPriorityPlan(360, { ...largeMetrics, activeMode: "desk", isReordering: true });
    assert.strictEqual(reorderPlan.stage, "reorder");
    assert.strictEqual(reorderPlan.visibleModes.length, 7);
    assert.strictEqual(reorderPlan.hiddenModes.length, 0);

    // Hysteresis check near stage 0/1 boundary
    const pNarrow = computeModeBarPriorityPlan(1140, { ...largeMetrics, activeMode: "desk" });
    const pEdge = computeModeBarPriorityPlan(1144, {
      ...largeMetrics,
      activeMode: "desk",
      prevStageRank: pNarrow.stageRank,
      prevVisibleCount: pNarrow.visibleModes.length,
      hysteresisPx: 10
    });
    assert.strictEqual(pEdge.stageRank, pNarrow.stageRank, "hysteresis should prevent +/-4px stage oscillation");
  });

  await runTest("Updater trusted domain whitelist rejects http, credentials, and foreign hosts", () => {
    assert.strictEqual(appUpdater.isTrustedReleaseUrl("https://github.com/Curelove/Roxymi/releases/download/1.2.0/main.js"), true);
    assert.strictEqual(appUpdater.isTrustedReleaseUrl("https://objects.githubusercontent.com/github-production-release-asset/foo"), true);
    assert.strictEqual(appUpdater.isTrustedReleaseUrl("https://release-assets.githubusercontent.com/foo"), true);
    assert.strictEqual(appUpdater.isTrustedReleaseUrl("https://api.github.com/repos/Curelove/Roxymi/releases/latest", { allowApi: true }), true);
    assert.strictEqual(appUpdater.isTrustedReleaseUrl("http://github.com/Curelove/Roxymi/releases/download/1.2.0/main.js"), false);
    assert.strictEqual(appUpdater.isTrustedReleaseUrl("https://github.com/OtherUser/bangumi-manager/releases/download/1.2.0/main.js"), false);
    assert.strictEqual(appUpdater.isTrustedReleaseUrl("https://evil.example.com/main.js"), false);
    assert.strictEqual(appUpdater.isTrustedReleaseUrl("https://user:pass@github.com/Curelove/Roxymi/releases/latest"), false);
    assert.strictEqual(desktopUpdater.isTrustedReleaseUrl("https://evil.example.com/x.zip"), false);
  });

  await runTest("compareSemver handles v-prefix, multi-digit minor/patch, and prereleases", () => {
    assert.strictEqual(appUpdater.compareSemver("v1.2.0", "1.1.2"), 1);
    assert.strictEqual(appUpdater.compareSemver("1.10.0", "1.2.9"), 1);
    assert.strictEqual(appUpdater.compareSemver("1.1.2", "v1.1.2"), 0);
    assert.strictEqual(appUpdater.compareSemver("1.2.0-beta.1", "1.2.0"), -1);
    assert.strictEqual(appUpdater.compareSemver("1.1.1", "1.1.2"), -1);
  });

  await runTest("checkLatestRelease falls back cleanly from API 403 rate-limit to releases.atom + expanded_assets", async () => {
    const mockFetch = async (url) => {
      if (url.includes("api.github.com")) {
        return { status: 403, text: "API rate limit exceeded", buffer: Buffer.from("") };
      }
      if (url.endsWith("releases.atom")) {
        const xml = `<?xml version="1.0"?><feed><entry><title>洛琪米 1.2.0</title><link href="https://github.com/Curelove/Roxymi/releases/tag/1.2.0"/><updated>2026-12-09T08:00:00Z</updated><content>&lt;p&gt;支持独立桌面版&lt;/p&gt;</content></entry></feed>`;
        return { status: 200, text: xml, buffer: Buffer.from(xml) };
      }
      if (url.includes("expanded_assets/1.2.0")) {
        const html = `<a href="/Curelove/Roxymi/releases/download/1.2.0/main.js">main.js</a><a href="/Curelove/Roxymi/releases/download/1.2.0/manifest.json">manifest.json</a><a href="/Curelove/Roxymi/releases/download/1.2.0/SHA256SUMS.txt">SHA256SUMS.txt</a><a href="/Curelove/Roxymi/releases/download/1.2.0/Bangumi-Manager-Setup-1.2.0-win-x64.exe">setup</a>`;
        return { status: 200, text: html, buffer: Buffer.from(html) };
      }
      return { status: 404, text: "", buffer: Buffer.from("") };
    };

    const res = await appUpdater.checkLatestRelease({ currentVersion: "1.1.2", httpFetch: mockFetch });
    assert.strictEqual(res.source, "atom");
    assert.strictEqual(res.version, "1.2.0");
    assert.strictEqual(res.hasUpdate, true);
    assert.strictEqual(res.assets.length, 4);
    assert.strictEqual(appUpdater.selectDesktopUpdateAsset(res.assets, "installed").mode, "installer");
  });

  await runTest("performObsidianPluginUpdate enforces SHA-256 rejection, git dev guard, backup & 100% data.json preservation", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bm-upd-test-"));
    try {
      const pluginDir = path.join(tmp, ".obsidian", "plugins", "bangumi-manager");
      fs.mkdirSync(pluginDir, { recursive: true });
      const origMain = "/* old main v1.1.2 */";
      const origMan = JSON.stringify({ id: "bangumi-manager", version: "1.1.2" });
      const origData = JSON.stringify({ bangumiUserId: "890645", customSecret: "keep-me-intact" });
      fs.writeFileSync(path.join(pluginDir, "main.js"), origMain, "utf8");
      fs.writeFileSync(path.join(pluginDir, "manifest.json"), origMan, "utf8");
      fs.writeFileSync(path.join(pluginDir, "data.json"), origData, "utf8");

      const newMainBuf = Buffer.from("/* upgraded main v1.2.0 payload */", "utf8");
      const newManBuf = Buffer.from(JSON.stringify({ id: "bangumi-manager", version: "1.2.0" }), "utf8");
      const mainHash = crypto.createHash("sha256").update(newMainBuf).digest("hex");
      const manHash = crypto.createHash("sha256").update(newManBuf).digest("hex");

      const baseRel = {
        tagName: "1.2.0",
        version: "1.2.0",
        htmlUrl: "https://github.com/Curelove/Roxymi/releases/tag/1.2.0",
        assets: [
          { name: "main.js", browser_download_url: "https://github.com/Curelove/Roxymi/releases/download/1.2.0/main.js" },
          { name: "manifest.json", browser_download_url: "https://github.com/Curelove/Roxymi/releases/download/1.2.0/manifest.json" },
          { name: "SHA256SUMS.txt", browser_download_url: "https://github.com/Curelove/Roxymi/releases/download/1.2.0/SHA256SUMS.txt" }
        ]
      };

      // Case 1: Bad SHA-256 must abort without touching local files
      await assert.rejects(
        () =>
          appUpdater.performObsidianPluginUpdate({
            pluginDir,
            pluginId: "bangumi-manager",
            currentVersion: "1.1.2",
            releaseInfo: baseRel,
            allowSmallTestPayload: true,
            httpFetch: async (url) => {
              if (url.endsWith("SHA256SUMS.txt")) return { status: 200, text: `${"0".repeat(64)}  main.js\n${manHash}  manifest.json`, buffer: Buffer.from("") };
              if (url.endsWith("manifest.json")) return { status: 200, text: newManBuf.toString(), buffer: newManBuf };
              return { status: 200, text: newMainBuf.toString(), buffer: newMainBuf };
            }
          }),
        /SHA-256/
      );
      assert.strictEqual(fs.readFileSync(path.join(pluginDir, "main.js"), "utf8"), origMain);
      assert.strictEqual(fs.readFileSync(path.join(pluginDir, "data.json"), "utf8"), origData);

      // Case 2: Valid SHA-256 succeeds, backs up old files, leaves data.json byte-identical
      const okRes = await appUpdater.performObsidianPluginUpdate({
        pluginDir,
        pluginId: "bangumi-manager",
        currentVersion: "1.1.2",
        releaseInfo: baseRel,
        allowSmallTestPayload: true,
        httpFetch: async (url) => {
          if (url.endsWith("SHA256SUMS.txt")) return { status: 200, text: `${mainHash}  main.js\n${manHash}  manifest.json`, buffer: Buffer.from("") };
          if (url.endsWith("manifest.json")) return { status: 200, text: newManBuf.toString(), buffer: newManBuf };
          return { status: 200, text: newMainBuf.toString(), buffer: newMainBuf };
        }
      });
      assert.strictEqual(okRes.ok, true);
      assert.strictEqual(okRes.toVersion, "1.2.0");
      assert.strictEqual(okRes.verifiedBySha256, true);
      assert.strictEqual(fs.readFileSync(path.join(pluginDir, "main.js"), "utf8"), newMainBuf.toString());
      assert.strictEqual(fs.readFileSync(path.join(pluginDir, "data.json"), "utf8"), origData);
      assert.strictEqual(fs.readFileSync(path.join(okRes.backupDir, "main.js"), "utf8"), origMain);

      // Case 3: Git source repo guard must block overwrite
      const fakeRepo = path.join(tmp, "git-repo");
      fs.mkdirSync(path.join(fakeRepo, ".git"), { recursive: true });
      fs.mkdirSync(path.join(fakeRepo, "src"), { recursive: true });
      fs.writeFileSync(path.join(fakeRepo, "src", "main.js"), "dev", "utf8");
      await assert.rejects(
        () =>
          appUpdater.performObsidianPluginUpdate({
            pluginDir: fakeRepo,
            pluginId: "bangumi-manager",
            currentVersion: "1.1.2",
            releaseInfo: baseRel,
            allowSmallTestPayload: true
          }),
        /Git 源码开发目录/
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  await runTest("desktopUpdater safeExtractZipBufferSync extracts safe ZIP and blocks traversal/symlinks", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bm-zip-sec-"));
    try {
      const goodZip = makeMinimalZip([
        { name: "Bangumi-Manager-win-x64/resources/app/package.json", data: '{"name":"bangumi-manager-desktop"}' }
      ]);
      const outGood = path.join(tmp, "good");
      const res = desktopUpdater.safeExtractZipBufferSync(goodZip, outGood);
      assert.strictEqual(res.extractedFiles, 1);
      assert.ok(fs.existsSync(path.join(outGood, "Bangumi-Manager-win-x64", "resources", "app", "package.json")));

      const evilTraversal = makeMinimalZip([{ name: "../escaped.txt", data: "pwned" }]);
      assert.throws(() => desktopUpdater.safeExtractZipBufferSync(evilTraversal, path.join(tmp, "bad1")), /路径穿越/);

      const evilSymlink = makeMinimalZip([{ name: "link.txt", data: "/etc/passwd", isSymlink: true }]);
      assert.throws(() => desktopUpdater.safeExtractZipBufferSync(evilSymlink, path.join(tmp, "bad2")), /符号链接/);

      // Install env detection
      const fakeInstalled = path.join(tmp, "installed-dir");
      fs.mkdirSync(fakeInstalled, { recursive: true });
      fs.writeFileSync(path.join(fakeInstalled, "Uninstall Bangumi Manager.exe"), "stub");
      const envInst = desktopUpdater.detectDesktopInstallEnv(path.join(fakeInstalled, "resources", "app"), path.join(fakeInstalled, "Bangumi-Manager.exe"));
      assert.strictEqual(envInst.installKind, "installed");
      assert.strictEqual(envInst.canSelfUpdate, true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
