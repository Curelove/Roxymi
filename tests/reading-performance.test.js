"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {pairs,topTitles,rating}=require("../src/reading-score.js");
const {createPerformance}=require("../src/reading-performance.js");
const T=require("three");
test("personal, public, empty, ties and large libraries have independent questions",()=>{
 const a=[{title:"A",score:9.2,publicScore:7.4},{title:"B",score:7.1,publicScore:9.1},{title:"C",publicScore:7.39}];
 assert.equal(topTitles(a,"publicScore")[0].title,"B");
 assert.equal(topTitles(a,"score")[0].title,"A");
 assert.equal(a[0].title,"A");
 assert.equal(pairs(a,"score",v=>v).length,1);
 assert.equal(pairs(a,"publicScore",v=>v).length,2);
 assert.equal(pairs(a.slice(1),"publicScore",v=>v).length,1);
 assert.equal(pairs([a[0],a[2]],"publicScore",v=>v).length,0);
 assert.equal(pairs([],"score",v=>v).length,0);
 for(const v of [0,NaN,null,11,Infinity,-1])assert.equal(rating({score:v},"score"),null);
 const titles=Array.from({length:10000},(_,i)=>({title:"B"+i,score:8}));
 assert.deepEqual(pairs(titles,"score",v=>v),[]);
 titles[0].score=9;
 const rounds=pairs(titles,"score",v=>v);
 assert.equal(rounds.length,5);
 assert.equal(new Set(rounds.map(p=>p.map(a=>a.title).sort().join(":"))).size,5)
});
test("a new cast retains the current pose, no compounding head rotation, eye movement leads the head",()=>{
 const g=new T.Group(),head=new T.Bone();head.name="head";g.add(head);
 const rig=createPerformance(false);rig.bind(g);
 let jump=0,old=0,blink=0,ang=0,eye=0,step=0;
 for(let i=0;i<900;i++){
  if([0,8,10,14,58,114,137,139,254,336].includes(i))rig.request(i%3);
  if(i%35===0)rig.notice(true);
  const q=head.quaternion.clone();
  rig.restore();assert.ok(head.quaternion.angleTo(new T.Quaternion())<1e-6);
  const v=rig.advance(1/60);
  jump=Math.max(jump,Math.abs(v-old));old=v;
  rig.tick(1/60,1,0,-.4,false);
  if(!i)assert.ok(Math.abs(rig.expression.value.x)>.10 && Math.abs(head.rotation.y)<.02);
  blink=Math.max(blink,rig.expression.value.z);ang=Math.max(ang,q.angleTo(head.quaternion));
  eye=Math.max(eye,Math.abs(rig.expression.value.x));step=Math.max(step,head.quaternion.angleTo(new T.Quaternion()))
 }
 console.log({jump,blink,ang,eye,step});
 assert.ok(jump<.04&&ang<.05&&step<.45&&blink>.95&&eye>.55);
 assert.equal(old,0)
});
test("reduced motion keeps casts and eye closure off",()=>{
 const rig=createPerformance(true);rig.request(0);
 for(let i=0;i<300;i++){assert.equal(rig.advance(1/60),0);rig.tick(1/60,0,1,0,false);assert.equal(rig.expression.value.z,0)}
});
