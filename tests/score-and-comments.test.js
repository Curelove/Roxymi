"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const Module = require("module");
const load = Module._load;
Module._load = function(id,...rest) {
  if (id==="obsidian") return { Platform:{}, Modal:class{}, Notice:class{}, normalizePath:s=>s };
  return load.call(this,id,...rest);
};
const note = require("../src/note-utils");
const manager = require("../src/note-manager");
const panel = require("../src/personal-score-panel");
const sync = require("../src/bangumi-sync-service");
const api = require("../src/subject-comments");
Module._load = load;
const path = require("node:path"), fs = require("node:fs");
const source=name=>fs.readFileSync(path.resolve(__dirname,"../src",name+".js"),"utf8");
test("empty scores, aliases, precision and explicit clear survive refresh",()=>{
 const text="---\n中文名: 星际牛仔\nBGM评分: 8.8\n我的评分: 未评分\nBGM用户评分: 7\n---\n| BGM 评分 | 8.8 |\n| BGM用户评分 | 7 |\n| 我的评分 | 未评分 |\n\n手札原文\n| 我的评分 | 与分数无关 |";
 const read=s=>note.resolvePersonalScore(note.parseFrontmatter(s).fields);
 assert.equal(read(text),7);
 const migrated=note.inspectAndUpgradeAnimeNoteContent(text.replace("中文名:","tags: bangumi\n中文名:")).upgradedContent;
 assert.equal(read(migrated),7);
 assert.equal(note.parseFrontmatter(migrated).fields.BGM用户评分,"7");
 assert.ok(!migrated.includes("| BGM用户评分 |"));
 for(const key of note.LEGACY_USER_SCORES)assert.equal(note.resolvePersonalScore({[key]:"8"}),8);
 for(const x of ["",null,undefined,"未评分",0,"无",11]) assert.equal(note.readScore(x),null);
 assert.equal(note.resolvePersonalScore({BGM评分:9}),null);
 const changed=note.writePersonalScore(text,8.5);
 assert.equal(read(note.updateScoreFields(changed,9,6)),8.5);
 const cleared=note.updateScoreFields(note.writePersonalScore(changed,null),9,8.5);
 assert.equal(read(cleared),null);
 assert.equal(note.parseFrontmatter(cleared).fields.BGM用户评分,"7");
 assert.ok(cleared.endsWith("手札原文\n| 我的评分 | 与分数无关 |"));
 assert.ok(!cleared.includes("| BGM用户评分 |"));
 assert.equal(read(note.writePersonalScore(cleared,9.5)),9.5);
 assert.equal(sync.toBangumiIntegerRate(8.5),9);
 assert.equal(sync.toBangumiIntegerRate(8.4),8);
 assert.equal(sync.isScoreProtectedByDecimalLock(8.5,9),true);
 const created=manager.buildNoteContent({url:"https://bgm.tv/subject/253",name:"星际牛仔",userRating:8},{});
 assert.equal(read(created),8);
 const tail="\n\n## 观片手札\n| BGM 评分 | 作品摘录 |\n| 我的评分 | 私人笔记 |";
 const refreshed=note.synchronizeBangumiScoreFields(changed+tail,{}, {bangumiScore:"8.6"});
 assert.ok(refreshed.endsWith(tail));
 assert.ok(refreshed.includes("| BGM 评分 | 8.6 |"));
 assert.equal(read(refreshed),8.5);
 assert.ok(!created.includes("你在 BGM 上的评分"));
});
test("comparisons exclude self, missing scores and duplicates, bracket and pin",()=>{
 const pool=panel.comparisonPool([null,8,8.4,8.5,8.6,9,10].map((v,i)=>({personalScore:v,subjectId:i+1})).concat([{subjectId:2,personalScore:8}]),{subjectId:"7"});
 assert.equal(pool.length,5);
 assert.deepEqual(panel.nearby(pool,8.5).map(p=>p.score),[8.4,8.5,8.6]);
 assert.ok(panel.nearby(pool,9,pool[0]).includes(pool[0]));
 assert.ok(source("review-studio-service").includes("flex-wrap:nowrap;flex:0 0 auto;"));
 assert.ok(!source("dashboard-2d-desk").includes("userBgm"));
});
test("unconfigured hint persists once and never prompts for local-only work or clearing",async()=>{
 const plugin={settings:{},saveSettings:async()=>{}};
 let n=0;
 for(const [item,v] of [[{},7],[{subjectId:"2"},null],[{subjectId:"2",isSamplePreviewItem:true},8]])await panel.remindOnce(plugin,item,v,()=>n++);
 assert.equal(n,0);
 await Promise.all([1,2].map(()=>panel.remindOnce(plugin,{subjectId:"2"},8,()=>n++)));
 await panel.remindOnce({...plugin,settings:JSON.parse(JSON.stringify(plugin.settings))},{subjectId:"3"},9,()=>n++);
 assert.equal(n,1);
});
function fixture(){
 const data={id:253,type:2,name:"Cowboy Bebop",name_cn:"星际牛仔"};
 const item={subjectId:"253",name:data.name_cn,file:{path:"动画笔记/星际牛仔.md"}};
 const user={id:91,username:"sample",nickname:"用户"};
 const entry={subject_id:253,subject_type:2,comment:"原文",private:false};
 const writes=[];
 const plugin={app:{vault:{read:async()=>"---\n中文名: 星际牛仔\nBGM链接: https://bgm.tv/subject/253\n---\n"}},
 settings:{bangumiUserId:"91",bangumiSync:{accessToken:"simulated",verifiedUser:{...user}}},
 _bgmSyncRequestFn:async r=>{
   const u=new URL(r.url);
   if(r.method==="PATCH"){
     writes.push([u.pathname,JSON.parse(r.body)]);
     if(plugin.lost)throw Error("offline");
     if(!plugin.noReadback)entry.comment=JSON.parse(r.body).comment;
     return {status:204,get json(){throw SyntaxError("empty response")}};
   }
   assert.equal(r.method,"GET");
   if(u.hostname==="next.bgm.tv"){
     assert.ok(!r.headers.Authorization);
     return {status:200,json:{data:[{comment:"评论",user:{id:1}}],total:17}};
   }
   return {status:200,json: u.pathname==="/v0/me"?user:u.pathname==="/v0/subjects/253"?data:entry};
 }};
 return {plugin,item,user,data,entry,writes};
}
test("public feed sends no token, limits eligible reviews, confirmed PATCH touches comment only",async()=>{
 const {plugin,item,writes}=fixture();
 assert.equal((await api.publicComments(plugin,item)).more,true);
 const all={type:"short",scopeType:"all",text:"全剧"};
 assert.deepEqual(api.eligibleReviews([all,{...all,type:"long"},{...all,scopeType:"single"},{...all,type:"quip"}]),[all]);
 const proof=await api.prepareComment(plugin,item,"亲自选中的文字");
 assert.equal(writes.length,0);
 await api.publishComment(plugin,item,proof);
 assert.deepEqual(writes,[["/v0/users/-/collections/253",{comment:"亲自选中的文字"}]]);
 await assert.rejects(api.publishComment(plugin,item,proof));
 assert.equal(writes.length,1);
});
test("refuse mismatched target, account, original comment, changed bindings and canceled confirmation",async()=>{
 for(const mutate of [
  f=>f.data.type=1,f=>f.data.id=9,f=>f.item.subjectId="99",f=>f.entry.subject_id=2,
  f=>delete f.entry.comment,f=>f.item.name="星际牛仔 第二季",f=>f.item.file.path="动画笔记/第二季.md",
  f=>f.data.name_cn="星际牛仔 第二季", f=>f.user.id=8,f=>f.entry.private=true,
  f=>f.plugin.settings.bangumiSync.accessToken="changed",f=>f.entry.comment="网页编辑",
  f=>f.plugin.settings.bangumiUserId="123",f=>f.plugin.app.vault.read=async()=>"---\nBGM链接: https://bgm.tv/subject/999\n---",
  f=>f.cancel=true]){
    const f=fixture(),proof=await api.prepareComment(f.plugin,f.item,"测试");
    mutate(f);
    await assert.rejects(api.publishComment(f.plugin,f.item,proof,()=>!f.cancel));
    assert.equal(f.writes.length,0);
 }
});
test("score-only writes cannot clear other fields, and a newer queued rating survives in-flight sync",async()=>{
 const {plugin,item}=fixture();
 const calls=[];
 assert.ok((await sync.verifyBangumiAccessToken(plugin)).ok);
 const requestFn=async r=>{calls.push([r.method,JSON.parse(r.body)]);return {status:404}};
 const result=await sync.pushSubjectCollectionToBangumi(plugin,item,{score:null},{requestFn});
 assert.ok(result.ok);assert.deepEqual(calls,[["PATCH",{rate:0}]]);
 const manual=await sync.pushSubjectCollectionToBangumi(plugin,item,{score:8.5},{requestFn,scoreOnly:true});
 assert.equal(manual.ok,false);assert.deepEqual(calls[1],["PATCH",{rate:9}]);assert.equal(calls.length,2);
 const cfg=plugin.settings.bangumiSync;
 cfg.pendingQueue=[{ownerId:91,subjectId:"253",queuedAtMs:1,patch:{score:8.5,comment:"private"}}];
 await sync.flushBangumiPendingQueue(plugin,{requestFn:async r=>{
  assert.deepEqual(JSON.parse(r.body),{rate:9});
  cfg.pendingQueue[0].patch={score:8.3};
  cfg.pendingQueue[0].queuedAtMs=2;
  return {status:204};
 }});
 assert.deepEqual(cfg.pendingQueue.map(j=>j.patch),[{score:8.3}]);
});
test("no silent truncation, no retry or unconfirmed background write",async()=>{
 const {plugin,item,writes}=fixture();
 await assert.rejects(api.prepareComment(plugin,item,"长".repeat(381)));
 assert.equal((await sync.pushSubjectCollectionToBangumi(plugin,item,{comment:"no"})).ok,false);
 plugin.settings.bangumiSync.autoPushOnEdit=true;
 plugin.settings.bangumiSync.shortCommentPushMode="latest_short";
 assert.equal(sync.enqueueBangumiAutoPush(plugin,item,{comment:"private"}),false);
 plugin.settings.bangumiSync.pendingQueue=[{ownerId:91,subjectId:"253",patch:{comment:"private"}}];
 await sync.flushBangumiPendingQueue(plugin);
 assert.equal(writes.length,0);
 for (const failure of ["lost","noReadback"]) {
   const f=fixture(),proof=await api.prepareComment(f.plugin,f.item,"测试");
   f.plugin[failure]=true;
   await assert.rejects(api.publishComment(f.plugin,f.item,proof),/不会重发/);
   assert.equal(f.writes.length,1);
 }
});
