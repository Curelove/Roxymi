"use strict";
const assert=require("node:assert/strict");
const {test}=require("node:test");
const fs=require("node:fs");
const os=require("node:os");
const http=require("node:http");
const path=require("node:path");
const deps={fs,os,http,path,crypto:require("node:crypto"),buffer:require("node:buffer"),stream:require("node:stream")};
// Desktop dependency stub is scoped to this test process. All actual listeners
// below explicitly bind to 127.0.0.1 and never use a physical interface.
const env=require.resolve("../src/platform-env.js");
const original=require.cache[env];
const platform={tryRequireNode:key=>deps[key]};
require.cache[env]={exports:platform,loaded:true};
const {canShareEpisodes,interfaces,sameLan,rangeOf,selectEpisode,startEpisodeShare,startLanService,qrCells}=require("../src/mobile-episode-share");
test.after(()=>{if(original)require.cache[env]=original;else delete require.cache[env];});
const row=(address,netmask="255.255.255.0")=>({address,netmask,internal:false});
const wifi={name:"Wi-Fi",...row("192.168.31.9")};

test("private physical IPv4 only, excludes proxies, peers on other subnets and self",()=>{
 const list=interfaces({networkInterfaces(){return {
  "Wi-Fi":[wifi,row("203.0.113.5"),row("169.254.4.3"),row("198.18.0.1"),row("::1")],
  Ethernet:[row("10.20.1.13"),row("172.31.4.12"),row("172.32.4.1"),row("10.2.1.1","255.0.255.0")],
  "vEthernet (WSL)":[row("192.168.80.1")],Tailscale:[row("10.10.0.1")],VPN:[row("10.1.0.2")]
 };}});
 assert.deepEqual(list.map(r=>r.address),["192.168.31.9","10.20.1.13","172.31.4.12"]);
 assert.ok(sameLan(wifi,"192.168.31.5"));
 for(const p of ["192.168.31.9","192.168.31.255","192.168.31.0","192.168.32.1","127.0.0.1","::1","invalid","192.168.31.411"])assert.equal(sameLan(wifi,p),false);
 assert.ok(canShareEpisodes());platform.tryRequireNode=()=>null;assert.equal(canShareEpisodes(),false);platform.tryRequireNode=key=>deps[key];
});
test("single byte range syntax including suffixes",()=>{
 assert.deepEqual(rangeOf("bytes=0-1",5),[0,1]);
 assert.deepEqual(rangeOf("bytes=-2",5),[3,4]);
 assert.deepEqual(rangeOf("bytes=3-",5),[3,4]);
 assert.deepEqual(rangeOf("bytes=0-500",5),[0,4]);
 for(const s of ["bytes=5-","bytes=-0","bytes=-","bytes=1-0","bytes=1-2,4-5","units=3-4","bytes=0-9007199254740992"]) assert.equal(rangeOf(s,5),null);
});
function fixture(t) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"rx-episode-"));
 const raw=path.join(dir,"测试 藏书 第3集.mp4");
 const body=Buffer.alloc(510217,73);
 body.writeUInt32BE(24);body.write("ftypisom",4,"latin1");
 fs.writeFileSync(raw,body);
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return {dir,raw,body};
}
function request(url,method="GET",headers={}) {
 const u=new URL(url);assert.equal(u.hostname,"127.0.0.1");
 return new Promise((resolve,reject)=>{
  const req=http.request(url,{method,headers,agent:false,timeout:3500},res=>{
   const parts=[];
   res.on("data",c=>parts.push(c));
   res.on("error",reject);
   res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,data:Buffer.concat(parts)}));
  });
  req.on("error",reject);req.on("timeout",()=>req.destroy(Error("timeout")));req.end();
 });
}
test("filters non-video paths, directories and misleading extensions before listening",async t=>{
 const {dir,raw}=fixture(t);
 const bogus=path.join(dir,"data.json.mp4");
 fs.writeFileSync(bogus,'{"private":true}');
 const fakeDir=path.join(dir,"fake.mkv");fs.mkdirSync(fakeDir);
 for(const item of [fakeDir,dir,bogus,"test.mp4","https://example.invalid/file.mp4","//host/share/ep.mp4","\\\\host\\folder\\file.mp4","x.mp4:ads","data.json"])await assert.rejects(selectEpisode(item,deps));
 const f=await selectEpisode(raw,deps);
 try{
  await assert.rejects(startEpisodeShare(f,null,{localOnly:true}));
  await assert.rejects(startEpisodeShare(f,null,{localOnly:true,confirmed:true,ttl:Infinity}));
  await assert.rejects(startEpisodeShare(f,{name:"not an adapter",address:"0.0.0.0"},{confirmed:true}));
 }finally{await f.handle.close();}
});
test("actual loopback transfer, no path, HEAD/resume, malformed requests, manual stop and expiry",async t=>{
 const {raw,body}=fixture(t);
 const local=async ttl=>startEpisodeShare(await selectEpisode(raw,deps),null,{confirmed:true,localOnly:true,ttl});
 const s=await local(15000);
 try{
  const u=new URL(s.url);
  assert.match(u.pathname,/^\/[\w-]{43}$/);
  assert.equal(s.connected,false);
  assert.equal((await request(s.url+"?file=other")).status,404);
  assert.equal((await request(u.origin+"/")).status,404);
  assert.equal((await request(s.url,"GET",{Host:"example.invalid"})).status,404);
  assert.equal((await request(s.url,"GET",{"X-Forwarded-For":"127.0.0.1"})).status,404);
  assert.equal((await request(s.url,"GET",{Origin:"https://example.invalid"})).status,404);
  assert.equal((await request(s.url,"POST")).status,405);
  const head=await request(s.url,"HEAD");
  assert.equal(head.status,200);assert.equal(head.data.length,0);assert.equal(+head.headers["content-length"],body.length);
  assert.equal(head.headers["content-disposition"],'attachment; filename="episode.mp4"');
  assert.match(head.headers["cache-control"],/no-store/);
  assert.doesNotMatch(JSON.stringify(head.headers),/rx-episode|藏书|%E/);
  assert.equal(s.connected,false);
  const invalid=await request(s.url,"GET",{Range:"bytes=999999-"});
  assert.equal(invalid.status,416);assert.equal(invalid.headers["content-range"],"bytes */"+body.length);
  const [a,b]=await Promise.all(["bytes=123-159999","bytes=-901"].map(Range=>request(s.url,"GET",{Range})));
  assert.equal(a.status,206);assert.deepEqual(a.data,body.subarray(123,160000));assert.deepEqual(b.data,body.subarray(-901));
  assert.equal(a.headers["content-range"],"bytes 123-159999/"+body.length);
  assert.deepEqual((await request(s.url)).data,body);
  assert.equal(s.connected,true);
 }finally{s.stop();s.stop();}
 assert.ok(s.closed);await assert.rejects(request(s.url));
 const second=await local(60);
 assert.notEqual(new URL(s.url).pathname,new URL(second.url).pathname);
 await new Promise(resolve=>setTimeout(resolve,150));
 assert.ok(second.closed);await assert.rejects(request(second.url));
});
test("QR bytes are encoded locally in a fixed 33 by 33 matrix",()=>{
 const rows=qrCells("http://192.168.110.252:65533/"+"gA1xt_7496".repeat(4)+"9Zx");
 assert.equal(rows.length,33);
 assert.ok(rows.every(row=>row.length===33&&row.every(n=>typeof n==="boolean")));
 assert.ok(rows[0].slice(0,7).every(Boolean));
 assert.throws(()=>qrCells("x".repeat(79)));
});

test("optional phone return channel accepts only JSON from the same pinned page",async()=>{
 let stopped=0,requests=0;
 const share=await startLanService(null,{
  confirmed:true,allowPost:true,localOnly:true,
  onStop(){stopped++;},
  async handle(req,res){
   requests++;
   let text="";
   for await(const chunk of req)text+=chunk;
   res.end(req.method==="POST"?text:"paired");
  }
 });
 try{
  const Origin=new URL(share.url).origin;
  const send=(origin=Origin,type="application/json",body="{}")=>new Promise((resolve,reject)=>{
   const r=http.request(share.url,{method:"POST",headers:{Origin:origin,"Content-Type":type,"Content-Length":body.length},agent:false},res=>{
    let data="";res.on("data",c=>data+=c);res.on("end",()=>resolve([res.statusCode,data]));
   });
   r.on("error",reject);r.end(body);
  });
  assert.deepEqual(await send(),[403,""]);
  assert.equal((await request(share.url)).data.toString(),"paired");
  assert.deepEqual(await send("https://example.invalid"),[404,""]);
  assert.deepEqual(await send("null"),[404,""]);
  assert.deepEqual(await send(Origin,"text/plain"),[403,""]);
  assert.deepEqual(await send(),[200,"{}"]);
  assert.equal(requests,2);
 }finally{share.stop();share.stop();}
 assert.equal(stopped,1);
});
