"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {motionProfile}=require("../src/reading-motion.js");

test("automatic motion uses a conservative default with or without device hints",()=>{
 for(const field of ["deviceMemory","hardwareConcurrency"]){
  for(const [v,level] of [[3,"light"],[4,"light"],[5,"standard"],[0,"standard"],[NaN,"standard"],[undefined,"standard"]]){
   assert.deepEqual(motionProfile("auto",{[field]:v}),{requested:"auto",level,reduced:false})
  }
 }
 assert.equal(motionProfile("auto",{hardwareConcurrency:16,deviceMemory:4}).level,"light");
 assert.equal(motionProfile("auto",{hardwareConcurrency:4,deviceMemory:16}).level,"light");
 assert.equal(motionProfile("auto",{hardwareConcurrency:24,deviceMemory:32}).level,"standard")
});

test("system reduced motion takes precedence without overwriting a manual choice",()=>{
 const tablet={hardwareConcurrency:2,deviceMemory:2};
 for(const requested of ["auto","light","standard","high"]){
  assert.deepEqual(motionProfile(requested,tablet,true),{requested,level:"light",reduced:true});
  assert.equal(motionProfile(requested,tablet,false).level,requested==="auto"?"light":requested)
 }
});

test("bad or older preference values do not unlock costly rendering",()=>{
 for(const bad of [null,undefined,false,0,{},["high"],"toString","HIGH","ultra","legacy"]){
  assert.deepEqual(motionProfile(bad),{requested:"auto",level:"standard",reduced:false})
 }
});

test("moving between densities redraws once without changing the motion preference",()=>{
 const {followDensity}=require("../src/reading-motion.js");
 const win=new EventTarget(),controller=new AbortController(),draws=[],queries=[];
 win.matchMedia=value=>{
  const target=new EventTarget();
  target.value=value;
  queries.push(target);return target
 };
 win.devicePixelRatio=1;
 followDensity(win,controller.signal,()=>draws.push(win.devicePixelRatio));
 assert.deepEqual(draws,[]);
 assert.equal(queries[0].value,"(resolution: 1dppx)");
 win.devicePixelRatio=1.75;
 queries[0].dispatchEvent(new Event("change"));
 win.dispatchEvent(new Event("resize"));
 assert.deepEqual(draws,[1.75]);
 assert.equal(queries[1].value,"(resolution: 1.75dppx)");
 win.devicePixelRatio=1.25;
 queries[0].dispatchEvent(new Event("change"));
 assert.deepEqual(draws,[1.75],"the previous monitor must stop notifying");
 win.dispatchEvent(new Event("resize"));
 assert.equal(queries[2].value,"(resolution: 1.25dppx)");
 win.devicePixelRatio=1;
 queries[2].dispatchEvent(new Event("change"));
 assert.deepEqual(draws,[1.75,1.25,1]);
 controller.abort();
 win.devicePixelRatio=2;
 win.dispatchEvent(new Event("resize"));
 queries[3].dispatchEvent(new Event("change"));
 assert.deepEqual(draws,[1.75,1.25,1]);
});
