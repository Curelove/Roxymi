"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const shim = require("../src/host/obsidian-shim");
const originalLoad = Module._load;
let Plugin, Companion, Desktop;
try {
  Module._load = function (id, ...args) {
    return id === "obsidian" ? shim : originalLoad.call(this, id, ...args);
  };
  Plugin = require("../src/main");
  Companion = require("../src/media-companion-core");
  Desktop = require("../src/host/desktop-host-entry").StandaloneDesktopController;
  require("../src/game-floating-capsule-service");
} finally {
  Module._load = originalLoad;
}
const {applySettingsSnapshot} = require("../src/settings-snapshot");
const copy = obj => JSON.parse(JSON.stringify(obj));
const initial = () => ({
  animeCompanion: {autoDetectExternalPlayer: false, dandanplayApiEnabled: false, resumePositions: {}},
  recentAnimeWatchTimestamps: {},
  nested: {tabs: ["ratings", "desk"], data: {key:1}}
});
function fixture() {
  const plugin = Object.create(Plugin.prototype);
  const visits = [];
  const roots = ["ratings","gallery","desk","catalog","game","voice","character","popout"].map(name => ({
    name, isConnected: true,
    _deskRuntime: {refreshPlayback(owner) { visits.push([name, owner===plugin]); }}
  }));
  const dead = {isConnected:false, _deskRuntime:{refreshPlayback(){visits.push(["dead"]);}}};
  const allLeaves = roots.slice(0,-1).map(root=>({
    view:{ dashboardEl:root, async refresh(){visits.push([root.name, "full"]);} }
  }));
  const doc = {querySelectorAll:() => [...roots,dead]};
  plugin.app = {workspace: {
    getLeavesOfType:kind => kind==="bangumi-score-dashboard-view" ? allLeaves : [],
    iterateAllLeaves(cb){cb({view:{containerEl:{ownerDocument:doc}}});}
  }};
  plugin.settings = initial();
  plugin.saveSettings = async()=>{};
  return {plugin,roots,visits};
}

test("Two missed player probes save the resume point once, without rebuilding any open workspace", async()=>{
  for (const playerKind of ["dandanplay","mpv","custom"]) {
    for (const [precision,positionSec] of [["exact_ms",257],["episode_only",257],["exact_ms",4],["exact_ms",997]]) {
      const {plugin,roots,visits} = fixture();
      const fake = {animeKey:"bgm:999",episode:4,durationSec:1000};
      Companion.saveResumePosition(plugin,{...fake,positionSec:74},{deferSave:true});
      plugin._bmMediaCompanionRuntime = {activeMpvIpcs:[], missingTicks:0, activeSession:{...fake,lastPosSec:positionSec,precision,playerKind}};
      await Companion.pollMediaCompanionOnce(plugin);
      assert.equal(visits.length,0);
      assert.equal(Companion.getResumePosition(plugin,fake.animeKey,fake.episode).positionSec,74);
      await Companion.pollMediaCompanionOnce(plugin);
      await Companion.pollMediaCompanionOnce(plugin);
      assert.equal(Companion.getActiveAnimeCompanionSession(plugin),null);
      assert.equal(Companion.getResumePosition(plugin,fake.animeKey,fake.episode)?.positionSec,
        precision!=="exact_ms" ? 74 : positionSec===257 ? 257 : undefined);
      assert.deepEqual(visits,roots.map(x=>[x.name,true]));
    }
  }
});

test("A new or mixed setting, deletion, reorder and ordinary full refresh stay on the full refresh path",async()=>{
  for (const change of [
    s=>s.nested.data.key++,
    s=>delete s.nested.data.key,
    s=>s.nested.tabs.reverse(),
    s=>s.animeCompanion.enabled=true,
    s=>delete s.animeCompanion,
    s=>s.mobileSyncReceipt={batch:"sample"},
    s=>s.futureOption=false
  ]) {
    const target=initial(), next=copy(target);
    next.recentAnimeWatchTimestamps.demo=40;
    change(next);
    assert.equal(applySettingsSnapshot(target,next),false);
    assert.deepEqual(target,next);
  }
  const {plugin,visits}=fixture();
  await plugin.refreshOpenDashboardViews();
  assert.equal(visits.length,7);
  assert.ok(visits.every(row=>row[1]==="full"));
});
test("Desktop updates the shared playback cache in place. A merged conflict still refreshes the view",async()=>{
  const {plugin,roots,visits}=fixture();
  let scheduled = 0;
  const host={plugin,_scheduleDashboardExternalRefresh(){scheduled++;}};
  const incoming=copy(plugin.settings);
  incoming.animeCompanion.resumePositions.demo={episode:1,positionSec:301};
  await Desktop.prototype._handleExternalDataChange.call(host,incoming);
  assert.deepEqual(visits,roots.map(x=>[x.name,true]));
  assert.equal(scheduled,0);
  const patch=copy(plugin.settings);
  patch.recentAnimeWatchTimestamps.demo=100;
  await Desktop.prototype._handleExternalDataChange.call(host,patch,{conflictMerged:true});
  assert.equal(scheduled,1);
  assert.equal(host.recentConflictMerge,true);
  assert.equal(plugin.settings.recentAnimeWatchTimestamps.demo,100);
});
test("An Obsidian host receiving another client's recent watch or resume-only change keeps its current view",async()=>{
  const {plugin,roots,visits}=fixture();
  plugin.loadData=async()=>copy(plugin.settings);
  await plugin.onExternalSettingsChange(); // materialize default options
  visits.length=0;
  const incoming=copy(plugin.settings);
  incoming.recentAnimeWatchTimestamps.sample=101;
  incoming.animeCompanion.resumePositions.sample={episode:4,positionSec:161};
  plugin.loadData=async()=>copy(incoming);
  await plugin.onExternalSettingsChange();
  assert.deepEqual(visits,roots.map(root=>[root.name,true]));
  assert.equal(plugin.settings.animeCompanion.resumePositions.sample.positionSec,161);
  visits.length=0;
  incoming.animeCompanion.resumePositions={};
  await plugin.onExternalSettingsChange();
  assert.deepEqual(visits,roots.map(root=>[root.name,true]));
  assert.deepEqual(plugin.settings.animeCompanion.resumePositions,{});
});
