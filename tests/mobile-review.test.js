"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const { makeBatch, previewChanges, applyPreview, canSelect, prepareExport } = require("../src/mobile-sync");
const { agentInstructions } = require("../src/mobile-settings");
const { noteFieldIssues } = require("../src/note-scope");
const source = p => fs.readFileSync(require.resolve("../src/" + p), "utf8");
const context = { module: { exports:{} }, require: key =>
  key === "./note-scope" ? require("../src/note-scope") : { normalizeUnicodeNfc: x => x, toMarkdownSafeFileUrl: x => "file:///" + encodeURIComponent(x) } };
vm.runInNewContext(source("note-utils.js"), context);
const utils = context.module.exports;
const activity=source("anime-activity-and-random-service.js");
const recordAnimeActivity=vm.runInNewContext("("+activity.slice(activity.indexOf("async function recordAnimeActivity("),
  activity.indexOf("function buildMergedAnimeActivityFeed("))+")");
function desktopStorage(){
  const env=require.resolve("../src/platform-env.js"),prev=require.cache[env];
  require.cache[env]={loaded:true,exports:{normalizeUnicodeNfc:x=>x}};
  try { return require("../src/host/fs-vault.js"); }
  finally { if(prev)require.cache[env]=prev;else delete require.cache[env]; }
}
const main = source("main.js");
const quickSource = "({" + main.slice(main.indexOf("  async quickUpdateAnimeNote("),
  main.indexOf("  async applyQuickUpdateToOpenDashboards(")) + "})";
const batch = "b".repeat(32);
const journal = ["## 观片手记与评价", "**已观看集数：** 96", "| 中文名 | 日记 |", "| 我的评分 | 6.9 |",
  "## 重刷记录", "**已观看集数**： 99", "", "   不删末尾空格   ", ""].join("\r\n");
const note = (ep = 4, score = 7.3) => [
  "---", "tags: bangumi", "中文名: 月光标本", '已观看集数: "' + ep + '"', '我的评分: "' + score + '"',
  "BGM评分: 8.9", "BGM用户评分: 6", '下载路径: "PRIVATE/$&/local"', "观看状态: 在看", "---", "",
  "**已观看集数**： " + ep, "", "# 动画信息", "> | 中文名 | 月光标本 |", "> | **已观看集数** | " + ep + " |",
  "> | BGM评分 | 8.9 |", "> | 我的评分 | " + score + " |", "", journal
].join("\r\n");
function setup() {
  const f = { file: { path:"PRIVATE/moon.md" }, contents:note(), writes:0, saved:0, pushed:0, resume:0, patches:[] };
  const item = { file:f.file, name:"月光标本", subjectId:"42", state:"在看", totalEpisodes:12, personalScore:7.3, watchedEpisodes:4 };
  const { receipt, page } = makeBatch([item], null, batch);
  const quick = vm.runInNewContext(quickSource, {
    ...utils, noteUtils:utils, console, isDesktopNodeAvailable:()=>true,
    animeActivityService:{ recordAnimeActivity },
    getBangumiSyncService:()=>({ enqueueBangumiAutoPush:()=>f.pushed++ }),
    getMediaCompanionCore:()=>({ clearCompletedResumePositions:()=>f.resume++ })
  }).quickUpdateAnimeNote;
  f.vault = {
    getAbstractFileByPath: path => path === f.file?.path ? f.file : null,
    read: async () => f.contents,
    process: async (file, edit) => {
      if (f.duringWrite) await f.duringWrite();
      f.contents = edit(f.contents);
      f.writes++;
    }
  };
  f.plugin = {
    settings: { mobileSyncReceipt:receipt }, app:{ vault:f.vault },
    async collectDashboardItems() {
      const fields = utils.parseFrontmatter(f.contents).fields;
      return [{ ...item, file:f.file, watchedEpisodes:utils.extractWatchedEpisodes(f.contents),
        personalScore:utils.resolvePersonalScore(fields, f.cache), personalScoreCleared:fields.我的评分已清除 === "是", ...f.override }];
    },
    markNoteSelfWrite(){}, async saveData(){}, async saveSettings(){ f.saved++; },
    async applyQuickUpdateToOpenDashboards(){},
    async modifyNoteSafely(file, contents) { f.contents = contents; f.writes++; },
    async quickUpdateAnimeNote(row, patch, guard) {
      f.patches.push({...patch});
      return quick.call(this, row, patch, guard);
    }
  };
  f.preview = delta => previewChanges(f.plugin,
    JSON.stringify({format:page.format,batch,changes:[{id:0,...delta}]}));
  f.apply = plan => applyPreview(f.plugin, plan);
  return f;
}
const both = { watchedEpisodes:6, score:8.2 };
const kinds = plan => plan.rows[0].fields.map(f => f.kind);
const chosen = plan => [...plan.selected].map(f => f.key);

test("progress survives a concurrent score edit and does not alter any score",async()=>{
  const f=setup();
  f.contents=note(4,9.1);
  const plan=await f.preview(both);
  assert.deepEqual(kinds(plan),["ready","conflict"]);
  assert.deepEqual(chosen(plan),["watchedEpisodes"]);
  const result=await f.apply(plan);
  assert.equal(result.outcomes.get(plan.rows[0]),"applied");
  assert.equal(f.contents,note(6,9.1));
  assert.deepEqual(f.patches,[{watchedEpisodes:6,_skipAutoPush:true}]);
  assert.equal(f.saved,1);
  assert.equal(f.pushed+f.resume,0);
  const again=await f.preview(both);
  assert.equal(again.selected.size,0);
  assert.match(again.rows[0].reason,/已写入/);
  assert.equal((await f.apply(again)).applied.length,0);
});

test("computer progress is retained when only the phone score is selected",async()=>{
  const f=setup();
  f.contents=note(9);
  const plan=await f.preview(both);
  assert.deepEqual(kinds(plan),["conflict","ready"]);
  assert.deepEqual(chosen(plan),["score"]);
  await f.apply(plan);
  assert.equal(f.contents,note(9,8.2));
  assert.deepEqual(f.patches,[{score:8.2,_skipAutoPush:true}]);
  assert.equal(f.pushed+f.resume,0);
});

test("two manual resolutions produce one guarded write on a desktop vault",async()=>{
  const f=setup();
  delete f.vault.process;
  f.contents=note(7,9.4);
  const plan=await f.preview(both);
  assert.deepEqual(kinds(plan),["conflict","conflict"]);
  assert.ok(plan.rows[0].fields.every(field=>Object.isFrozen(field)&&canSelect(field)));
  assert.equal(plan.selected.size,0);
  plan.selected.add({key:"state",kind:"ready",phone:"看过"});
  assert.equal((await f.apply(plan)).applied.length,0);
  plan.rows[0].fields.forEach(field=>plan.selected.add(field));
  assert.deepEqual((await f.apply(plan)).applied,["月光标本"]);
  assert.equal(f.contents,note(6,8.2));
  assert.equal(f.writes,1);
  assert.equal(f.pushed+f.resume,0);
});

test("rewinds and explicit clears are opt-in and legacy scores stay cleared",async()=>{
  const f=setup();
  const plan=await f.preview({watchedEpisodes:0,score:null});
  assert.deepEqual(kinds(plan),["confirm","confirm"]);
  assert.equal((await f.apply(plan)).applied.length,0);
  assert.equal(f.saved+f.writes,0);
  plan.selected.add(plan.rows[0].fields[1]);
  await f.apply(plan);
  const fields=utils.parseFrontmatter(f.contents).fields;
  assert.equal(utils.resolvePersonalScore(fields,8,9),null);
  assert.equal(fields.BGM用户评分,"6");
  assert.equal(utils.extractWatchedEpisodes(f.contents),4);
  assert.ok(f.contents.endsWith(journal));
  assert.match(f.contents,/> \| 我的评分 \| 未评分 \|/);
  assert.doesNotMatch(f.contents,/(?<!\r)\n/);
});

test("new totals, state changes, ambiguous headers and unrelated body quotes cannot force progress",async()=>{
  for (const [override,contents] of [
    [{totalEpisodes:5},note()],[{state:"已看"},note()],
    [{},note().replace('集数: "4"','集数: "7"')],[{},note().replace('集数** | 4','集数** | 8')],
    [{},note().replace("# 动画信息","**已观看集数**: 4\n# 动画信息")],
    [{},note().replace("**已观看集数**： 4","摘录 **已观看集数**： 4")]
  ]) {
    const f=setup();
    f.override=override; f.contents=contents;
    const plan=await f.preview(both);
    assert.deepEqual(kinds(plan),["blocked","ready"]);
    plan.selected.add(plan.rows[0].fields[0]);
    await f.apply(plan);
    assert.deepEqual(f.patches,[{score:8.2,_skipAutoPush:true}]);
    assert.equal(utils.extractWatchedEpisodes(f.contents),4);
  }
});
test("ambiguous score properties are locked independently of progress",async()=>{
  for(const broken of [note().replace('我的评分:','我的评分: 8.9\n我的评分:'),note().replace('| 我的评分 | 7.3','| 我的评分 | 8.2')]){
    const f=setup(); f.contents=broken;
    const plan=await f.preview(both);
    assert.deepEqual(kinds(plan),["ready","blocked"]);
    await f.apply(plan);
    assert.deepEqual(f.patches,[{watchedEpisodes:6,_skipAutoPush:true}]);
  }
});
test("a changed cache, replacement file, stale content or concurrent Obsidian edit stops the original plan",async()=>{
  for (const mutate of [
    f=>{ f.cache=9.2; }, f=>{ f.file={...f.file}; }, f=>{ f.contents+="电脑另写的手札"; },
    f=>{ f.duringWrite=()=>{f.contents+="还未保存的重刷记录";}; },
    f=>{ f.override={subjectId:"43"}; },f=>{ f.override={totalEpisodes:15}; }
  ]){
    const f=setup();
    f.cache=7.3;
    f.contents=note().replace('我的评分: "7.3"','我的评分: 未评分');
    const plan=await f.preview(both);
    assert.equal(plan.selected.size,2);
    mutate(f);
    const result=await f.apply(plan);
    assert.deepEqual(result.failed,["月光标本"]);
    assert.equal(result.outcomes.get(plan.rows[0]),"failed");
    assert.equal(f.saved+f.writes,0);
    assert.match(f.contents,/我的评分: 未评分/);
    assert.ok(!plan.receipt.rows[0].used);
  }
});
test("unchanged entries, missing notes and a changed work are never selectable",async()=>{
  const f=setup();f.contents=note(6,8.2);
  const plan=await f.preview(both);
  assert.deepEqual(kinds(plan),["same","same"]);
  assert.equal(plan.selected.size,0);
  f.override={name:"另一本"};
  assert.equal((await f.preview(both)).rows[0].fields.length,0);
  f.file=null;
  assert.equal((await f.preview(both)).rows[0].fields.length,0);
  assert.equal(f.saved+f.writes,0);
});
test("a second action cannot overtake an import and later radio changes do not alter the snapshot",async()=>{
  const f=setup();
  const plan=await f.preview(both);
  let release,entered;
  const ready=new Promise(resolve=>{entered=resolve;});
  f.duringWrite=()=>new Promise(resolve=>{release=resolve;entered();});
  const pending=f.apply(plan);
  await ready;
  plan.selected.clear();
  await assert.rejects(f.apply(plan),/另一份清单/);
  await assert.rejects(prepareExport(f.plugin,require("node:crypto").webcrypto),/另一份清单/);
  release();
  assert.deepEqual((await pending).applied,["月光标本"]);
  assert.equal(f.contents,note(6,8.2));
});
test("failed history persistence is reported separately and consumed in memory",async()=>{
  const f=setup(); f.plugin.saveSettings=async()=>{throw Error("disk full");};
  const plan=await f.preview(both);
  const result=await f.apply(plan);
  assert.equal(result.historyError,true);
  assert.equal(result.applied.length,1);
  assert.ok(plan.receipt.rows[0].used);
  assert.equal(f.writes,1);
});
test("end-of-header detection protects quoted progress and score tables with either newline",()=>{
  for (const line of ["\n","\r\n"]) for (const label of ["# 观片手记与评价","## 观片手札","### 重刷记录"," # 个人总结 ##"]) {
    const review=[label,"**已观看集数：** 47","| BGM评分 | 7 |","| 我的评分 | 8.1 |",""].join(line);
    const src=["---","tags: bangumi","中文名: 星河$&","---","**已观看集数**: 2",review].join(line);
    assert.deepEqual(noteFieldIssues(src,2,7),{});
    assert.equal(utils.extractWatchedEpisodes(src),2);
    const after=utils.writeMobileFields(src,both,true,2);
    assert.ok(after.endsWith(review));
    assert.equal(utils.extractWatchedEpisodes(after),6);
    assert.equal(utils.parseFrontmatter(after).fields.我的评分,"8.2");
    assert.ok(after.includes("星河$&"));
    const onlyYAML=src.replace("**已观看集数**: 2"+line,"");
    const inserted=utils.writeMobileFields(onlyYAML,both,true,0);
    assert.equal(utils.extractWatchedEpisodes(inserted),6);
    assert.ok(inserted.endsWith(review));
    assert.ok(inserted.includes("星河$&"));
  }
});
test("instructions distinguish wired LAN from cross-network files and keep credentials private",()=>{
  assert.match(agentInstructions("auto",batch),/网线/);
  assert.match(agentInstructions("auto",batch),/流量/);
  for(const route of ["lan","auto","cloud"]){
    const msg=agentInstructions(route,batch);
    assert.match(msg,/Roxymi-bbbbbbbb\.html/);
    assert.match(msg,/不要索取密码/);
    assert.match(msg,/不要换新编号/);
    assert.doesNotMatch(msg,/PRIVATE|月光标本/);
  }
});

test("retry contains just the failed selections, even if the next title is identical",async()=>{
  const { failedDraft }=require("../src/mobile-sync");
  const f=setup();
  const plan=await f.preview(both);
  const row=plan.rows[0];
  plan.selected.delete(row.fields[1]);
  plan.rows.push({...row,change:{...row.change,id:1}},{...row,change:{...row.change,id:2}});
  const retry=JSON.parse(failedDraft(plan,new Map([[row,"failed"],[plan.rows[1],"applied"]])));
  assert.deepEqual(retry,{format:"roxymi.changes/1",batch,changes:[{id:0,watchedEpisodes:6}]});
});

test("an automatic local-media check leaves online-only notes untouched but still processes bindings",async()=>{
  const f=setup();
  let bound=false, scans=0;
  const check=vm.runInNewContext("({"+main.slice(main.indexOf("  async checkOneLocalStatus("),main.indexOf("  async generateSeasonViews("))+"})",{
    ...utils,isDesktopNodeAvailable:()=>true,getLocalStatusText:()=>"已检查",
    localMediaIndexService:{
      hasNonEmptyBindingRecord:v=>!!v, getAnimeBindingRecord:()=>bound, resolveAnimeLocalMedia:()=>{scans++;return {};}
    }
  }).checkOneLocalStatus;
  for(const content of [note(),note().replace('下载路径: "PRIVATE/$&/local"','下载路径: "无"'),note().replace('下载路径: "PRIVATE/$&/local"','')]){
    f.contents=content;
    const hasPath=content.includes("PRIVATE");
    assert.equal(await check.call(f.plugin,f.file),hasPath?"updated":"skipped");
    if(!hasPath)assert.equal(f.contents,content);
    assert.ok(f.contents.endsWith(journal));
  }
  assert.equal(scans,1);
  bound=true;
  assert.equal(await check.call(f.plugin,f.file),"updated");
  assert.equal(scans,2);
  assert.ok(f.contents.includes('本地更新状态: "已检查"'));
  bound=false;
  f.contents=f.contents.replace('本地更新状态: "已检查"','本地更新状态: "已过期"');
  assert.equal(await check.call(f.plugin,f.file),"updated");
  assert.equal(scans,3);
});

test("background table and folder refreshes do not repurpose a quoted table or folder from the journal",()=>{
  const body="---\ntags: bangumi\n我的评分: 8.2\n下载路径: 无\n---\n**已观看集数**： 3\n";
  const diary="# 观片手记与评价\n| 中文名 | 手札 |\n| 我的评分 | 5.1 |\n**本地文件夹**： 仅是示例\n";
  const content=body+diary;
  assert.equal(utils.syncNoteCalloutFromFrontmatter(content),content);
  assert.ok(utils.updateScoreFields(content,null,null).endsWith(diary));
  assert.ok(utils.updateFolderLine(content,"").endsWith(diary));
});

test("watching-only exports exclude other works, save no score and reject even a null score",()=>{
  const {parseChanges}=require("../src/mobile-sync");
  const entries=["在看","看过","想看","追番中","观看中","弃番"].map((state,i)=>({
    state,name:"番剧"+i,personalScore:8.3,personalScoreCleared:true,watchedEpisodes:4,totalEpisodes:12,file:{path:i+".md"}
  }));
  const partial={includeScores:false,watchingOnly:true};
  const {receipt,page,skipped}=makeBatch(entries,null,batch,partial);
  assert.deepEqual(page.list.map(t=>[t.id,t.title]),[[0,"番剧0"],[1,"番剧3"],[2,"番剧4"]]);
  assert.equal(skipped,0);
  assert.ok([...receipt.rows,...page.list].every(r=>!("score" in r) && !("cleared" in r)));
  assert.ok(receipt.scope!==partial);
  assert.doesNotMatch(JSON.stringify(page),/8\.3|番剧1|番剧2|番剧5/);
  const payload=change=>JSON.stringify({batch,format:page.format,changes:[{id:0,...change}]});
  for(const score of [null,8,9])assert.throws(()=>parseChanges(payload({watchedEpisodes:6,score}),receipt),/只接收进度/);
  assert.deepEqual(parseChanges(payload({watchedEpisodes:5}),receipt),[{id:0,watchedEpisodes:5}]);
  const previous=JSON.stringify({batch:"f".repeat(32),format:page.format,changes:[{},{},{},{}]});
  assert.throws(()=>parseChanges(previous,receipt),/编号不符/);
  assert.throws(()=>parseChanges(previous.replace("f".repeat(32),batch),receipt),/作品数/);
  assert.throws(()=>makeBatch([entries[1]],null,batch,partial),/在看作品/);
  const legacy=makeBatch(entries,null,batch);
  delete legacy.receipt.scope;
  assert.equal(parseChanges(payload({score:9}),legacy.receipt)[0].score,9);
});
test("an unrelated settings reload retains live previews and row guards, including old exports without a scope",async()=>{
  const {applySettingsSnapshot}=require("../src/settings-snapshot");
  for(const legacy of [false,true]){
    const f=setup(),settings=f.plugin.settings;
    if(legacy)delete settings.mobileSyncReceipt.scope;
    const plan=await f.preview(both),latest=structuredClone(settings);
    const incoming=latest.mobileSyncReceipt;
    incoming.rows[0]=Object.fromEntries(Object.entries(incoming.rows[0]).reverse());
    settings.oldPreference=true;latest.otherPreference=1;
    applySettingsSnapshot(settings,latest);
    assert.ok(!('oldPreference' in settings));
    assert.equal(settings.otherPreference,1);
    assert.equal(settings.mobileSyncReceipt,plan.receipt);
    assert.equal(settings.mobileSyncReceipt.rows[0],plan.rows[0].base);
    assert.deepEqual((await f.apply(plan)).applied,["月光标本"]);
    assert.equal(settings.mobileSyncReceipt.rows[0].used,true);
    assert.ok(!incoming.rows[0].used,"mutated the disk snapshot");
  }
});

test("desktop saveData keeps an unchanged receipt usable but never resurrects a replaced or revoked one",async()=>{
  const {Plugin}=require("../src/host/obsidian-shim");
  const f=setup(),p=new Plugin({_writePluginData:async(_,value)=>structuredClone(value)});
  const plan=await f.preview(both);
  await p.saveData(f.plugin.settings);
  assert.equal(f.plugin.settings.mobileSyncReceipt,plan.receipt);
  p.app._writePluginData=async()=>({mobileSyncReceipt:null});
  await p.saveData(f.plugin.settings);
  await assert.rejects(f.apply(plan),/编号/);
  assert.equal(f.writes,0);
});

test("a reused batch string cannot conceal changed scope, note mapping, values, usage, or revocation",async()=>{
  const {applySettingsSnapshot}=require("../src/settings-snapshot");
  for(const change of [
    s=>delete s.mobileSyncReceipt,s=>s.mobileSyncReceipt=null,
    s=>s.mobileSyncReceipt.batch='e'.repeat(32),
    s=>s.mobileSyncReceipt.scope.includeScores=false,
    s=>s.mobileSyncReceipt.scope.watchingOnly=true,
    s=>s.mobileSyncReceipt.rows[0].watchedEpisodes++,
    s=>s.mobileSyncReceipt.rows[0].path="PRIVATE/sun.md",
    s=>s.mobileSyncReceipt.rows[0].used=true,
    s=>s.mobileSyncReceipt.rows.push({...s.mobileSyncReceipt.rows[0]}),
    s=>s.mobileSyncReceipt.rows[0].future=true,
    s=>s.mobileSyncReceipt.revision=1
  ]){
    const f=setup(),plan=await f.preview(both),latest=structuredClone(f.plugin.settings);
    change(latest);
    applySettingsSnapshot(f.plugin.settings,latest);
    assert.notEqual(f.plugin.settings.mobileSyncReceipt,plan.receipt);
    await assert.rejects(f.apply(plan),/编号/);
    assert.equal(f.writes+f.saved,0);
  }
});

test("a persisted revocation is honoured even before either host receives the settings event",async()=>{
  const { invalidateReceipt }=require("../src/mobile-sync");
  for(const host of ["obsidian","desktop"]) {
    const f=setup(),p=f.plugin,plan=await f.preview(both);
    const before=f.contents;
    let stored=null;
    const peek=async()=>stored;
    if(host==="obsidian")p.loadData=async()=>({mobileSyncReceipt:await peek()});
    else p.app._peekMobileReceipt=peek;
    await assert.rejects(f.apply(plan),/作废/);
    await assert.rejects(f.preview(both),/作废/);
    await assert.rejects(invalidateReceipt(p,plan.receipt),/作废/);
    await assert.rejects(prepareExport(p,require("node:crypto").webcrypto,{},plan.receipt),/作废/);
    stored=structuredClone(plan.receipt);
    stored.rows[0].used=true;
    await assert.rejects(f.apply(plan),/清单有变化/);
    stored=structuredClone(plan.receipt);stored.rows[0].path="PRIVATE/elsewhere.md";
    await assert.rejects(f.apply(plan),/清单有变化/);
    assert.equal(f.saved+f.writes,0);assert.equal(f.contents,before);
  }
});

test("one confirmed mobile edit persists its use marker, score and activity at the end of the batch",async()=>{
  const f=setup(),p=f.plugin;
  let stored=structuredClone(p.settings),earlySaves=0,reads=0;
  p.app._peekMobileReceipt=async()=>{reads++;return structuredClone(stored.mobileSyncReceipt)};
  p.saveData=async()=>{earlySaves++};
  p.saveSettings=async()=>{f.saved++;stored=structuredClone(p.settings)};
  const plan=await f.preview(both);
  const result=await f.apply(plan);
  assert.deepEqual(result.applied,["月光标本"]);assert.ok(!result.historyError);
  assert.equal(f.saved,1);assert.equal(earlySaves,0);
  assert.equal(stored.personalRatingCache[f.file.path],"8.2");
  assert.deepEqual(stored.animeActivityLog.map(v=>v.type),["score","episode"]);
  assert.ok(stored.mobileSyncReceipt.rows[0].used);
  assert.ok(reads>=4);
});

test("a receipt invalidated during a guarded note update never permits that update",async()=>{
  const f=setup(),plan=await f.preview(both),before=f.contents;
  f.duringWrite=()=>{f.plugin.settings.mobileSyncReceipt=null};
  const result=await f.apply(plan);
  assert.deepEqual(result.failed,["月光标本"]);
  assert.equal(f.contents,before);assert.equal(f.saved+f.writes,0)
});

test("an unavailable persisted receipt stops the write and the original plan can be retried",async()=>{
  const f=setup(),plan=await f.preview(both);
  f.plugin.loadData=async()=>{throw Error("temporary read error")};
  await assert.rejects(f.apply(plan),/读取电脑/);
  assert.equal(f.saved+f.writes,0);
  let stored=structuredClone(f.plugin.settings);
  f.plugin.loadData=async()=>structuredClone(stored);
  f.plugin.saveSettings=async()=>{stored=structuredClone(f.plugin.settings)};
  const result=await f.apply(plan);
  assert.deepEqual(result.applied,["月光标本"]);assert.ok(!result.historyError)
});

test("a concurrent replacement after the note edit survives, without saving the superseded receipt",async()=>{
  const f=setup(),plan=await f.preview(both);
  let disk=structuredClone(f.plugin.settings);
  f.plugin.loadData=async()=>structuredClone(disk);
  f.plugin.applyQuickUpdateToOpenDashboards=async()=>{disk.mobileSyncReceipt.batch="a".repeat(32)};
  const result=await f.apply(plan);
  assert.deepEqual(result.applied,["月光标本"]);assert.ok(result.historyError);
  assert.equal(f.writes,1);assert.equal(f.saved,0);
  assert.equal(disk.mobileSyncReceipt.batch,"a".repeat(32));
  assert.equal(plan.receipt.rows[0].used,true)
});

test("desktop receipt peeking cannot absorb unrelated settings changes or advance the merge baseline",async()=>{
  const {PluginDataStore}=desktopStorage();
  const os=require("node:os"),path=require("node:path");
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"rx-peek-"));
  const store=new PluginDataStore({vaultBasePath:root,pluginId:"bangumi-manager"});
  try {
    const settings=setup().plugin.settings;
    await store.writeData({...settings,preference:1});
    const current=await store.readData();
    const next={preference:2,mobileSyncReceipt:null};
    const file=store.getDataJsonPath();
    assert.ok(path.resolve(file).startsWith(path.resolve(root)+path.sep));
    fs.writeFileSync(file,JSON.stringify(next),"utf8");
    assert.deepEqual(await store.readData({remember:false}),next);
    await store.writeData({...current,theme:"light"});
    assert.deepEqual(await store.readData(),{...next,theme:"light"})
  } finally {
    store.dispose();
    if(path.dirname(root)===os.tmpdir()&&path.basename(root).startsWith("rx-peek-"))fs.rmSync(root,{recursive:true,force:true});
  }
});

test("a revocation rejects a prepared plan and an older dialog cannot revoke a replacement",async()=>{
  const {invalidateReceipt}=require("../src/mobile-sync");
  const f=setup();
  const crypto=require("node:crypto").webcrypto;
  const old=f.plugin.settings.mobileSyncReceipt;
  const p=await prepareExport(f.plugin,crypto,{includeScores:false,watchingOnly:true},old);
  const latest=p.receipt;
  await assert.rejects(invalidateReceipt(f.plugin,old),/原编号/);
  await assert.rejects(prepareExport(f.plugin,crypto,{},old),/编号/);
  assert.equal(f.plugin.settings.mobileSyncReceipt,latest);
  const incoming=JSON.stringify({format:p.page.format,batch:latest.batch,changes:[{id:0,watchedEpisodes:6}]});
  const plan=await previewChanges(f.plugin,incoming);
  await invalidateReceipt(f.plugin,latest);
  assert.equal(f.plugin.settings.mobileSyncReceipt,null);
  assert.equal(f.plugin.settings.mobileSyncScope.includeScores,false);
  await assert.rejects(f.apply(plan),/编号/);
  await assert.rejects(previewChanges(f.plugin,incoming),/对应的手机清单/);
  assert.equal(f.writes,0);
});
test("failed replacement or invalidation leaves the previous receipt usable",async()=>{
  const f=setup();
  const {invalidateReceipt}=require("../src/mobile-sync");
  const old=f.plugin.settings.mobileSyncReceipt;
  f.plugin.settings.mobileSyncScope=old.scope;
  f.plugin.saveSettings=async()=>{throw Error("unwritable");};
  await assert.rejects(prepareExport(f.plugin,require("node:crypto").webcrypto,{includeScores:false}),/取消导出/);
  assert.equal(f.plugin.settings.mobileSyncReceipt,old);
  assert.equal(f.plugin.settings.mobileSyncScope,old.scope);
  await assert.rejects(invalidateReceipt(f.plugin,old),/作废编号失败/);
  assert.equal(f.plugin.settings.mobileSyncReceipt,old);
  const plan=await f.preview(both);
  assert.equal(plan.selected.size,2);
  assert.equal(f.writes,0);
});
test("a shared-vault merge never splices two receipt maps, resurrects a canceled batch or loses used rows",()=>{
  const {mergeSettingsThreeWay}=desktopStorage();
  const base={batch,rows:[{path:"a"},{path:"b"}],scope:{includeScores:true}};
  const used1=structuredClone(base),used2=structuredClone(base);
  used1.rows[0].used=true;
  used2.rows[1].used=true;
  const next={batch:"c".repeat(32),rows:[{path:"b"}],scope:{includeScores:false}};
  const merge=(disk,local)=>mergeSettingsThreeWay({mobileSyncReceipt:base},
    {mobileSyncReceipt:disk},{mobileSyncReceipt:local}).merged.mobileSyncReceipt;
  assert.deepEqual(merge(used1,used2).rows,[{path:"a",used:true},{path:"b",used:true}]);
  assert.equal(used1.rows[1].used,undefined);
  assert.equal(merge(null,used1),null);
  assert.equal(merge(used1,null),null);
  assert.deepEqual(merge(next,used1),next);
  assert.deepEqual(merge(used1,next),next);
  assert.deepEqual(merge(next,null),next);
  assert.equal(merge(used2,{...used1,rows:[{path:"b"},{path:"a"}]}),null);
});
