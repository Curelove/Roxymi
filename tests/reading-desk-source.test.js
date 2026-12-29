"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const Module = require("node:module");
const { getShelf } = require("../src/reading-desk-source.js");
const { buildSamplePreviewItems } = require("../src/onboarding-sample-service.js");

test("shelf reads local covers, real activity and personal scores without triggering play, sync, or a note write", async () => {
  const file = { path: "动画笔记/相遇.md", stat: { mtime: 9999999 } };
  const anime = { file, cover: "海报.png", japaneseName: "出会い", name: "相遇", state: "在看",
    watchedEpisodes: 4, totalEpisodes: "12", year: 2023, personalScore: 8.6, bangumiScore: 7,
    tags: "bangumi，奇幻, 奇幻,校园" };
  let requested = false;
  const plugin = {
    settings: { animeActivityLog: [
      { filePath: file.path, type: "episode", timestamp: 100 },
      { filePath: file.path, type: "sync", timestamp: 900 }
    ] },
    collectDashboardItems: async opts => {
      assert.equal(opts.skipTagHydration, true);
      return [anime, { ...anime, file: {path: "b.md"}, cover: "丢失.png", state: "已看", personalScoreCleared: true },
        { ...anime, file: {path: "c.md"}, cover: "vault.png", watchedEpisodes: 12, personalScore: null }];
    },
    getCoverResourceUrl: (cover,path) => {
      if (cover === "丢失.png") throw new Error("bad path");
      return path === file.path ? "bm-vault://local/cover.png" : "app://obsidian-vault/cover.png";
    },
    app: { workspace: { getLeaf: () => ({ openFile: f => { assert.equal(f,file); requested = true; } }) } }
  };
  const [a,b,c] = await getShelf(plugin);
  assert.equal(requested, false);
  assert.deepEqual([a.id,a.original,a.progress,a.total,a.status,a.score,a.updated,a.year],
    [file.path,"出会い",4,12,"在看",8.6,100,"2023"]);
  assert.deepEqual(a.tags, ["奇幻","校园"]);
  assert.equal(a.cover, "bm-vault://local/cover.png");
  assert.equal(c.cover, "app://obsidian-vault/cover.png");
  assert.equal(b.cover, "");
  assert.equal(b.status, "看过");
  assert.equal(b.score, undefined);
  assert.equal(c.score, undefined);
  assert.equal(b.play, undefined);
  assert.equal(c.play, undefined);
  await a.detail();
  assert.equal(requested,true);

  const old = Module._load;
  let play;
  try {
    Module._load = function(req,...args) {
      if (req === "./v07-adapters.js") return {
        createAnimeStageContext: () => ({
          getLocal: () => ({ nextEpisodeNumber: 7, nextEpisodeFile: "07.mkv" }),
          actions: { play: (...args) => { play = args; } }
        })
      };
      return old.call(this,req,...args);
    };
    await a.play();
    assert.deepEqual(play,[anime,null,5]);
    assert.equal(anime.watchedEpisodes,4);
    requested=false;
    plugin.unloaded=true;
    await a.detail();
    assert.equal(requested,false);
    assert.deepEqual(await getShelf(plugin),[]);
  } finally { Module._load = old; }
});

test("sample shelf preserves embedded posters, no synthetic playback, empty shelf and errors stay distinct", async () => {
  const plugin = { collectDashboardItems: buildSamplePreviewItems, getCoverResourceUrl: value => value };
  const items = await getShelf(plugin);
  assert.ok(items.length>0);
  for (const row of items) {
    assert.equal(row.sample,true);
    assert.match(row.cover,/^data:image/);
    assert.equal(row.play,undefined);
    assert.equal(typeof row.detail,"function");
  }
  assert.deepEqual(await getShelf({ collectDashboardItems: async () => [] }),[]);
  await assert.rejects(getShelf({ collectDashboardItems: async () => { throw new Error("test read failure"); } }),/test read failure/);
});

test("room is always reachable exactly once from full and collapsed Obsidian toolbars", () => {
  const old = Module._load;
  let desk;
  try {
    Module._load = function(req,...args) {
      if (req === "obsidian") return { Platform:{isMobile:false,isDesktop:true}, Notice:class{}, Modal:class{},
        Menu:class{}, Setting:class{}, normalizePath: p=>p };
      return old.call(this,req,...args);
    };
    desk = require("../src/dashboard-2d-desk.js");
  } finally { Module._load = old; }
  const m={readingRoom:114,reset:104,viewSwitch:128,linker:92,sync:118,addAnimeFull:68,
    addAnimeCompact6:62,addAnimeCompact7:30};
  for (let k=0;k<=112;k++) {
    const w=320+20*Math.abs(56-k);
    const level=desk.computeTopbarPriorityLevel(w,m);
    const visible=!desk.getTopbarOverflowHiddenMap(level).readingRoom;
    const plan=desk.buildDashboardMoreMenuPlan({ hasReadingRoom:true, visibleOutside:{readingRoom:visible} });
    const entries=plan.primary.concat(plan.overflow).filter(row=>row.key==="readingRoom");
    assert.equal(Number(visible)+entries.length,1);
    if (w===1440) assert.equal(visible,true);
    if (w===320) assert.equal(visible,false);
    if (level<8) assert.ok(desk.calcTopbarRequiredWidth(level,m)<=w);
  }
  assert.ok(!desk.buildDashboardMoreMenuPlan({hasReadingRoom:false}).primary.some(row=>row.key==="readingRoom"));
});
