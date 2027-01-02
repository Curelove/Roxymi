"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const fs=require("node:fs");
const path=require("node:path");
const data=require("../src/online-ratings-data");
const season="2022-10";
const row=(id,m=10)=>({id,type:2,date:"2022-"+m+"-08",name:"Work "+id,platform:"TV",
  rating:{total:55,score:8},locked:false,nsfw:false});
const page=(data,total=data.length,offset=0)=>({status:200,json:{total,data,offset}});
const memory=()=>{const map=new Map();return {setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)};};
const monthOf=q=>Number(new URL(q.url).searchParams.get("month"));
const offsetOf=q=>Number(new URL(q.url).searchParams.get("offset"));
const at=Date.UTC(2027,0,2);
test("a cold page of the monthly list can time out without losing later months or restarting the first pages",async()=>{
  const log=[];
  const report=[];
  let failed=false;
  const s=await data.fetchSeason(season,{quick:true,progress:p=>report.push(p),request:q=>{
    const m=monthOf(q),offset=offsetOf(q);
    log.push([m,offset]);
    if(m===10&&offset===0)return page([row(20)],2);
    if(m===10&&!failed){failed=true;throw Error("Error invoking remote method 'bm:request-url': Request timeout");}
    return page([row(m,m)],m===10?2:1,offset);
  }});
  assert.deepEqual(log,[[10,0],[10,1],[11,0],[12,0],[10,1]]);
  assert.equal(report.at(-1).retry,true);
  assert.equal(s.months,3);
  assert.equal(s.reason,"");
  assert.equal(s.seen,4);
  assert.equal(s.total,4);
  assert.equal(s.items.length,4);
});
test("gateway timeout on the first month is retried once after successful progress, HTTP 429 always stops",async()=>{
  const log=[];
  const run=status=>data.fetchSeason(season,{quick:true,request:q=>{
    const m=monthOf(q);log.push(m);
    if(m===10)return {status:504};
    if(m===11&&status===429)return {status};
    return page([row(m,m)]);
  }});
  const s=await run(200);
  assert.equal(s.reason,"timeout");
  assert.equal(s.months,2);
  assert.deepEqual(log,[10,11,12,10]);
  log.length=0;
  assert.equal((await run(429)).reason,"limited");
  assert.deepEqual(log,[10,11,12]);
});
test("official preview is anonymous, scoped to one exact quarter, rate limited, and never a complete season",async()=>{
  const calls=[];
  const cfg={quick:true,now:()=>at,request:q=>{
    calls.push(q);
    if(q.method==="GET")return {status:504};
    return page([row(21),row(21),{...row(30),nsfw:true},row(39,12),{...row(12),date:"2023-01-01"}],265);
  }};
  const s=await data.fetchSeason(season,cfg);
  assert.equal(calls.length,4);
  const sample=calls.at(-1);
  assert.equal(sample.method,"POST");
  assert.deepEqual(Object.keys(sample.headers).sort(),["Accept","Content-Type","User-Agent"]);
  assert.equal(sample.url,"https://api.bgm.tv/v0/search/subjects?limit=20&offset=0");
  assert.deepEqual(JSON.parse(sample.body),{keyword:"",sort:"heat",filter:{type:[2],air_date:[">=2022-10-01","<=2022-12-31"]}});
  assert.equal(s.source,"heat");
  assert.equal(s.months,0);
  assert.equal(s.reason,"timeout");
  assert.deepEqual(s.items.map(x=>x.id),[21,39]);
  assert.equal(data.isFresh(s,at),false);
  const cache=memory();
  assert.ok(data.rememberSeason(cache,s,at));
  assert.deepEqual(data.readSeason(cache,season,at),s);
  assert.equal(data.rememberSeason(cache,{...s,reason:"",months:3,pages:3,total:5},at),false);
  const full=await data.fetchSeason(season,{request:q=>page([row(monthOf(q),monthOf(q))]),now:()=>at+1});
  assert.ok(data.rememberSeason(cache,full,at+1));
  assert.ok(data.rememberSeason(cache,{...s,at:at+2,items:s.items.map(i=>({...i,at:at+2}))},at+2));
  assert.deepEqual(data.readSeason(cache,season,at+2),full);
});
test("preview deduplication distinguishes different date filters on the same search URL",async()=>{
  const bodies=[];
  const request=async q=>{
    if(q.method==="GET")return {status:503};
    const range=JSON.parse(q.body).filter.air_date;
    bodies.push(range);
    await new Promise(done=>setImmediate(done));
    return page([{...row(7),date:range[0].slice(2)}]);
  };
  const results=await Promise.all(["2022-10","2022-04","2022-10"].map(key=>data.fetchSeason(key,{quick:true,request})));
  assert.equal(bodies.length,2);
  assert.deepEqual(results.map(s=>s.items[0].date),["2022-10-01","2022-04-01","2022-10-01"]);
  assert.deepEqual(bodies.find(a=>a[0]===">=2022-04-01"),[">=2022-04-01","<=2022-06-30"]);
});
test("a user cancellation or 429 during a search cannot enqueue more calls or show late results",async()=>{
  let calls=0,active=true,updates=0;
  const opts={active:()=>active,quick:true,progress:q=>{if(q.partial)updates++;},request:q=>{
    calls++;
    if(q.method==="GET")throw Error("offline");
    active=false;
    return page([row(31)]);
  }};
  await assert.rejects(data.fetchSeason(season,opts),{code:"cancelled"});
  assert.equal(calls,2);
  assert.equal(updates,0);
  calls=0;
  const request=q=>{calls++; return {status:q.method==="GET"?503:429};};
  assert.equal((await data.fetchSeason(season,{quick:true,request})).reason,"limited");
  const n=calls;
  assert.equal((await data.fetchSeason(season,{quick:true,request})).reason,"limited");
  assert.equal(calls,n);
});
test("desktop timeout exception is confined to monthly GET listings",async()=>{
  const src=fs.readFileSync(path.join(__dirname,"..","desktop","electron-main.js"),"utf8");
  const fn=src.slice(src.indexOf("async function executeMainRequestUrl("),src.indexOf("/* ==================== IPC Registration"));
  async function delay(url,method="GET") {
    let timer;
    const request=()=>({on(){},end(){},setHeader(){},abort(){}});
    const launch=new Function("net","setTimeout","clearTimeout",fn+"\nreturn executeMainRequestUrl;")({request},(cb,ms)=>{timer=ms;queueMicrotask(cb);},()=>{});
    await assert.rejects(launch({url,method}),/Request timeout/);
    return timer;
  }
  const url="https://api.bgm.tv/v0/subjects?type=2&year=2022&month=10&sort=date&limit=50&offset=50";
  assert.equal(await delay(url),65000);
  for(const testURL of [url.replace("api.bgm.tv","api.bgm.tv.example.org"),url.replace("limit=50","limit=20"),url.replace("month=10","month=13"),url+"&other=1","https://api.bgm.tv/v0/subjects/328609"])assert.equal(await delay(testURL),28000);
  assert.equal(await delay(url,"POST"),28000);
});
