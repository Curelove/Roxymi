"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const source = require("node:fs").readFileSync(require.resolve("../src/bangumi-sync-service.js"),"utf8");
const css = require("../src/bangumi-sync-styles.js");
const shim = require("../src/host/obsidian-shim.js");
const original = Module._load;
let sync;
try {
  Module._load = function (name,...args) {
    if (name === "obsidian") return shim;
    return original.call(this,name,...args);
  };
  sync = require("../src/bangumi-sync-service.js");
} finally {
  Module._load = original;
}
const local = {subjectId:"1",name:"第一季",state:"在看",watchedEpisodes:5,personalScore:8.6,reviews:[{type:"short",text:"仅测试",scopeType:"all"}]};
const remote = {subjectId:"1",name:"第一季",remoteState:"在看",epStatus:8,rate:9};
const diff = (...args) => sync.buildBangumiReconcileEntries(...args).entries[0];

test("preview only strikes real target changes and never includes a local review",()=>{
  const e=diff([local],[remote]);
  const preview=sync.describeSyncRow(e,"push");
  assert.deepEqual(preview.fields.filter(f=>f.to).map(f=>f.name),["ep"]);
  assert.equal(preview.fields[0].to,"第 5 话");
  assert.equal(preview.preview.targetSide,"remote");
  assert.equal(preview.hints.filter(([tone])=>tone==="bm11-bs-danger").length,1);
  assert.equal(preview.preview.changes.some(c=>c.field==="comment"),false);
  assert.deepEqual(preview.unchanged,["在看"]);
  const pull=sync.describeSyncRow(e,"pull");
  assert.equal(pull.preview.targetSide,"local");
  assert.equal(pull.fields.find(f=>f.name==="score").to,"");
  assert.equal(pull.hints.some(([tone,s])=>tone==="bm11-bs-caution" && s.includes("8.6")),true);
});

test("previews preserve absent ratings and reflect the actual decimal rule",()=>{
  const e=diff([local],[remote],{protectLocalDecimalScore:false});
  assert.equal(sync.describeSyncRow(e,"pull",{protectLocalDecimalScore:false}).fields.find(f=>f.name==="score").to,"9 分");
  const unrated=diff([local],[{...remote,epStatus:5,rate:0}]);
  assert.equal(sync.describeSyncRow(unrated,"pull").preview.isNoOp,true);
  assert.equal(sync.describeSyncRow(unrated,"push").fields.find(f=>f.name==="score").to,"9 分");
  const cloudOnly=diff([],[{...remote,comment:"已有短评"}]);
  assert.equal(sync.describeSyncRow(cloudOnly,"pull").hints.some(([,text])=>text.includes("新建笔记")&&text.includes("导入云端短评")),true);
});

test("bulk uses visible matches only, final review includes selections outside search, and first step cannot write",async()=>{
  const old=global.__BangumiManagerModal;
  global.__BangumiManagerModal=class {open() {}};
  let writes=0;
  try {
    const opts={localItemsOverride:Array.from({length:145},(_,i)=>({...local,subjectId:String(i+1),name:"测试"+(i+1)})),remoteCollectionsOverride:[],allowPushPreview:true,requestFn:async()=>{writes++; throw Error("Unexpected request");}};
    const plugin={settings:{},quickUpdateAnimeNote:async()=>{writes++;}};
    const modal=sync.openBangumiSyncReconcileModal(plugin,opts);
    await modal.loadData();
    assert.equal(modal.getVisibleEntries().length,145);
    modal.searchQuery="测试145";
    modal.selectAllLocalAhead();
    assert.equal(modal.getSelectedSummary().pushCount,1);
    assert.equal(modal.getSelectedSummary().commentPushCount,0);
    modal.searchQuery="测试135";
    assert.equal(modal.getVisibleEntries()[0].subjectId,"135");
    await modal.executeSelectedSync();
    assert.equal(writes,0);
    modal.confirming=true;
    assert.deepEqual(modal.getVisibleEntries().map(e=>e.subjectId),["145"]);
    assert.equal(source.includes("visible.slice(0, 120)"),false);
  } finally {global.__BangumiManagerModal=old;}
});

test("the account page keeps minimal permission checklist, token masking, one scroll owner and separate comment review",()=>{
  assert.deepEqual(sync.BGM_TOKEN_REQUIRED_SCOPES.map(x=>x.scope),["read:collection","write:collection","read:user"]);
  assert.match(source,/for \(const \{label,scope,reason\} of BGM_TOKEN_REQUIRED_SCOPES\)/);
  assert.match(source,/input\.type = "password"/);
  assert.doesNotMatch(source,/input\.value = .*cfg\.accessToken/);
  assert.match(source,/openComments\([\s\S]*?write:true/);
  assert.equal((css.match(/overflow(?:-y)?:\s*(auto|scroll)/g)||[]).length,1);
  assert.doesNotMatch(css,/bm11-sync-pill/);
});
