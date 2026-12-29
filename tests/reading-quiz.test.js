"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {localDeck,onlineDeck,publicPage,getRecord,recordAnswer}=require("../src/reading-quiz-source.js");
const list=Array.from({length:18},(_,i)=>({title:"show-"+i,id:i,cover:"cover"+i,score:7+i%3,publicScore:7+(i%5)/10}));
const fake=(i)=>({id:i+1,name:"title "+i,type:2,platform:"TV",nsfw:false,locked:false,images:{common:"https://lain.bgm.tv/r/400/pic/cover/l/a1/b2/abc_"+i+".jpg"},rating:{score:8-i%4,total:700}});
test("cover answers span the library once and three labels never collide",()=>{
 const deck=localDeck([...list,list[0]],"cover");
 assert.equal(deck.total,list.length);
 const seen=new Set();
 for(let i=0;i<list.length;i++){
  const q=deck.take();assert.ok(q.choices.includes(q.answer));assert.equal(new Set(q.choices).size,3);
  seen.add(q.answer.id)
 }
 assert.equal(seen.size,list.length);assert.equal(deck.take(),null);
 assert.equal(localDeck(list.slice(0,2),"cover").take(),null)
});
test("all finite unequal pairs are offered once without a five round ceiling",()=>{
 for(const key of ["score","publicScore"]){
  const deck=localDeck(list,"score",key);
  const n=list.reduce((s,a,i)=>s+list.slice(i+1).filter(b=>a[key]!==b[key]).length,0);
  assert.equal(deck.total,n);
  const seen=new Set();
  for(let i=0;i<n;i++){
   const q=deck.take();assert.ok(q.choices.includes(q.answer));
   const [a,b]=q.choices;
   assert.notEqual(a[key],b[key]);assert.equal(q.answer[key],Math.max(a[key],b[key]));
   seen.add([a.id,b.id].sort().join("-"))
  }
  assert.equal(seen.size,n);assert.equal(deck.take(),null)
 }
 const big=localDeck(Array.from({length:10000},(_,i)=>({title:"a"+i,score:6+i%2})),"score","score");
 assert.equal(big.total,25e6);assert.ok(big.take())
});
test("identical code + public rows reproduce the same questions, calls are public and only load on demand",async()=>{
 const seen=new Set();
 let requests=0;
 function responder(q){
  assert.match(q.url,/^https:\/\/api\.bgm\.tv\/v0\/search\/subjects\?limit=20&offset=\d+$/);
  assert.ok(!q.headers.Authorization&&!q.headers.Cookie);assert.equal(q.method,"POST");
  const params=JSON.parse(q.body);assert.equal(params.filter.nsfw,false);assert.equal(params.keyword,"");
  const id=parseInt(params.filter.air_date[0].slice(2))*100+Number(new URL(q.url).searchParams.get("offset"));
  requests++;
  return {status:200,json:{total:40,data:Array.from({length:20},(_,i)=>fake(i+id))}}
 }
 const a=onlineDeck("score",112233,responder),b=onlineDeck("score",112233,responder);
 assert.equal(requests,0);
 for(let i=0;i<27;i++){
  const x=await a.take(),y=await b.take();
  assert.deepEqual(x,y);assert.equal(seen.has(x.answer.id),false);
  seen.add(x.answer.id)
 }
 assert.equal(requests,6)
});
test("rate limit leaves cursor intact, excludes unsafe, malformed or unavailable cover data",async()=>{
 const calls=[];
 const deck=onlineDeck("cover",102030,req=>{
  calls.push(req);
  if(calls.length===1)return {status:429};
  return {status:200,json:{total:5,data:[fake(1),fake(2),fake(3),{...fake(4),nsfw:true},{...fake(5),images:{common:"https://unrelated.invalid/foo.jpg"}}]}}
 });
 await assert.rejects(deck.take(),/429/);
 const item=await deck.take();assert.deepEqual(calls[0],calls[1]);
 assert.deepEqual(item.choices.map(a=>a.id).sort(),[2,3,4]);
 await assert.rejects(publicPage(2010,2014,0,()=>({status:200,json:{wrong:true}})),/format/)
});
test("personal records survive reload and a miss breaks only the current streak",()=>{
 const record=getRecord("bad"),round={played:0,correct:0,best:0,streak:0};
 [true,true,true,false,true].forEach(ok=>recordAnswer(record,round,ok));
 assert.deepEqual(round,{played:5,correct:4,best:3,streak:1});
 assert.deepEqual(getRecord(JSON.stringify(record)),{played:5,correct:4,best:3});
});
