"use strict";

const assert = require("assert");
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

const continueWatchingSort = require("../src/continue-watching-sort.js");
const v07Adapters = require("../src/v07-adapters.js");
const v07Core = require("../src/v07-core.js");
const v07History = require("../src/v07-history.js");
const activitySvc = require("../src/anime-activity-and-random-service.js");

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

test("Background mtime bump on active vault NEVER fabricates 'today' feed events or '刚刚' hero timestamp", () => {
  const now = new Date("2026-12-24T17:33:21+08:00").getTime();
  const realWatchTs = new Date("2026-12-21T14:08:20+08:00").getTime();
  const realScoreTs = new Date("2026-12-22T14:05:07+08:00").getTime();
  const bgLocalCheckMtime = new Date("2026-12-24T17:24:00+08:00").getTime();
  const bgRatingSyncMtime = new Date("2026-12-24T17:25:49+08:00").getTime();

  const blueBox = {
    subjectId: "546722",
    name: "青之箱 第二季",
    state: "在看",
    watchedEpisodes: 6,
    totalEpisodes: 12,
    personalScore: 6,
    recordDate: "20260930",
    file: { path: "馆藏/青之箱 第二季.md", stat: { mtime: bgLocalCheckMtime } }
  };
  const untouchedCompleted = {
    subjectId: "467410",
    name: "欢迎来到日本，精灵小姐。",
    state: "已看",
    watchedEpisodes: 12,
    totalEpisodes: 12,
    personalScore: 7,
    recordDate: "20250401",
    file: { path: "馆藏/欢迎来到日本，精灵小姐。.md", stat: { mtime: bgRatingSyncMtime } }
  };
  const untouchedWatching = {
    subjectId: "510001",
    name: "FX战士久留美",
    state: "在看",
    watchedEpisodes: 3,
    totalEpisodes: 12,
    recordDate: "20260815",
    file: { path: "馆藏/FX战士久留美.md", stat: { mtime: bgRatingSyncMtime } }
  };

  const plugin = {
    settings: {
      animeActivityLog: [
        {
          id: "act_score",
          type: "score",
          animeName: "青之箱 第二季",
          filePath: "馆藏/青之箱 第二季.md",
          score: 6,
          status: "在看",
          detail: "个人评分更新为 6 分",
          timestamp: realScoreTs
        },
        {
          id: "act_ep",
          type: "episode",
          animeName: "青之箱 第二季",
          filePath: "馆藏/青之箱 第二季.md",
          episode: 6,
          status: "在看",
          detail: "看到第 6 集",
          timestamp: realWatchTs
        },
        {
          id: "act_rss_v2",
          type: "download",
          animeName: "青之箱 第二季",
          filePath: "馆藏/青之箱 第二季.md",
          episode: 9,
          detail: "自动洗版：第 9 集",
          timestamp: now - 30000
        }
      ],
      recentAnimeWatchTimestamps: {},
      animeCompanion: { resumePositions: {} }
    }
  };

  const events = v07Adapters.buildWatchHistoryEvents(plugin, [blueBox, untouchedCompleted, untouchedWatching]);

  // 1) Must ONLY contain the 2 real user events (score on 12/22, episode on 12/21)
  //    NO fake 12/24 17:24 episode event, NO fake download->episode event, NO rating-sync derived events!
  assert.strictEqual(events.length, 2, `Expected 2 real events, got ${events.length}: ${JSON.stringify(events)}`);
  assert.ok(events.every((e) => !e.derived), "Must not leak mtime-derived events when real log exists");
  assert.ok(events.every((e) => e.ts < bgLocalCheckMtime), "No background mtime/download timestamp may leak into feed");

  // 2) Hero last user activity for 青之箱 第二季 must be 12/22 14:05 (2 天前), NOT 12/24 17:24 (刚刚)!
  const realMap = continueWatchingSort.buildRealActivityEventMap(events);
  const blueBoxAct = continueWatchingSort.getLastUserActivityInfo(plugin, blueBox, realMap);
  assert.strictEqual(blueBoxAct.ts, realScoreTs, "Expected exact last real activity timestamp (12/22 score)");
  assert.strictEqual(v07Core.formatRelative(new Date(blueBoxAct.ts), new Date(now)), "2 天前");

  // 3) Legacy anime never in animeActivityLog must fall back honestly to recordDate, NOT bgRatingSyncMtime!
  const legacyAct = continueWatchingSort.getLastUserActivityInfo(plugin, untouchedWatching, realMap);
  assert.strictEqual(legacyAct.kind, "record_date");
  assert.strictEqual(v07Core.formatShortDate(new Date(legacyAct.ts)), "2026/8/15");
  assert.notStrictEqual(legacyAct.ts, bgRatingSyncMtime);

  // 4) Legacy merged feed helper must also exclude background download logs and mtime synthesis
  const merged = activitySvc.buildMergedAnimeActivityFeed(plugin, [blueBox, untouchedCompleted, untouchedWatching]);
  assert.strictEqual(merged.length, 2, `Expected merged feed to contain only 2 real entries, got ${merged.length}`);
  assert.ok(merged.every((e) => e.type !== "download" && !e.synthetic));
});

test("Brand-new vault with empty animeActivityLog suppresses clustered batch rating-sync mtime writes", () => {
  const syncTs = new Date("2026-12-24T17:25:49+08:00").getTime();
  const genuineOldMtime = new Date("2026-12-10T21:15:00+08:00").getTime();

  const items = [
    { subjectId: "1", name: "批量刷分A", state: "已看", watchedEpisodes: 12, file: { path: "a.md", stat: { mtime: syncTs } } },
    { subjectId: "2", name: "批量刷分B", state: "已看", watchedEpisodes: 12, file: { path: "b.md", stat: { mtime: syncTs + 1200 } } },
    { subjectId: "3", name: "批量刷分C", state: "在看", watchedEpisodes: 4, file: { path: "c.md", stat: { mtime: syncTs + 2400 } } },
    { subjectId: "4", name: "独立改动D", state: "在看", watchedEpisodes: 5, file: { path: "d.md", stat: { mtime: genuineOldMtime } } }
  ];
  const plugin = {
    settings: {
      animeActivityLog: [],
      recentAnimeWatchTimestamps: {},
      animeCompanion: { resumePositions: {} },
      lastRatingMonitorAt: syncTs
    }
  };

  const events = v07Adapters.buildWatchHistoryEvents(plugin, items);
  const titles = events.map((e) => e.title);
  assert.ok(!titles.includes("批量刷分A"), "Batch mtime cluster A must be suppressed");
  assert.ok(!titles.includes("批量刷分B"), "Batch mtime cluster B must be suppressed");
  assert.ok(!titles.includes("批量刷分C"), "Batch mtime cluster C must be suppressed");
  assert.ok(titles.includes("独立改动D"), "Isolated historical item on brand-new vault should still appear");
});

test("Real playback breakpoints in animeCompanion.resumePositions and recentAnimeWatchTimestamps are honored", () => {
  const breakpointTs = new Date("2026-12-24T16:10:00+08:00").getTime();
  const itemA = {
    subjectId: "9001",
    name: "断点播放测试番",
    state: "在看",
    watchedEpisodes: 2,
    totalEpisodes: 12,
    recordDate: "20261001",
    file: { path: "馆藏/断点播放测试番.md", stat: { mtime: breakpointTs + 3600000 } }
  };
  const itemB = {
    subjectId: "9002",
    name: "高集数无最近播放番",
    state: "在看",
    watchedEpisodes: 8,
    totalEpisodes: 12,
    recordDate: "20261001",
    file: { path: "馆藏/高集数无最近播放番.md", stat: { mtime: breakpointTs + 7200000 } }
  };
  const plugin = {
    settings: {
      recentAnimeWatchTimestamps: {},
      animeCompanion: {
        resumePositions: {
          "bgm:9001::ep::3": {
            animeKey: "bgm:9001",
            animeName: "断点播放测试番",
            episode: 3,
            positionSec: 640,
            durationSec: 1420,
            updatedAtMs: breakpointTs
          }
        }
      }
    }
  };

  const watchTs = continueWatchingSort.getRecentWatchTimestamp(plugin, itemA);
  assert.strictEqual(watchTs, breakpointTs, "getRecentWatchTimestamp must read animeCompanion.resumePositions");

  const actInfo = continueWatchingSort.getLastUserActivityInfo(plugin, itemA, []);
  assert.strictEqual(actInfo.ts, breakpointTs);
  assert.strictEqual(actInfo.kind, "play");

  const sorted = continueWatchingSort.sortContinueWatchingItems([itemB, itemA], { plugin, events: [] });
  assert.strictEqual(sorted[0].subjectId, "9001", "Anime with live companion breakpoint must rank first");
});

test("Explicit dated reviews inside notes are preserved even when mtime-derived events are suppressed", () => {
  const item = {
    subjectId: "7001",
    name: "手札测试番",
    state: "在看",
    watchedEpisodes: 4,
    reviews: [
      { id: "r1", date: "2026-12-20", text: "第四集演出太稳了" }
    ],
    file: { path: "馆藏/手札测试番.md", stat: { mtime: Date.now() } }
  };
  const derivedOnlyReviews = v07History.deriveAnimeEventsFromItems([item], null, { includeMtimeDerived: false });
  assert.strictEqual(derivedOnlyReviews.length, 1);
  assert.strictEqual(derivedOnlyReviews[0].type, "review");
  assert.ok(!derivedOnlyReviews[0].derived);
});

test("parseRecordDateMs parses compact YYYYMMDD, hyphenated dates, and rejects invalid dates", () => {
  const ts1 = continueWatchingSort.parseRecordDateMs("20260930");
  assert.strictEqual(v07Core.formatShortDate(new Date(ts1)), "2026/9/30");
  const ts2 = continueWatchingSort.parseRecordDateMs("2026-12-05");
  assert.strictEqual(v07Core.formatShortDate(new Date(ts2)), "2026/12/5");
  assert.strictEqual(continueWatchingSort.parseRecordDateMs("20260230"), 0);
  assert.strictEqual(continueWatchingSort.parseRecordDateMs(""), 0);
});

test("refreshLiveRelativeTimes updates relative time DOM nodes in-place without staying frozen at '刚刚'", () => {
  const baseTs = new Date("2026-12-24T17:24:00+08:00").getTime();

  // Lightweight mock DOM node implementing getAttribute/textContent
  const makeMockNode = (ts, prefix, suffix) => {
    const attrs = {
      "data-bm7-rel-ts": String(ts),
      "data-bm7-rel-prefix": prefix,
      "data-bm7-rel-suffix": suffix
    };
    return {
      textContent: `${prefix}刚刚${suffix}`,
      getAttribute: (k) => (k in attrs ? attrs[k] : null)
    };
  };

  const heroNode = makeMockNode(baseTs, "上次更新 ", "");
  const liveNode = makeMockNode(baseTs, "", "更新");
  const mockRoot = {
    querySelectorAll: (sel) => (sel === "[data-bm7-rel-ts]" ? [heroNode, liveNode] : [])
  };

  // 9 minutes later (matching screenshot 17:24 -> 17:33)
  const nineMinLater = new Date("2026-12-24T17:33:21+08:00");
  const changed1 = v07Core.refreshLiveRelativeTimes(nineMinLater, mockRoot);
  assert.strictEqual(changed1, 2);
  assert.strictEqual(heroNode.textContent, "上次更新 9 分钟前");
  assert.strictEqual(liveNode.textContent, "9 分钟前更新");

  // 2 days later
  const twoDaysLater = new Date("2026-12-26T18:00:00+08:00");
  const changed2 = v07Core.refreshLiveRelativeTimes(twoDaysLater, mockRoot);
  assert.strictEqual(changed2, 2);
  assert.strictEqual(heroNode.textContent, "上次更新 2 天前");
  assert.strictEqual(liveNode.textContent, "2 天前更新");

  // Idempotent when called again at same timestamp
  const changed3 = v07Core.refreshLiveRelativeTimes(twoDaysLater, mockRoot);
  assert.strictEqual(changed3, 0);
});

if (!process.exitCode) {
  console.log(`\nALL v1.1.7 TIMESTAMP INTEGRITY TESTS PASSED (${passed} assertions)`);
}
