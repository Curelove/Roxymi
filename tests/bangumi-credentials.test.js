"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const Module = require("node:module");
const shim = require("../src/host/obsidian-shim.js");
let mergeSettingsThreeWay;
const original=Module._load;
let vault,sync;
try {
 Module._load=function(name,...args){if(name==="obsidian")return shim;return original.call(this,name,...args)};
 mergeSettingsThreeWay=require("../src/host/fs-vault.js").mergeSettingsThreeWay;
 vault=require("../src/bangumi-credentials.js");
 sync=require("../src/bangumi-sync-service.js");
}finally{Module._load=original}
const host="__BANGUMI_STANDALONE_BRIDGE__";
const clone=x=>JSON.parse(JSON.stringify(x));
function setup(t) {
 const raw={bangumiUserId:"42",bangumiSync:{accessToken:"legacy-fixture",verifiedUser:{id:42,username:"test"},autoPushOnEdit:true,pendingQueue:[{ownerId:42,subjectId:"128"}]}};
 const obs=new Map(),desk=new Map(),ls=new Map();let metadata=null;
 const store={data:raw},flags={};
 const obsApp={
  secretStorage:{
   getSecret:k=>{if(flags.read)throw Error();return obs.get(k)??null},
   setSecret:(k,v)=>{if(flags.put)throw Error();if(v)obs.set(k,v);else obs.delete(k)}
  },
  loadLocalStorage:()=>clone(metadata),saveLocalStorage:(id,val)=>{if(flags.pointer)throw Error();metadata=clone(val)}
 };
 const bridge={
  writeBangumiSecret:async(k,v)=>{if(flags.put)return false;desk.set(k,v);return true},
  readBangumiSecret:async k=>flags.read?null:desk.get(k),
  removeBangumiSecret:async k=>{if(flags.remove)return false;desk.delete(k);return true}
 };
 const desktopApp={vault:{adapter:{getBasePath:()=>"/fixture/isolated-vault"}}};
 const oldBridge=globalThis[host],before=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
 Object.defineProperty(globalThis,"localStorage",{value:{getItem:k=>ls.get(k),setItem:(k,v)=>ls.set(k,v),removeItem:k=>ls.delete(k)},configurable:true});
 t.after(()=>{
  if(oldBridge)globalThis[host]=oldBridge;else delete globalThis[host];
  if(before)Object.defineProperty(globalThis,"localStorage",before);else delete globalThis.localStorage;
 });
 async function open(desktop=false,app=desktop?desktopApp:obsApp) {
  if(desktop)globalThis[host]=bridge;else delete globalThis[host];
  const p={app,settings:clone(store.data),loadData:async()=>clone(store.data),
    async saveSettings(){const d=await vault.savePayload(this,this.settings);if(flags.save)throw Error();store.data=clone(d)},
    refresh(){this.settings=clone(store.data);vault.attach(this)}
  };
  await vault.initialize(p);return p;
 }
 return {open,desk,obs,ls,store,flags,bridge,get metadata(){return metadata}};
}
const id=42;
function verify(p,token,who=id) {
 return sync.verifyBangumiAccessToken(p,token,{requestFn:async r=>{
  assert.equal(r.method,"GET");assert.equal(new URL(r.url).pathname,"/v0/me");
  return {status:200,json:{id:who,username:"test"+who}}
 }})
}
test("legacy is suspended, explicit migration is lossless, host metadata has no bearer value",async t=>{
 const f=setup(t),before=clone(f.store.data);
 const p=await f.open();assert.equal(sync.hasConfiguredBangumiToken(p),false);
 assert.ok(vault.status(p).legacy);assert.equal(f.obs.size,0);
 assert.deepEqual(f.store.data,before);
 await p.saveSettings();assert.deepEqual(f.store.data,before);
 assert.ok((await verify(p,vault.candidate(p,""))).ok);
 assert.equal(f.obs.size,1);
 assert.ok(!JSON.stringify(f.metadata).includes("legacy-fixture"));
 assert.equal(f.store.data.bangumiSync.tokenStorageVersion,1);
 assert.equal(f.store.data.bangumiSync.accessToken,undefined);
 assert.equal(f.store.data.bangumiSync.verifiedUser,undefined);
 assert.ok(!JSON.stringify(p.settings).includes("legacy-fixture"));
 assert.equal(f.store.data.bangumiSync.pendingQueue[0].ownerId,42);
 assert.equal(p.settings.bangumiSync.autoPushOnEdit,false);
 p.settings.bangumiSync.autoPushOnEdit=true;await p.saveSettings();
 const next=await f.open();assert.equal(next.settings.bangumiSync.autoPushOnEdit,true);
 assert.equal(sync.hasConfiguredBangumiToken(next),true);
 vault.dispose(next);assert.equal(next.settings.bangumiSync.accessToken,"");
 assert.equal(f.obs.size,1);
});
test("desktop and Obsidian keep distinct secrets, preferences and disconnect state",async t=>{
 const f=setup(t);let a=await f.open();
 assert.ok((await verify(a,"obs-fixture")).ok);
 const b=await f.open(true);
 assert.equal(b.settings.bangumiSync.accessToken,"");
 assert.ok((await verify(b,"desk-fixture")).ok);
 assert.equal(f.desk.size,1);
 assert.match([...f.desk.keys()][0],/^bm-pat-42-[a-f0-9]{24}$/);
 assert.ok(![...f.ls.values()].join("").includes("desk-fixture"));
 b.settings.bangumiSync.autoPushOnEdit=true;await b.saveSettings();
 b.refresh();assert.equal(b.settings.bangumiSync.accessToken,"desk-fixture");
 const resumed=await f.open(true);assert.equal(resumed.settings.bangumiSync.autoPushOnEdit,true);
 a=await f.open();assert.equal(a.settings.bangumiSync.accessToken,"obs-fixture");
 assert.equal(a.settings.bangumiSync.autoPushOnEdit,false);
 await sync.disconnectBangumi(a);assert.equal(f.obs.size,0);
 assert.equal(f.desk.size,1);
 const again=await f.open(true);assert.equal(again.settings.bangumiSync.accessToken,"desk-fixture");
 assert.equal(again.settings.bangumiSync.autoPushOnEdit,true);
 await sync.disconnectBangumi(again);assert.equal(f.desk.size,0);
 assert.equal(f.store.data.bangumiSync.pendingQueue.length,1);
});
test("missing secret, failed read, and stale cleartext never reactivate a protected connection",async t=>{
 const f=setup(t),p=await f.open(true);assert.ok((await verify(p,"example")).ok);
 f.flags.read=true;f.store.data.bangumiSync.accessToken="discarded-legacy";
 const n=await f.open(true);
 assert.equal(n.settings.bangumiSync.accessToken,"");assert.equal(vault.candidate(n,""),"");
 assert.equal(sync.hasConfiguredBangumiToken(n),false);
 assert.match(vault.status(n).note,/失败/);
 await n.saveSettings();assert.equal(f.store.data.bangumiSync.accessToken,undefined);
 await sync.disconnectBangumi(n);assert.equal(f.desk.size,0);
});
test("malformed, mismatched, and disabled stores never leave new credentials in the vault",async t=>{
 const f=setup(t);const p=await f.open(false,{});
 assert.equal(vault.status(p).canVerify,false);
 assert.equal((await verify(p,"blocked")).ok,false);
 await p.saveSettings();assert.equal(f.store.data.bangumiSync.accessToken,"legacy-fixture");
 await sync.disconnectBangumi(p);assert.equal(f.store.data.bangumiSync.accessToken,undefined);
 const b=await f.open(true);assert.equal((await verify(b,"wrong",43)).ok,false);
 assert.equal(f.desk.size,0);
});
test("readback, write, metadata and settings failure clean staged keys and preserve the previous credential",async t=>{
 const f=setup(t),p=await f.open();assert.ok((await verify(p,"ok-fixture")).ok);
 const oldKey=f.metadata.key;
 for(const bit of ["put","read","pointer","save"]){
  f.flags[bit]=true;
  const result=await verify(p,"other-fixture");
  assert.equal(result.ok,false,bit);
  f.flags[bit]=false;
  assert.equal(f.obs.size,1,bit);assert.equal(f.obs.get(oldKey),"ok-fixture");
  assert.equal(f.metadata.key,oldKey);
  assert.equal((await f.open()).settings.bangumiSync.accessToken,"ok-fixture");
  assert.ok(!JSON.stringify(f.store.data).includes("-fixture"));
 }
});
test("externally migrated vault cannot be rolled back by a stale Obsidian settings write",async t=>{
 const f=setup(t),p=await f.open();
 f.store.data.bangumiSync={tokenStorageVersion:1,pendingQueue:[]};
 await assert.rejects(p.saveSettings());
 p.refresh();await p.saveSettings();
 assert.equal(f.store.data.bangumiSync.accessToken,undefined);
 assert.equal(vault.status(p).legacy,false);
});
test("switch during a pending desktop write discards the staged key",async t=>{
 const f=setup(t),p=await f.open(true);
 const put=f.bridge.writeBangumiSecret;
 f.bridge.writeBangumiSecret=async(k,v)=>{p.settings.bangumiUserId="58";return put(k,v)};
 assert.equal((await verify(p,"never-persist")).ok,false);
 assert.equal(f.desk.size,0);assert.equal(f.ls.size,0);
 assert.equal(f.store.data.bangumiSync.accessToken,"legacy-fixture");
});
test("disconnect reports an orphan on removal failure without restoring access",async t=>{
 const f=setup(t),p=await f.open(true);assert.ok((await verify(p,"saved")).ok);
 f.flags.remove=true;
 assert.match((await sync.disconnectBangumi(p)).warning,/撤销/);
 assert.equal((await f.open(true)).settings.bangumiSync.accessToken,"");
});

test("desktop three-way merge of the old shared settings preserves external migration and local edits",async t=>{
 const f=setup(t),base=clone(f.store.data),p=await f.open(true);
 p.settings.bangumiSync.protectLocalDecimalScore=true;
 const other=await f.open();assert.ok((await verify(other,"other-fixture")).ok);
 const result=mergeSettingsThreeWay(base,f.store.data,vault.payload(p,p.settings)).merged;
 assert.equal(result.bangumiSync.tokenStorageVersion,1);
 assert.equal(result.bangumiSync.accessToken,undefined);
 assert.equal(result.bangumiSync.protectLocalDecimalScore,true);
 p.settings=result;vault.attach(p);assert.equal(vault.status(p).legacy,false);
});

test("first connection never enables a writer until both durable saves finish",async t=>{
 const f=setup(t);
 f.store.data={bangumiUserId:"",bangumiSync:{pendingQueue:[]}};
 const p=await f.open();
 let release,entered;
 const waiting=new Promise(r=>entered=r);
 const held=new Promise(r=>release=r);
 p.saveSettings=async()=>{
   entered();await held;
   f.store.data=clone(await vault.savePayload(p,p.settings));
 };
 const pending=verify(p,"just-staged");
 await waiting;
 assert.equal(sync.hasConfiguredBangumiToken(p),false);
 assert.equal(sync.ensureBangumiSyncSettings(p).accessToken,"");
 assert.equal(sync.enqueueBangumiAutoPush(p,{subjectId:"128",state:"在看"},{score:9}),false);
 assert.ok(!JSON.stringify(p.settings).includes("just-staged"));
 release();assert.equal((await pending).ok,true);
 assert.equal(sync.hasConfiguredBangumiToken(p),true);
 assert.equal(p.settings.bangumiSync.autoPushOnEdit,false);
 assert.equal((await f.open()).settings.bangumiSync.accessToken,"just-staged");
});
test("pointer failure on first connection or migration preserves original data with no new key",async t=>{
 const f=setup(t);
 for(const pendingLegacy of [true,false]){
   if(!pendingLegacy)f.store.data={bangumiUserId:"",bangumiSync:{}};
   const snapshot=clone(f.store.data);
   const p=await f.open();f.flags.pointer=true;
   assert.equal((await verify(p,"not-saved")).ok,false);
   assert.equal(f.obs.size,0);assert.equal(f.metadata,null);
   assert.equal(sync.hasConfiguredBangumiToken(p),false);
   assert.equal(vault.status(p).legacy,pendingLegacy);
   assert.deepEqual(f.store.data,snapshot);f.flags.pointer=false;
 }
});
test("another host finishing migration during a verification blocks stale replacement",async t=>{
 const f=setup(t),p=await f.open(),b=await f.open();
 const gate=p.loadData;
 p.loadData=async()=>{
   assert.equal((await verify(b,"real-winner")).ok,true);
   return gate();
 };
 const outcome=await verify(p,"stale");
 assert.equal(outcome.ok,false);assert.equal(f.obs.size,1);
 assert.equal((await f.open()).settings.bangumiSync.accessToken,"real-winner");
});
test("old ID mismatch prevents an automatic write after the other host changes the shared account",async t=>{
 const f=setup(t);const p=await f.open();assert.ok((await verify(p,"chosen")).ok);
 p.settings.bangumiSync.autoPushOnEdit=true;await p.saveSettings();
 f.store.data.bangumiUserId="54";p.refresh();
 assert.equal(sync.hasConfiguredBangumiToken(p),false);
 assert.equal(sync.enqueueBangumiAutoPush(p,{subjectId:"128",state:"在看"},{score:9}),false);
});
