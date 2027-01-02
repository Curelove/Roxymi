"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { expectCreate, takeCreate, startEpisode, finishImport } = require("../src/library-arrival");
const {Component} = require("../src/host/obsidian-shim");
test("multiple echoes of the created revision are coalesced but edits and other vaults survive", () => {
  const a={}, b={};
  const expire=expectCreate(a,"folder/title.md","first");
  assert.equal(takeCreate(b,"folder/title.md","first"),false);
  assert.equal(takeCreate(a,"other/title.md","first"),false);
  for(let i=0;i<2;i++)assert.equal(takeCreate(a,"folder/title.md","first"),true);
  assert.equal(takeCreate(a,"folder/title.md","edited"),false);
  assert.equal(takeCreate(a,"folder/title.md","first"),false);
  const release=expectCreate(a,"folder/title.md","second");
  expire();
  assert.equal(takeCreate(a,"folder/title.md","second"),true);
  release();
  assert.equal(takeCreate(a,"folder/title.md","second"),false);
});
test("online viewing resumes unfinished shows, replays completed shows, leaves progress untouched", () => {
  for (const [state,watchedEpisodes,totalEpisodes,n] of [
      ["在看",5,12,6],["已看",12,12,1],["想看",0,0,1],["搁置",1,null,2],["已看",12,0,1],["在看",12,12,1]
  ]) assert.equal(startEpisode(Object.freeze({state,watchedEpisodes,totalEpisodes})),n);
});
test("host waits for async setup exactly once, including when reloaded",async()=>{
  const c = new Component();
  let count=0;
  c.onload=async()=>{await new Promise(r=>setImmediate(r));count++;};
  await c.load(); assert.equal(count,1);
  await c.load(); assert.equal(count,1);
  c.unload(); await c.load(); assert.equal(count,2);
});
test("if the display fails after saving, report the saved note without retrying creation",async()=>{
  const notices=[];
  let fallback=0,read=0;
  const doc={querySelectorAll:()=>[]};
  const plugin={app:{workspace:{activeLeaf:{view:{containerEl:{ownerDocument:doc}}}}},
    collectDashboardItems:async()=>{read++;throw Error("not yet indexed");},refreshOpenDashboardViews:async()=>{fallback++;}};
  await finishImport(plugin,{file:{path:"x.md"},filePath:"x.md"},"夏天",class {constructor(text){notices.push(text);}});
  assert.deepEqual([read,fallback,notices],[1,1,["已收录《夏天》"]]);
});

test("desktop disk watcher recognizes late duplicates and immediate same-length external changes",async t=>{
  const Module=require("node:module"), load=Module._load;
  let StandaloneVault;
  try {
    Module._load=function(id,...args){return id==="obsidian" ? require("../src/host/obsidian-shim") : load.call(this,id,...args);};
    ({StandaloneVault}=require("../src/host/fs-vault"));
  } finally {Module._load=load;}
  const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"rx-vault-test-"));
  const name="进度.md",full=path.join(tmp,name);
  t.after(()=>{if(fs.existsSync(full))fs.unlinkSync(full);fs.rmdirSync(tmp);});
  const vault=new StandaloneVault({basePath:tmp});
  assert.equal(vault.adapter.getBasePath(),tmp);
  assert.equal(vault.adapter.inMemory,false);
  const events=[], check=()=>vault._handleDiskChange(name,(kind,f)=>events.push([kind,f.path]));
  const file=await vault.create(name,"第一集");
  vault._selfWritingPaths.clear();
  check();check();
  assert.deepEqual(events,[]);
  fs.writeFileSync(full,"第二集");
  assert.equal(await vault.read(file),"第二集"); // other subscribers may already have repopulated the cache
  check();
  assert.deepEqual(events,[["modify",name]]);
  await vault.modify(file,"第三集");
  check();
  fs.writeFileSync(full,"第四集");
  check();
  assert.equal(events.length,2);
  assert.equal(await vault.cachedRead(file),"第四集");
  fs.unlinkSync(full);
  check();
  assert.deepEqual(events[2],["delete",name]);
});
