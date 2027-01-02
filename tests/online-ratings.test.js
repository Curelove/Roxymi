"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const data = require("../src/online-ratings-data.js");

const now = Date.UTC(2026,11,24,12);
const period = "2026-10";
const at = () => now;
function wrap(rows, total = rows.length, extra = {}) {
  return {status:200, json:{data:rows,total,...extra}};
}
function monthly(id, month = 10, score = 8, total = 100, opts = {}) {
  return {id,type:2,locked:false,nsfw:false,name_cn:"作品 "+id,name:"Work "+id,
    date:"2026-"+String(month).padStart(2,"0")+"-22",platform:"TV",rating:{score,total},...opts};
}
const monthOf = req => Number(new URL(req.url).searchParams.get("month"));
const pageOf = req => Number(new URL(req.url).searchParams.get("offset"));
const fetch = (request, opts) => data.fetchSeason(period,{now:at,request,...opts});
function store() {
  const memory = new Map();
  return {memory, getItem:k=>memory.get(k), setItem:(k,v)=>memory.set(k,v)};
}

test("quarter boundaries include leap days and year rollovers, and monthly requests contain no library fields",async()=>{
  assert.equal(data.currentSeason(new Date(2025,0,1)),"2025-01");
  assert.equal(data.currentSeason(new Date(2025,2,31)),"2025-01");
  assert.equal(data.currentSeason(new Date(2025,3,1)),"2025-04");
  assert.equal(data.currentSeason(new Date(2025,8,30)),"2025-07");
  assert.equal(data.currentSeason(new Date(2025,11,31)),"2025-10");
  assert.equal(data.periodOf("2024-02-29"),"2024-01");
  assert.equal(data.periodOf("2025-02-29"),"");
  assert.equal(data.periodOf("2025-13-01"),"");
  assert.equal(data.periodOf("2024-06-30"),"2024-04");
  assert.equal(data.periodOf("2024-07-01"),"2024-07");
  assert.equal(data.periodOf("2024-12-31"),"2024-10");
  const seen = [], calls = [];
  const result = await fetch(req=>{
    assert.deepEqual(Object.keys(req).sort(),["headers","method","throw","url"]);
    assert.equal(req.method,"GET");
    assert.deepEqual(Object.keys(req.headers).sort(),["Accept","User-Agent"]);
    assert.match(req.url,/^https:\/\/api\.bgm\.tv\/v0\/subjects\?type=2&year=2026&month=1[012]&sort=date&limit=50&offset=(0|50)$/);
    const month = monthOf(req), offset = pageOf(req);
    calls.push([month,offset]);
    if (month === 10) {
      const rows = Array.from({length:51},(_,i)=>monthly(i+1));
      return wrap(rows.slice(offset,offset+50),rows.length,{offset});
    }
    return wrap(month===11 ? [monthly(52,month)] : []);
  },{onPage:rows=>seen.push(...rows.map(x=>x.id))});
  assert.deepEqual(calls,[[10,0],[10,50],[11,0],[12,0]]);
  assert.equal(result.months,3);
  assert.equal(result.seen,52);
  assert.equal(result.items.length,52);
  assert.deepEqual(seen,result.items.map(row=>row.id));
  assert.equal(result.reason,"");
});

test("local drawer jumps by exact air date and ID, including December where the shelf label is next year",()=>{
  const target = airDate => data.localTarget({subjectId:"42",airDate,year:2027,season:"01月新番"},2026);
  for (const value of ["2026年12月31日","2026年12月","2026-12-31","2026/12/1","2026-12"]) {
    assert.deepEqual(target(value),{key:"2026-10",id:42});
  }
  assert.deepEqual(target("2024年2月29日（四）"),{key:"2024-01",id:42});
  assert.deepEqual(target("2024-09-30"),{key:"2024-07",id:42});
  for (const value of ["","未知","2025-13","2025-02-29","2025-04-abc","2026","2029-01"]) {
    assert.equal(target(value),null);
  }
  assert.equal(data.localTarget({name:"My own",airDate:"2024-08-30"}),null);
});

test("after a successful first page at most two public pages overlap, progress is explicitly provisional",async()=>{
  let working=0, peak=0;
  const progress=[];
  const result = await fetch(async req=>{
    working++;
    peak = Math.max(peak,working);
    await new Promise(resolve=>setImmediate(resolve));
    working--;
    return wrap([monthly(monthOf(req),monthOf(req))]);
  },{progress:r=>progress.push(r)});
  assert.equal(peak,2);
  assert.deepEqual(progress.map(obj=>obj.loading),[[10],[11,12]]);
  assert.equal(progress[1].partial.months,1);
  assert.ok(progress[1].partial.reason);
  assert.equal(result.reason,"");
  assert.equal(result.months,3);
});

test("shared anonymous requests deduplicate while in flight; no invalid offset or user-controlled URL",async()=>{
  let count=0;
  const request = q => {
    count++;
    assert.equal(q.url,"https://api.bgm.tv/v0/subjects?type=2&sort=rank&limit=24&offset=120");
    return Promise.resolve(wrap([],0,{offset:120,limit:24}));
  };
  const props = {sort:"rank",limit:24,offset:120,url:"https://other.invalid",library:["secret"]};
  const [a,b] = await Promise.all([data.requestSubjects(props,request),data.requestSubjects(props,request)]);
  assert.equal(count,1);
  assert.deepEqual(a,b);
  await data.requestSubjects(props,request);
  assert.equal(count,2);
  for (const invalid of [{limit:51},{limit:0},{offset:-1},{sort:"other"},{month:10},{year:2026,month:13},{year:"2026",month:10}]) {
    await assert.rejects(data.requestSubjects(invalid,request),{code:"query"});
  }
  await assert.rejects(data.fetchSeason("2026-11",{request}),{code:"query"});
  assert.equal(count,2);
});

test("non-public, malformed, invalid-month or repeated subjects are excluded and raw counts remain traceable",async()=>{
  const raws = [
    monthly(3),monthly(3),monthly(4,10,8,100,{nsfw:true}),monthly(5,10,8,100,{locked:true}),
    monthly(6,10,8,100,{type:1}),monthly(-1),monthly(7,12),monthly(8,10,8,100,{date:null}),
    monthly(9,10,8,100,{date:"2026-10-32"}),monthly(10,10,8,100,{name:"",name_cn:""}),
    monthly(11,10,8,100,{nsfw:undefined}),monthly(12,10,8,100,{name_cn:"\u0000\n安全演示",images:{common:"https://other.invalid"}})
  ];
  const result = await fetch(req=>wrap(monthOf(req)===10?raws:[]));
  assert.equal(result.seen,raws.length);
  assert.equal(result.total,raws.length);
  assert.deepEqual(result.items.map(r=>r.id),[3,12]);
  assert.equal(result.items[1].title,"安全演示");
  assert.ok(!JSON.stringify(result.items).includes("other.invalid"));
});

test("ranking uses public one-decimal ties, at least N votes including equality, and distinguishes missing from low",async()=>{
  const rows = [
    monthly(1,10,7.8,50),monthly(2,10,7.8,51),monthly(3,10,7.7,99),
    monthly(4,10,9.9,49),monthly(5,10,0,0),monthly(6,10,8.1,null),
    monthly(7,10,8,90,{platform:"WEB"}),monthly(8,10,8.1,0),monthly(9,10,11,100)
  ];
  const season = await fetch(req=>wrap(monthOf(req)===10?rows:[]));
  const model = data.rankRows(season.items);
  assert.equal(model.eligible,4);
  assert.equal(model.low,1);
  assert.equal(model.missing,4);
  assert.equal(model.median,7.8);
  assert.deepEqual(model.rows.slice(0,4).map(row=>[row.id,row.rank,row.ahead]),[[7,1,3],[2,2,1],[1,2,1],[3,4,0]]);
  assert.ok(model.rows.slice(4).every(row=>row.rank===null));
  assert.deepEqual(data.visibleRows(model.rows,"work 3").map(row=>row.rank),[4]);
  assert.equal(data.visibleRows(model.rows,"",3).length,3);
  assert.equal(data.visibleRows(model.rows,"",4).length,1);
  assert.deepEqual(data.visibleRows(model.rows,"",-2).map(row=>row.id),[4]);
  assert.equal(data.visibleRows(model.rows,"",-3).length,4);
  assert.deepEqual(data.visibleRows(model.rows,"",-1,true,new Map([[1,{pin:true}]])).map(row=>row.rank),[2]);
  const tv = data.rankRows(season.items,{format:"TV"});
  assert.equal(tv.eligible,3);
  assert.deepEqual(tv.rows.slice(0,3).map(row=>row.rank),[1,1,3]);
  assert.equal(data.rankRows(season.items,{minimum:51}).eligible,3);
  assert.equal(data.rankRows(season.items,{minimum:49}).rows[0].id,4);
  assert.equal(data.rankRows(season.items,{minimum:1000}).median,null);
  assert.equal(data.rankRows([...season.items,...season.items]).eligible,4);
});

test("impossible scores never display as a score or invalidate otherwise usable snapshots",async()=>{
  const rows = [monthly(1,10,8.1,0),monthly(2,10,.02,51),monthly(3,10,1,50)];
  const result = await fetch(req=>wrap(monthOf(req)===10?rows:[]));
  const memory = store();
  assert.deepEqual(result.items.map(row=>row.score),[null,null,1]);
  assert.equal(data.rankRows(result.items).eligible,1);
  assert.ok(data.rememberSeason(memory,result,now));
  assert.deepEqual(data.readSeason(memory,period,now),result);
});

test("score band edges and even median are unambiguous",async()=>{
  const scores = [1,4.9,5,5.9,6,6.9,7,7.9,8,8.9,9,10];
  const result = await fetch(q=>wrap(monthOf(q)===10?scores.map((n,i)=>monthly(i+1,10,n)):[]));
  const model = data.rankRows(result.items);
  assert.deepEqual(model.bins.map(bin=>bin.count),[2,2,2,2,2,2]);
  assert.equal(model.median,6.95);
  assert.equal(model.rows[0].score,10);
  assert.equal(model.rows.at(-1).rank,12);
});

test("exact local IDs only, no personal score fallback and no contamination of public rankings or snapshots",async()=>{
  const rows = [monthly(1),monthly(2),monthly(3)];
  const season = await fetch(req=>wrap(monthOf(req)===10?rows:[]));
  const items = [
    {subjectId:"1",personalScore:8.4,publicScore:2,name:"Personal mark 1",file:"private"},
    {subjectId:2,personalScore:null,bangumiScore:8.4,score:9},
    {subjectId:3,personalScore:8.5},{subjectId:"3",personalScore:9.5},
    {subjectId:"custom-3",personalScore:5,name:"作品 3"}
  ];
  const local = data.indexLibrary(items);
  assert.equal(local.get(1),8.4);
  assert.equal(local.get(2),null);
  assert.equal(local.has(3),false);
  assert.equal(local.size,2);
  const selected = new Map();
  const memory = store();
  const profile = {...season.items[0],...{personalScore:8.4,file:"private",name:"Personal mark 1"}};
  data.switchPick(selected,profile,"pin");
  data.writePicks(memory,"vault",selected,now);
  data.rememberSeason(memory,{...season,items:[profile,...season.items.slice(1)]},now);
  assert.doesNotMatch(JSON.stringify([...memory.memory.values()]),/private|Personal mark|personalScore/);
  assert.equal(data.readSeason(memory,period,now).items[0].score,8);
});

test("cache is bounded, rejects corrupt entries, preserves the last good result and tracks drift",async()=>{
  const memory = store();
  const result = await fetch(q=>wrap([monthly(monthOf(q),monthOf(q))]));
  assert.ok(data.rememberSeason(memory,result,now));
  assert.ok(data.isFresh(result,now+5*3600000));
  assert.ok(!data.isFresh(result,now+6*3600000));
  assert.ok(data.isFresh({...result,key:"2025-10"},now+23*3600000));
  assert.ok(!data.isFresh({...result,key:"2025-10"},now+24*3600000));
  assert.deepEqual(data.readSeason(memory,period,now),result);
  const partial = await fetch(q=>monthOf(q)===10?wrap([monthly(1)]):{status:500});
  assert.equal(partial.reason,"network");
  assert.equal(partial.months,1);
  assert.equal(partial.items.length,1);
  assert.ok(data.rememberSeason(memory,partial,now));
  assert.deepEqual(data.readSeason(memory,period,now),result);
  const onlyPartial = store();
  assert.ok(data.rememberSeason(onlyPartial,partial,now));
  assert.deepEqual(data.readSeason(onlyPartial,period,now),partial);
  assert.equal(data.isFresh(partial,now),false);
  for (let i=1;i<=5;i++) {
    const key = (2026-i)+"-10";
    const snap = {...result,key,items:result.items.map(x=>({...x,date:x.date.replace("2026",String(2026-i))}))};
    assert.ok(data.rememberSeason(memory,snap,now));
  }
  assert.equal(data.readSeason(memory,period,now),null);
  assert.equal(data.readSeason(memory,"2021-10",now).items.length,3);
  const key = [...memory.memory.keys()][0];
  for (const value of ["broken",JSON.stringify([{...result,at:now+900000}]),
    JSON.stringify([{...result,items:[...result.items,result.items[0]]}]),
    JSON.stringify([{...result,items:[{...result.items[0],id:"bad"}]}]),
    JSON.stringify([{...result,months:1}]),JSON.stringify([{...result,total:1212}])]) {
    memory.setItem(key,value);
    assert.equal(data.readSeason(memory,period,now),null);
  }
  assert.equal(data.rememberSeason({setItem(){throw Error("storage disabled")}},result,now),false);
  assert.equal(data.readSeason(null,period,now),null);
});

test("cross-season selection and pinned work are independent, updated by id and removable",async()=>{
  const memory = store();
  const a = (await fetch(q=>wrap([monthly(monthOf(q),monthOf(q))]))).items[0];
  const b = {...a,id:34,title:"跨季",date:"2023-01-05",score:8.6};
  const picks = new Map();
  data.switchPick(picks,a,"pin");
  data.switchPick(picks,b,"pick");
  data.switchPick(picks,a,"pick");
  assert.equal(picks.size,2);
  assert.equal(data.rankRows([...picks.values()].filter(r=>r.pick)).rows[1].id,a.id);
  assert.equal(data.updatePicks(picks,[{...a,score:9.1,at:a.at-1}]),false);
  assert.ok(data.updatePicks(picks,[{...a,score:9.1,at:a.at+10}]));
  assert.equal(picks.get(a.id).pin,true);
  assert.ok(data.writePicks(memory,"vault",picks,now));
  assert.deepEqual(data.readPicks(memory,"vault",now),picks);
  assert.equal(data.readPicks(memory,"other",now).size,0);
  data.switchPick(picks,a,"pin");
  assert.equal(picks.get(a.id).pick,true);
  data.switchPick(picks,a,"pick");
  assert.equal(picks.has(a.id),false);
  assert.throws(()=>data.switchPick(picks,a,"invalid"),{code:"choice"});
});

test("request failures, rate limiting, pagination drift and cancellation cannot generate fictitious completeness",async()=>{
  let requests=0;
  const limited=()=>{
    requests++;
    return {status:429,headers:{"Retry-After":"40"}};
  };
  assert.equal((await fetch(limited)).reason,"limited");
  assert.equal((await fetch(limited)).reason,"limited");
  assert.equal(requests,1);
  assert.equal((await fetch(()=>wrap([],5))).reason,"changed");
  assert.equal((await fetch(()=>({status:200,json:{total:-1,data:[]}}))).reason,"format");
  assert.equal((await fetch(q=>wrap([monthly(2)],pageOf(q)?20:2))).reason,"changed");
  assert.equal((await fetch(()=>wrap([],0,{offset:4}))).reason,"format");
  let active=true, calls=0;
  await assert.rejects(fetch(()=>{active=false;calls++;return wrap([monthly(22)]);},{active:()=>active}),{code:"cancelled"});
  assert.equal(calls,1);
  const endless = await fetch(()=>wrap([monthly(22)],333));
  assert.equal(endless.reason,"budget");
  assert.equal(endless.pages,18);
  assert.equal(endless.items.length,1);
  assert.equal((await fetch(q=>wrap([monthly(11,monthOf(q))]),{onPage:()=>{throw Error("other cache full")}})).months,3);
});
