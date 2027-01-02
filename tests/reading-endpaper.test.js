"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {createPageTurns}=require("../src/reading-endpaper");

const a={id:"a",title:"魔法手札",year:2025,status:"在看",progress:4,total:12,score:7};
const b={id:"b",title:"冰之城墙",year:2026,status:"想看",progress:0,total:14,score:0};
const c={id:"c",title:"星之旅人",year:2023,status:"看过",progress:24,total:24,score:9};
const art={id:"plate"};
const dt=1/60;
function fixture(){
 const made=[],prints=[],front={},back={};
 function makePage(entry){
  const map={entry,disposed:0,dispose(){this.disposed++}};
  made.push(map);return map
 }
 const page=makePage(),panels=[{map:page},{map:page}];
 const book=createPageTurns({page,panels,front,back,makePage,makePlate:()=>makePage(art),
  print(map,entry){map.entry=entry;prints.push(entry)}});
 book.update(a);
 const frame=(idle={},delta=dt,skip=false,folding=0)=>book.step(delta,idle,skip,folding);
 function faces(left,right,recto,verso){
  assert.deepEqual(panels.map(p=>p.map.entry),[left,right]);
  if(recto)assert.deepEqual([front.map.entry,back.map.entry],[recto,verso])
 }
 function settle(){
  for(let i=0;i<120;i++)if(!frame())return;
  assert.fail("catalogue did not settle")
 }
 return {...book,panels,front,back,frame,faces,settle,made,prints}
}

test("both directions keep four distinct page faces until the landing frame",()=>{
 for(const d of [1,-1,-17,0,8]){
  const f=fixture(),sign=d<0?-1:1;
  f.update(b,d);f.faces(a,a);
  const expected=sign>0?[a,b,a,b]:[b,a,b,a];
  let u=0;
  for(let i=0;i<60;++i){
   const m=f.frame();
   assert.equal(m.sign,sign);assert.ok(m.age>u);u=m.age;
   f.faces(...expected);
   assert.deepEqual(f.prints,[a,b]);
   if(u===1)break
  }
  assert.equal(u,1);
  assert.equal(f.frame({},0).age,1);
  f.faces(...expected);
  assert.equal(f.frame(),null);f.faces(b,b);
  f.update(a,-sign);f.settle();f.faces(a,a);
  assert.equal(f.made.length,2)
 }
});

test("rapid selection snapshots input, coalesces and never overwrites a moving face",()=>{
 const f=fixture(),target={...b};
 f.update(target,1);target.title="刷新";target.progress=2;
 let first=f.frame();f.faces(a,b,a,b);
 const stopped=first.age;
 f.update(a,-1);f.update(b);f.update(c,-12);f.update({...c});
 for(let i=0;i<30;i++)assert.equal(f.frame({},0).age,stopped);
 for(let i=0;i<60&&first.age<1;i++){f.frame();f.faces(a,b,a,b)}
 assert.equal(first.age,1);
 const next=f.frame();assert.equal(next.sign,-1);f.faces(c,b,c,b);
 f.settle();f.faces(c,c);
 assert.deepEqual(f.prints,[a,b,c]);
 f.update(b);f.frame();f.update(target);
 f.faces(c,b,c,b);f.settle();f.faces(target,target);
 assert.equal(f.made.length,2)
});

test("backtracking at any point can be superseded even on the last return frame",()=>{
 for(const frames of [1,17,41]){
  const f=fixture();f.update(b);
  let m;
  for(let i=0;i<frames;i++)m=f.frame();
  f.update(a,-1);
  for(let i=0;i<30&&m.age>0;i++){
   const age=m.age;m=f.frame();
   assert.ok(m.age<age);f.faces(a,b,a,b)
  }
  assert.equal(m.age,0);
  f.update(b);f.settle();f.faces(b,b)
 }
});

test("a breeze turns the same sheet back without a hand or change of selection",()=>{
 const f=fixture(),idle=stroke=>({turn:1,reach:0,stroke});
 f.update(c);f.settle();f.turn(1,1.34);
 for(const u of [0,.2,.79,1]){
  assert.equal(f.frame(idle(u)).age,u);f.faces(c,art,c,art)
 }
 assert.equal(f.frame(idle(1.1)),null);f.faces(art,art);
 f.turn(-1,1.08,"wind");
 for(const u of [0,.05,.37,.61,.93,1]){
  const m=f.frame(idle(u));
  assert.equal(m.mode,"wind");assert.equal(m.age,u);
  assert.equal(m.sign,-1);f.faces(c,art,c,art)
 }
 f.frame(idle(1.1));f.faces(c,c);
 assert.deepEqual(f.prints,[a,c]);assert.equal(f.made.length,3);
 f.dispose();f.dispose();f.update(b);f.turn(1,1.1);
 assert.equal(f.frame(),null);assert.equal(f.made.length,3);
 assert.ok(f.made.every(t=>t.disposed===1));
 assert.ok([...f.panels,f.front,f.back].every(s=>s.map===null))
});

test("a same-title progress refresh does not steal the paper from an approaching hand",()=>{
 const f=fixture(),updated={...a,progress:7};
 f.update(updated);f.turn(1,1.32);
 const m=f.frame({turn:1,stroke:.17});
 assert.equal(m.mode,"hand");f.faces(a,art,a,art);
 f.frame({turn:1,stroke:1});f.frame({turn:1,stroke:1.04});f.faces(art,art);
 assert.equal(f.frame({turn:.88}),null);f.faces(updated,updated);
 assert.deepEqual(f.prints,[a,updated])
});

test("wake, return and fold cannot drop a selection or emit a delayed idle sheet",()=>{
 for(const u of [.12,.48,.52,.89]){
  const f=fixture();f.turn(-1,1.34);
  f.frame({turn:1,stroke:u});f.faces(art,a,art,a);
  f.update(b);f.update(c,-3);
  for(const exit of [.07,.19,.31,.415]){
   const m=f.frame({turn:1,stroke:u,exit});
   if(exit===.415)assert.equal(m.age,Math.round(u));
   f.faces(art,a,art,a)
  }
  f.frame({turn:1,stroke:u,exit:.43});
  const landed=u>=.5?art:a;f.faces(landed,landed);
  assert.equal(f.frame({turn:.7},dt,false,.24),null);f.faces(a,a);
  assert.equal(f.frame({exit:.51}).sign,-1);f.faces(c,a,c,a);
  f.settle();f.faces(c,c);assert.deepEqual(f.prints,[a,c])
 }
});

test("hidden or reduced mode settles the latest request without resuming stale ink",()=>{
 const f=fixture();
 f.update(b);f.frame();f.update(c);
 assert.equal(f.frame({},dt,true),null);f.faces(c,c);
 f.turn(1,1.25);f.frame({turn:1,stroke:.88});
 f.update(a);f.frame({},dt,true);f.faces(a,a);
 assert.equal(f.frame(),null);
 f.update({...a,progress:7});assert.equal(f.frame(),null);
 f.faces({...a,progress:7},{...a,progress:7})
});
