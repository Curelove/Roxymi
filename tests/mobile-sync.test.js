"use strict";

const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const crypto = require("node:crypto").webcrypto;
const { makeBatch, parseChanges, publicWatchUrl, previewChanges, applyPreview, prepareExport } = require("../src/mobile-sync");
const { renderPhonePage } = require("../src/mobile-page");
const { agentInstructions } = require("../src/mobile-settings");

const sample = {
  year:"2024年", tags:"PRIVATE, 青春, 推理, PRIVATE-label", name: "最初的观测", japaneseName:"はじまり", state: "在看", totalEpisodes:"12", watchedEpisodes:3,
  personalScore:7.5, subjectId:"12345", file:{ path:"PRIVATE/one.md" }, downloadPath:"PRIVATE/video.mkv",
  watchUrl:"https://www.bilibili.com/bangumi/play/ss321", reviews:["PRIVATE-REVIEW"],
  rssUrl:"https://PRIVATE.example/rss", bgmUrl:"https://PRIVATE.example/id", cover:"PRIVATE.png"
};
const second = {...sample, file:{path:"PRIVATE/two.md"}, name:"</script><script>bad()</script>",
  subjectId:"", japaneseName:"", watchUrl:"https://private.invalid/PRIVATE?token=SECRET"};
const id = "d".repeat(32);
const {receipt,page} = makeBatch([sample,second,{ ...sample, isSamplePreviewItem:true }],null,id);
const html=renderPhonePage(page);
assert.equal(page.list.length,2);
assert.equal(page.list[0].year,"2024");
assert.deepEqual(page.list[0].genre,["青春","推理"]);
assert.match(agentInstructions("auto",id),/需要?登录|确需登录/);
assert.ok(page.list[0].watch.site === "哔哩哔哩");
assert.equal(page.list[1].watch,null);
assert.doesNotMatch(html,/PRIVATE|SECRET|bad\(\)<\/script>|12345/);
assert.equal((html.match(/<script\b/g)||[]).length,2);
const safe=publicWatchUrl;
for (const bad of ["http://localhost", "file:///private", "https://www.bilibili.com.evil/bangumi/play/ep34",
  "https://x@www.bilibili.com/bangumi/play/ss1",sample.watchUrl+"?token=q",sample.watchUrl+"#private",
  sample.watchUrl+"/../status", "https://www.bilibili.com:333/video/BV1"]) assert.equal(safe(bad),null);
for(const ok of ["https://v.qq.com/x/cover/abcd/efgh.html","https://www.iqiyi.com/v_33.html",
  "https://www.bilibili.com/video/BV1Ab23/","https://www.netflix.com/title/1234"]) assert.ok(safe(ok));
assert.match(agentInstructions("cloud",id),/私人同步文件夹/);
assert.match(agentInstructions("lan",id),/点对点/);
assert.doesNotMatch(agentInstructions("cloud",id),/PRIVATE|最初的观测/);
const change={id:0,watchedEpisodes:4,score:8.1};
const changes=(list=[change],batch=id)=>JSON.stringify({format:page.format,batch,changes:list});
const parse=list=>parseChanges(changes(list),receipt);
for(const bad of [{id:-1,score:9},{id:2,score:9},{id:"0",score:9},{id:0},{id:0,score:"9"},
  {id:0,score:10.1},{id:0,score:7.55},{id:0,score:0},{id:0,watchedEpisodes:13},{id:0,watchedEpisodes:1.5},
  {id:0,score:7.5},{id:0,watchedEpisodes:-1},{...change,file:"x"},{...change,state:"已看"}]) assert.throws(()=>parse([bad]));
assert.throws(()=>parse([change,change]));
assert.throws(()=>parseChanges(changes([change],"x"),receipt));
assert.throws(()=>parseChanges("x".repeat(2*1024*1024+1),receipt));
assert.throws(()=>parseChanges(changes().replace('"changes"', '"__proto__":{},"changes"'),receipt));
assert.equal(parse([{id:1,score:null}])[0].score,null);

// Execute the actual quick-update implementation and Markdown helpers isolated
// from the app. No Obsidian or native storage is needed or reachable here.
const source = path => fs.readFileSync(require.resolve("../src/"+path),"utf8");
const context={module:{exports:{}},require:key=>key==="./note-scope"?require("../src/note-scope"):({normalizeUnicodeNfc:s=>s})};
vm.runInNewContext(source("note-utils.js"),context);
const noteUtils=context.module.exports;
const main=source("main.js");
let calls={push:0,media:0,resume:0,write:0,save:0};
const quick=vm.runInNewContext("({"+main.slice(main.indexOf("  async quickUpdateAnimeNote("),
  main.indexOf("  async applyQuickUpdateToOpenDashboards("))+"})",{
  ...noteUtils, noteUtils,console,
  getBangumiSyncService:()=>({enqueueBangumiAutoPush:()=>calls.push++}),
  isDesktopNodeAvailable:()=>true,localMediaIndexService:{invalidateLocalMediaCache:()=>calls.media++},
  getMediaCompanionCore:()=>({clearCompletedResumePositions:()=>calls.resume++}),
  animeActivityService:{recordAnimeActivity:async()=>{}}
}).quickUpdateAnimeNote;
let note="---\ntags: bangumi\n中文名: 最初的观测\n观看状态: 在看\n我的评分: 7.5\n已观看集数: 3\n下载路径: PRIVATE/video.mkv\n---\n**已观看集数**： 3\n\n手札绝不改动\n";
const vault={
  getAbstractFileByPath:p=>p===sample.file.path?sample.file:null,
  read:async()=>note,
  process:async(file,callback)=>{note=callback(note);calls.write++;}
};
const plugin={
  app:{vault},settings:{mobileSyncReceipt:receipt},markNoteSelfWrite(){},
  async collectDashboardItems(opts){
    assert.equal(opts.skipTagHydration,true);
    const fields=noteUtils.parseFrontmatter(note).fields;
    return [{...sample, personalScore:noteUtils.resolvePersonalScore(fields), personalScoreCleared:fields.我的评分已清除==="是",
      watchedEpisodes:noteUtils.extractWatchedEpisodes(note)}];
  },
  quickUpdateAnimeNote:quick, async saveData(){}, async saveSettings(){calls.save++;},
  async applyQuickUpdateToOpenDashboards(){},
  async modifyNoteSafely(file,content){note=content;calls.write++;}
};

(async()=>{
  const original=note;
  const plan=await previewChanges(plugin,changes([change,{id:1,score:null}]));
  assert.deepEqual(plan.rows.map(r=>r.kind),["ready","conflict"]);
  assert.equal(calls.write,0);
  note+="编辑中的手札\n";
  assert.equal((await applyPreview(plugin,plan)).failed.length,1);
  assert.equal(calls.write,0);
  note=original.replace("： 3","： 8");
  assert.equal((await previewChanges(plugin,changes())).rows[0].kind,"conflict");
  note=original;
  const current=await previewChanges(plugin,changes());
  assert.equal((await applyPreview(plugin,current)).applied.length,1);
  assert.deepEqual(calls,{push:0,media:0,resume:0,write:1,save:1});
  assert.equal(noteUtils.extractWatchedEpisodes(note),4);
  assert.equal(noteUtils.resolvePersonalScore(noteUtils.parseFrontmatter(note).fields),8.1);
  assert.match(note,/PRIVATE\/video.mkv/);
  assert.match(note,/手札绝不改动/);
  assert.equal((await previewChanges(plugin,changes())).rows[0].kind,"same");
  note=original;
  assert.equal((await previewChanges(plugin,changes())).rows[0].kind,"conflict");
  assert.equal((await applyPreview(plugin,current)).failed.length,1);
  assert.equal(calls.write,1);
  const fresh=await prepareExport(plugin,crypto);
  assert.equal(fresh.receipt.batch.length,32);
  await assert.rejects(()=>applyPreview(plugin,current));
  const cleared=changes([{id:0,score:null}],fresh.page.batch);
  delete vault.process;
  const clearPlan=await previewChanges(plugin,cleared);
  assert.equal(clearPlan.selected.size,0);
  assert.equal((await applyPreview(plugin,clearPlan)).applied.length,0);
  clearPlan.selected.add(clearPlan.rows[0].fields[0]);
  assert.equal((await applyPreview(plugin,clearPlan)).applied.length,1);
  assert.equal(noteUtils.resolvePersonalScore(noteUtils.parseFrontmatter(note).fields,7,7),null);
  assert.match(note,/我的评分已清除/);
  assert.equal(calls.write,2);
  plugin.saveSettings=async()=>{throw Error("模拟保存失败");};
  await assert.rejects(()=>prepareExport(plugin,crypto));
  assert.equal(plugin.settings.mobileSyncReceipt,fresh.receipt);
  const start=performance.now();
  const large=makeBatch(Array.from({length:5000},(_,i)=>({...sample,file:{path:i+".md"}})),null,id);
  const output=renderPhonePage(large.page);
  console.log("mobile sync passed",calls,"5000 rows:",Buffer.byteLength(output),"bytes",Math.round(performance.now()-start),"ms");
})().catch(error=>{console.error(error);process.exitCode=1;});
