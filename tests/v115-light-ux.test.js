"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const Module = require("module");

const mockObsidian = {
  Platform: { isMobile: false, isDesktop: true, isDesktopApp: true, isIosApp: false, isAndroidApp: false },
  Notice: function MockNotice() {},
  Menu: function MockMenu() {},
  Setting: function MockSetting() {},
  Modal: function MockModal() {},
  normalizePath: (p) => String(p || "").replace(/\\/g, "/"),
  requestUrl: async () => ({ status: 404, json: null, text: "" })
};

const origLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === "obsidian") return mockObsidian;
  return origLoad.call(this, request, parent, isMain);
};

const instantRouter = require("../src/instant-watch-router-service.js");
const syncSvc = require("../src/bangumi-sync-service.js");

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
  /* ---- 1. 可编辑 B 站搜索词编码与隐私边界 ---- */
  await runTest("buildBilibiliSearchUrl & getInitialBilibiliSearchKeyword support edited keywords cleanly", () => {
    assert.strictEqual(
      instantRouter.getInitialBilibiliSearchKeyword({
        name: "  青之箱 第二季  ",
        japaneseName: "アオのハコ Season 2",
        file: { path: "vault/secret/青之箱.md" }
      }),
      "青之箱 第二季"
    );
    assert.strictEqual(
      instantRouter.getInitialBilibiliSearchKeyword({ name: "  ", japaneseName: "アオのハコ" }),
      "アオのハコ"
    );
    assert.strictEqual(instantRouter.getInitialBilibiliSearchKeyword({ file: { path: "secret.md" } }), "");

    // User edits out "第二季" -> encodes only the edited keyword
    const editedUrl = instantRouter.buildBilibiliSearchUrl("  青之箱  ");
    assert.strictEqual(editedUrl, "https://search.bilibili.com/all?keyword=" + encodeURIComponent("青之箱"));
    assert.deepStrictEqual([...new URL(editedUrl).searchParams], [["keyword", "青之箱"]]);

    // Empty / whitespace / non-string / invalid UTF-16 returns ""
    for (const bad of ["", "   ", null, undefined, 123, "\ud800"]) {
      assert.strictEqual(instantRouter.buildBilibiliSearchUrl(bad), "");
    }

    // Legacy getBilibiliSearchUrl stays 100% compatible
    assert.strictEqual(
      instantRouter.getBilibiliSearchUrl({ name: "青之箱 第二季", filePath: "vault/private.md" }),
      "https://search.bilibili.com/all?keyword=" + encodeURIComponent("青之箱 第二季")
    );
  });

  /* ---- 2. Bangumi 评分回推状态提示四态文案 ---- */
  await runTest("getBangumiScoreSyncHint reports exact 4 states (auto / manual / no_token / no_subject)", () => {
    const pluginNoToken = { settings: { bangumiSync: { accessToken: "", autoPushOnEdit: false } } };
    const pluginManual = { settings: { bangumiSync: { accessToken: "pat_valid_token_001", verifiedUser:{id:93}, autoPushOnEdit: false } } };
    const pluginAuto = { settings: { bangumiSync: { accessToken: "pat_valid_token_001", verifiedUser:{id:93}, autoPushOnEdit: true } } };

    const noSubject = syncSvc.getBangumiScoreSyncHint(pluginAuto, { name: "自建番", subjectId: "" });
    assert.strictEqual(noSubject.mode, "no_subject");
    assert.strictEqual(noSubject.autoPushOnEdit, false);

    const noToken = syncSvc.getBangumiScoreSyncHint(pluginNoToken, { name: "青之箱", subjectId: "512345" });
    assert.strictEqual(noToken.mode, "no_token");
    assert.strictEqual(noToken.hasToken, false);

    const manual = syncSvc.getBangumiScoreSyncHint(pluginManual, { name: "青之箱", subjectId: "512345" });
    assert.strictEqual(manual.mode, "manual");
    assert.strictEqual(manual.autoPushOnEdit, false);
    assert.ok(manual.shortHint.includes("推至 Bangumi") && manual.shortHint.includes("自动写回"));

    const auto = syncSvc.getBangumiScoreSyncHint(pluginAuto, { name: "青之箱", subjectId: "512345" });
    assert.strictEqual(auto.mode, "auto");
    assert.strictEqual(auto.autoPushOnEdit, true);
    assert.ok(auto.shortHint.includes("自动写回 Bangumi"));
  });

  /* ---- 3. 评分写入与自动回推队列（含小数取整、清除评分 rate:0、404 建档保留原状态） ---- */
  await runTest("enqueueBangumiAutoPush + flushBangumiPendingQueue handles integer/decimal/clear scores and preserves state on 404 fallback", async () => {
    const fakePlugin = {
      settings: {
        bangumiSync: {
          accessToken: "pat_valid_token_002", verifiedUser:{id:93},
          autoPushOnEdit: true,
          pendingQueue: []
        }
      },
      saveSettings: async () => {}
    };

    assert.strictEqual((await syncSvc.verifyBangumiAccessToken(fakePlugin,undefined,{
      requestFn:async()=>({status:200,json:{id:93,username:"mock"}})
    })).ok,true);
    // 1) Decimal score 8.5 on a "已看" anime hitting 404 on PATCH -> POST fallback must preserve type=2 ("已看"), NOT type=3!
    const enq1 = syncSvc.enqueueBangumiAutoPush(
      fakePlugin,
      { subjectId: "400602", name: "葬送的芙莉莲", state: "已看" },
      { score: 8.5 }
    );
    assert.strictEqual(enq1, true);
    if (fakePlugin._bmSyncFlushTimer) {
      clearTimeout(fakePlugin._bmSyncFlushTimer);
      fakePlugin._bmSyncFlushTimer = null;
    }

    const calls = [];
    const mockReq404Fallback = async (req) => {
      calls.push({ method: req.method, url: req.url, body: req.body ? JSON.parse(req.body) : null });
      if (req.method === "PATCH") return { status: 404, text: "", json: null };
      return { status: 202, text: "", json: null };
    };

    const res1 = await syncSvc.flushBangumiPendingQueue(fakePlugin, {
      requestFn: mockReq404Fallback,
      silentNotice: true
    });
    assert.strictEqual(res1.pushed, 1);
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(calls[0].method, "PATCH");
    assert.strictEqual(calls[0].body.rate, 9, "8.5 must round to integer 9 for Bangumi v0 API");
    assert.strictEqual(calls[1].method, "POST");
    assert.strictEqual(calls[1].body.type, 2, "404 POST fallback must preserve local anime state '已看' (type=2)");
    assert.strictEqual(calls[1].body.rate, 9);

    // 2) Clearing score (score: null) must send rate: 0 to Bangumi
    calls.length = 0;
    const enq2 = syncSvc.enqueueBangumiAutoPush(
      fakePlugin,
      { subjectId: "400602", name: "葬送的芙莉莲", state: "已看" },
      { score: null }
    );
    assert.strictEqual(enq2, true);
    if (fakePlugin._bmSyncFlushTimer) {
      clearTimeout(fakePlugin._bmSyncFlushTimer);
      fakePlugin._bmSyncFlushTimer = null;
    }
    const res2 = await syncSvc.flushBangumiPendingQueue(fakePlugin, {
      requestFn: async (req) => {
        calls.push({ method: req.method, body: req.body ? JSON.parse(req.body) : null });
        return { status: 204, text: "", json: null };
      },
      silentNotice: true
    });
    assert.strictEqual(res2.pushed, 1);
    assert.strictEqual(calls[0].body.rate, 0, "Clearing score must send rate: 0");

    // 3) When autoPushOnEdit is false, enqueueBangumiAutoPush must return false and leave queue empty
    fakePlugin.settings.bangumiSync.autoPushOnEdit = false;
    const enqOff = syncSvc.enqueueBangumiAutoPush(
      fakePlugin,
      { subjectId: "400602", name: "葬送的芙莉莲", state: "已看" },
      { score: 10 }
    );
    assert.strictEqual(enqOff, false);
    assert.strictEqual(fakePlugin.settings.bangumiSync.pendingQueue.length, 0);
  });

  /* ---- 4. 静态架构守卫：三项轻体验优化契约 ---- */
  await runTest("Static source guards: editable Bili bar, stage/review rating entries, and slimmed review header", () => {
    const watchSrc = fs.readFileSync(path.resolve(__dirname, "..", "src", "instant-watch-router-service.js"), "utf8");
    assert.ok(watchSrc.includes("bm11-wd-bili-bar") && watchSrc.includes("bm11-wd-bili-input"), "watch drawer must render editable Bilibili search input bar");
    assert.ok(watchSrc.includes("!e.isComposing"), "Enter submit must guard IME composition");

    const stageSrc = fs.readFileSync(path.resolve(__dirname, "..", "src", "v07-anime-stage.js"), "utf8");
    assert.ok(!stageSrc.includes("buildRatingSection") && !stageSrc.includes("is-inline-menu"), "more menu must not embed an integer grid");
    assert.ok(stageSrc.includes("button.bm7-hero-myscore") && stageSrc.includes("openRatingPopover(myBadge"),"cover must open the shared editor");
    const panel = fs.readFileSync(path.resolve(__dirname,"../src/personal-score-panel.js"),"utf8");
    assert.ok(panel.includes("bm-rate-sync-note") && panel.includes("getBangumiScoreSyncHint"),"editor must show actual sync status");

    const adapterSrc = fs.readFileSync(path.resolve(__dirname, "..", "src", "v07-adapters.js"), "utf8");
    assert.ok(adapterSrc.includes("getScoreSyncHint:") && adapterSrc.includes("openPersonalScorePanel"), "v07-adapters must expose getScoreSyncHint and open the shared score editor");

    const reviewSrc = fs.readFileSync(path.resolve(__dirname, "..", "src", "review-studio-service.js"), "utf8");
    assert.ok(!reviewSrc.includes("is-local-ready"), "Review Studio header must no longer render the 2-line is-local-ready chip");
    assert.ok(!reviewSrc.includes("text: `空降播放器："), "Review Studio header must no longer render the standalone player chip");
    assert.ok(reviewSrc.includes('data-review-action": "quick-rate"') && reviewSrc.includes("curator-rs-rate-btn"), "Review Studio header must include the quick rating trigger");
    assert.ok(reviewSrc.includes("v07Core.closeAllPopovers(this.contentEl.ownerDocument)") && panel.includes("keymap.popScope(scope)"), "Review Studio modal onClose must close any open rating popover");

    const mainSrc = fs.readFileSync(path.resolve(__dirname, "..", "src", "main.js"), "utf8");
    assert.ok(mainSrc.includes("parsedScoreNum <= 0") && mainSrc.includes("Math.min(10, Math.round(parsedScoreNum * 10) / 10)"), "quickUpdateAnimeNote must validate score bounds (0/negative -> clear, clamp <= 10)");
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
