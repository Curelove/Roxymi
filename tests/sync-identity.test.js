"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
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

const {ensureBangumiSyncSettings:config,verifyBangumiAccessToken:verify,
       enqueueBangumiAutoPush:enqueue,flushBangumiPendingQueue:flush,
       fetchBangumiUserCollections:collections,stopBangumiSyncService:stop}=sync;

const sample = {subjectId:"104", name:"本地测试", state:"在看"};
const me = id => ({status:200,json:{id,username:"fake"+id}});
const known = (id,score) => ({ownerId:id,subjectId:"104",patch:{score},queuedAtMs:id});
function fixture(id=11) {
  return {settings:{bangumiUserId:String(id), bangumiSync:{
    accessToken:"fixture"+id, verifiedUser:{id,username:"fake"+id},
    autoPushOnEdit:true, pendingQueue:[]
  }},saveSettings:async()=>{}};
}
function connect(p,id) {
  return verify(p,"fixture"+id,{requestFn:async req=>{
    assert.equal(new URL(req.url).pathname,"/v0/me"); assert.equal(req.method,"GET");
    return me(id);
  }});
}

test("switching accounts keeps independent updates and quarantines unassigned records",async t=>{
  const p=fixture(),cfg=config(p);
  t.after(()=>stop(p));
  cfg.pendingQueue.push({subjectId:"104",patch:{score:7,comment:"不发送"}});
  assert.equal(enqueue(p,sample,{score:8}),true);
  assert.equal((await connect(p,22)).ok,false);
  assert.equal(cfg.verifiedUser.id,11);
  p.settings.bangumiUserId="22";
  assert.equal(enqueue(p,sample,{score:4}),false);
  assert.equal((await connect(p,22)).ok,true);
  assert.equal(cfg.autoPushOnEdit,false);
  assert.equal(p._bmSyncFlushTimer,null);
  cfg.autoPushOnEdit=true;
  assert.equal(enqueue(p,sample,{score:5.2}),true);
  assert.equal(enqueue(p,sample,{score:6.2}),true);
  assert.deepEqual(cfg.pendingQueue.map(q=>q.ownerId),[0,11,22]);
  const writes=[];
  const opts={silentNotice:true,requestFn:async req=>{
    writes.push([req.method,req.headers.Authorization,JSON.parse(req.body)]);
    return {status:204};
  }};
  assert.equal((await flush(p,opts)).remaining,2);
  assert.deepEqual(writes,[["PATCH","Bearer fixture22",{rate:6}]]);
  p.settings.bangumiUserId="11";
  await connect(p,11);
  assert.equal((await flush(p,opts)).remaining,1);
  assert.deepEqual(writes[1],["PATCH","Bearer fixture11",{rate:8}]);
  assert.equal(sync.queueSummary(p).legacy,1);
  assert.equal((await flush(p,opts)).pushed,0);
  assert.equal(writes.length,2);
  assert.equal(cfg.pendingQueue[0].patch.comment,"不发送");
});

test("no action on unverified or changed identities, including pre-upgrade token mismatch",async t=>{
  const p=fixture(),cfg=config(p);
  t.after(()=>stop(p));
  cfg.pendingQueue.push(known(11,5));
  const sent=[];
  const opts={silentNotice:true,requestFn:async r=>{sent.push(r.method);return me(22)}};
  assert.equal((await flush(p,opts)).remaining,1);
  assert.deepEqual(sent,["GET"]);
  cfg.verifiedUser=null;
  assert.equal(enqueue(p,sample,{score:8}),false);
  assert.equal((await flush(p,opts)).pushed,0);
  assert.equal((await sync.pushSubjectCollectionToBangumi(p,sample,{score:8},opts)).ok,false);
  assert.deepEqual(sent,["GET"]);
  assert.equal(cfg.pendingQueue.length,1);
});

test("failed replacement or out-of-order verification cannot change a good account",async()=>{
  const p=fixture(),cfg=config(p);
  const previous=cfg.accessToken;
  for(const status of [401,403,500]) {
    assert.equal((await verify(p,"fictional",{requestFn:async()=>({status})})).ok,false);
    assert.equal(cfg.verifiedUser.id,11);
    assert.equal(cfg.accessToken,previous);
  }
  let resolve;
  const old=verify(p,"slow-change",{requestFn:()=>new Promise(r=>{resolve=r})});
  await connect(p,11);resolve(me(11));
  assert.equal((await old).ok,false);
  assert.equal(cfg.accessToken,previous);
  const stillWorking=verify(p,"slow-after-disconnect",{requestFn:()=>new Promise(r=>{resolve=r})});
  await sync.disconnectBangumi(p);resolve(me(11));
  assert.equal((await stillWorking).ok,false);
  assert.equal(cfg.accessToken,"");
  assert.equal(cfg.verifiedUser,null);
  assert.equal(cfg.autoPushOnEdit,false);
});

test("switching during a 404 fallback never creates a collection for another account",async()=>{
  const p=fixture(),cfg=config(p);
  cfg.pendingQueue.push(known(11,5));
  await connect(p,11);
  const methods=[];
  const req=async r=>{
    methods.push(r.method);
    p.settings.bangumiUserId="22";
    await connect(p,22);
    return {status:404};
  };
  await flush(p,{requestFn:req,silentNotice:true});
  assert.deepEqual(methods,["PATCH"]);
  assert.deepEqual(cfg.pendingQueue.map(q=>q.ownerId),[11]);
});

test("automatic flush stops when disabled during the identity check, manual retry still works",async()=>{
  const p=fixture(),cfg=config(p);
  cfg.pendingQueue.push(known(11,5));
  const methods=[];
  const opts={silentNotice:true,requestFn:async r=>{
    methods.push(r.method); cfg.autoPushOnEdit=false;
    return r.method==="GET"?me(11):{status:204};
  }};
  assert.equal((await flush(p,{...opts,automatic:true})).remaining,1);
  assert.deepEqual(methods,["GET"]);
  assert.equal((await flush(p,opts)).pushed,1);
  assert.deepEqual(methods,["GET","PATCH"]);
});

test("queue normalization preserves old records, including a backlog over 200 items",()=>{
  const p=fixture();
  p.settings.bangumiSync.pendingQueue=Array.from({length:217},(_,i)=>({subjectId:String(i+1),patch:{score:8}}));
  assert.equal(sync.queueSummary(p).legacy,217);
  assert.equal(config(p).pendingQueue.length,217);
});

test("manual queue review never preselects a write, uses current records, hides another account's queue",async()=>{
  const original=globalThis.__BangumiManagerModal;
  globalThis.__BangumiManagerModal=class {open(){}};
  try {
    const p=fixture();
    config(p).pendingQueue=[known(22,5),{subjectId:"4",patch:{score:9}}];
    const modal=sync.openBangumiSyncReconcileModal(p,{
      localItemsOverride:[sample,{...sample,subjectId:"4",personalScore:7}],
      remoteCollectionsOverride:[]
    });
    await modal.loadData();
    modal.filterKey="unassigned";
    assert.deepEqual(modal.getVisibleEntries().map(e=>e.subjectId),["4"]);
    assert.equal(modal.getVisibleEntries()[0].localItem.personalScore,7);
    assert.equal(modal.getSelectedSummary().total,0);
  } finally {globalThis.__BangumiManagerModal=original}
});

test("a failed later page, a duplicate, a truncated list, and a changed identity block reconciliation",async()=>{
  const p=fixture();
  const batch=Array.from({length:50},(_,i)=>({subject_id:i+1,type:3}));
  const good={status:200,json:{data:batch,total:51}};
  const last={status:200,json:{data:[{subject_id:51,type:3}],total:51}};
  const series=(next,opts={})=>collections(p,{...opts,requestFn:async req=>{
    assert.equal(req.method,"GET");
    return new URL(req.url).searchParams.get("offset")==="0"?good:next;
  }});
  assert.equal((await series(last)).length,51);
  await assert.rejects(series({status:503}),/第 2 页/);
  await assert.rejects(series({status:200,json:{data:[],total:51}}),/未读取完整/);
  await assert.rejects(series(good),/未读取完整/);
  await assert.rejects(series(last,{maxPages:1}),/未读取完整/);
  await assert.rejects(collections(p,{requestFn:async()=>{p.settings.bangumiUserId="88";return good;}}),/账号信息已变化/);
});

test("a user id without a token can still read public collections",async()=>{
  const p={settings:{bangumiUserId:"11"}};
  let sent;
  const out=await collections(p,{requestFn:async req=>{
    sent=req;
    return {status:200,json:{total:1,data:[{subject_id:111,type:2}]}};
  }});
  assert.equal(sent.headers.Authorization,undefined);
  assert.equal(out[0].subjectId,"111");
});
