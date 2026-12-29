"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const Module=require("node:module");
const file=require.resolve("../src/downloader-adapters.js");
const original=Module._load;
const a="a".repeat(40), b="b".repeat(40), target=hash=>({infoHash:hash,magnetUrl:"magnet:?xt=urn:btih:"+hash});
const flux="http://127.0.0.1:17800/jsonrpc";
const qb="http://127.0.0.1:8080";
const plugin={settings:{aria2RpcPreset:"fluxdown",aria2RpcSecret:"fixture",qbWebUiUsername:"example",qbWebUiPassword:"local-test"}};
const response=(status,body,headers={})=>({status,text:typeof body==="string"?body:JSON.stringify(body),headers});
let adapter,fixture;
try{
 Module._load=function(id,parent,main){
  if(parent?.filename!==file)return original.call(this,id,parent,main);
  if(id==="obsidian")return {requestUrl:async o=>fixture(o)};
  if(id==="./platform-env.js")return {tryRequireNode:()=>null,isDesktopNodeAvailable:()=>false,isMobileEnv:()=>false};
  if(id==="./preference-cascade-service.js")return {resolveAnimePreferences:()=>({effective:{}})};
  throw Error("unmocked module "+id)
 };
 adapter=require(file);
}finally{Module._load=original;delete require.cache[file]}
const send=(adapterId,targets,options)=>adapter.dispatchDownloadTargets(plugin,{},targets,{adapterId,...options});
test("FluxDown uses aria2 RPC and endpoint changes never inherit another endpoint's token",async()=>{
 assert.equal(adapter.getEffectiveAria2RpcUrl(plugin),flux);
 assert.equal(adapter.rpcDisplayName(flux),"FluxDown");
 const seen=[];
 fixture=req=>{
  const {method,id,params}=JSON.parse(req.body);
  seen.push([req.url,method,params]);
  return response(200,{id,result:{version:"1.37.0"}})
 };
 assert.equal((await adapter.testDownloaderConnection(plugin,"aria2_rpc")).ok,true);
 assert.equal((await adapter.testDownloaderConnection(plugin,"aria2_rpc",{preset:"motrix"})).ok,true);
 assert.deepEqual(seen,[[flux,"aria2.getVersion",["token:fixture"]],["http://127.0.0.1:16800/jsonrpc","aria2.getVersion",[]]]);
 fixture=()=>response(200,{id:"stale",result:{version:"1.37.0"}});
 assert.equal((await adapter.testDownloaderConnection(plugin,"aria2_rpc")).ok,false)
});
test("RPC only confirms matching, nonempty receipts and preserves requested save directory",async()=>{
 let n=0;const packets=[];
 fixture=req=>{
  const data=JSON.parse(req.body);packets.push(data);
  const index=n++;
  return response(index===3?500:200,{id:index===0?"old":data.id,result:index===2?"":"gid"})
 };
 const res=await send("aria2_rpc",[a,b,"c","d"],{savePath:"/home/test"});
 assert.deepEqual(res.acceptedIndexes,[1]);assert.equal(res.dispatchedCount,1);assert.equal(res.failedCount,3);
 assert.deepEqual(packets[1].params,["token:fixture",[b],{dir:"/home/test"}]);
 assert.match(res.userNotice,/FluxDown/);
 assert.equal(adapter.buildAria2AddTorrentPayload("data").method,"aria2.addTorrent")
});
for(const [version,status,key] of [["legacy",200,"SID"],["5.2",204,"QBT_SID_8080"]]){
 test("qB "+version+" uses only the session cookie and validates the submission receipt",async()=>{
  const seen=[];
  fixture=req=>{
   seen.push(req);
   if(req.url.endsWith("/login"))return response(status,status===200?"Ok.":"",{"set-cookie":["proxy=test; Path=/",key+"=sample; Path=/; HttpOnly"]});
   return status===200?response(200,"Ok."):response(202,{success_count:0,pending_count:1,failure_count:0})
  };
  const res=await send("qb_webui",[target(a)]);
  assert.equal(res.ok,true);assert.equal(res.dispatchedCount,1);
  assert.equal(res.pendingCount,status===200?0:1);
  assert.equal(seen[0].url,qb+"/api/v2/auth/login");assert.equal(seen[1].headers.Cookie,key+"=sample")
 })
}
test("qB endpoint change does not send credentials, bad receipts never count as successful",async()=>{
 for(const receipt of [response(200,"<html></html>"),response(409,""),response(200,{success_count:2,pending_count:0,failure_count:0})]){
  const seen=[];fixture=req=>{seen.push(req);return receipt};
  const res=await send("qb_webui",[target(a)],{url:"http://localhost:8091"});
  assert.equal(res.ok,false);assert.equal(seen.length,1);assert.ok(seen[0].url.endsWith("/add"));assert.equal(seen[0].headers.Cookie,undefined)
 }
});
test("qB partial success maps hashes, not positional counts, to episodes",async()=>{
 const reply={success_count:1,pending_count:0,failure_count:1,added_torrent_ids:[b]};
 fixture=()=>response(200,reply);
 const run=()=>send("qb_webui",[target(a),target(b)],{username:"",password:""});
 assert.deepEqual((await run()).acceptedIndexes,[1]);delete reply.added_torrent_ids;
 assert.equal((await run()).ok,false);
});