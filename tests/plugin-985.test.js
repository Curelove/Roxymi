"use strict";
const assert=require("node:assert/strict");
const {test}=require("node:test");
const fs=require("node:fs");
const path=require("node:path");
const dir=path.resolve(__dirname,"..");
const plugin=fs.readFileSync(path.join(dir,"main.js"));
const Module=require("node:module");
const oldLoad=Module._load;
Module._load=function(name,...rest){
 if(name==='obsidian')return require("../src/host/obsidian-shim.js");
 return oldLoad.call(this,name,...rest);
};
const {getBilibiliSearchUrl}=require("../src/instant-watch-router-service.js");
const {calcTopbarRequiredWidth,computeTopbarPriorityLevel}=require("../src/dashboard-2d-desk.js");
Module._load=oldLoad;
test("B站网页搜索 encodes one title parameter only",()=>{
 const titles=['葬送的芙莉莲','前 & 后 = A/B+C ?# 🎬', '日本語 / 100%「#1」', "A'()*"];
 for(const name of titles){
   const url=getBilibiliSearchUrl({name:' '+name+' ',filePath:"private/path",japaneseName:"ignore"});
   assert.equal(url,"https://search.bilibili.com/all?keyword="+encodeURIComponent(name));
   assert.deepEqual([...new URL(url).searchParams],[["keyword",name]]);
 }
});
test("Japanese and display fallback; never send paths or invalid titles",()=>{
 assert.equal(new URL(getBilibiliSearchUrl({name:" ",japaneseName:"星空",title:"No"})).searchParams.get('keyword'),'星空');
 assert.equal(new URL(getBilibiliSearchUrl({title:"记忆"})).searchParams.get('keyword'),'记忆');
 for(const bad of [null,undefined,{},{name:"  "},{name:123},{file:{basename:"private"}},{name:"\ud800"}])
   assert.equal(getBilibiliSearchUrl(bad),"");
});
test("Plugin release entry and distribution are byte-identical without legacy hall payload",()=>{
 assert.ok(plugin.equals(fs.readFileSync(path.join(dir,"dist","main.js"))));
 const text=plugin.toString().replace(/\\u([0-9a-fA-F]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16)));
 assert.match(text,/B站网页搜索/);
 assert.doesNotMatch(text,/潮汐藏书室|高分精选四柱|is-3d-entry|3D 原画展厅|3D 展厅|亚克力立牌|bangumi-3d-wrapper|atelier-roxy3d-widget|dashboard-3d-view|toggle3DBtn|enter3D|Dashboard3DSpace/);
});
test("Responsive toolbar no longer reserves a ghost button slot",()=>{
 for(let level=0;level<=7;level++){
  const clean=calcTopbarRequiredWidth(level);
  assert.equal(calcTopbarRequiredWidth(level,{enter3DFull:9999,enter3DCompact6:9999,enter3DCompact7:9999}),clean);
  assert.ok(Number.isFinite(clean)&&clean>0);
 }
 assert.equal(computeTopbarPriorityLevel(1920),0);
 assert.ok(computeTopbarPriorityLevel(360)>0);
});
