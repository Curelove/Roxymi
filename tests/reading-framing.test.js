"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {createFolioFraming}=require("../src/reading-framing.js");

function offsets(frame){
 return [frame.opening,frame.extraSpan,frame.centreShift,frame.lift]
}

test("folio preserves the original front, idle pose, panorama and hidden states",()=>{
 for(const reduced of [false,true]){
  for(const [angle,wide,visible] of [[0,0,1],[.15,0,1],[Math.PI,1,1],[Math.PI,0,0],[2*Math.PI,0,1]]){
   const f=createFolioFraming(reduced);
   for(let i=0;i<150;i++)f.step(1/60,1.333,angle,angle,wide,visible);
   assert.deepEqual(offsets(f),[0,0,0,0]);
   assert.equal(f.pageX(.163,.603,1.333,1.06,.711,0,2.49,.5),.163)
  }
 }
});

test("close rear view reserves the page width without moving the title-side braid as far",()=>{
 const f=createFolioFraming(true);
 for(const aspect of [1.201,1.25,4/3,1.6,16/9,2.35]){
  const rear=Math.PI;
  f.step(1/60,aspect,rear,rear,0,1);
  const span=1.06+f.extraSpan,view=.711-f.centreShift;
  const z=span/(2*Math.tan(Math.PI/15)),depth=.555/z;
  const backShift=f.centreShift;
  assert.ok(view>.60&&view<=.711&&f.opening===1);
  for(const cx of [-.106,-.06,-.014]){
   const scale=.735*.82;
   const home=Math.max(.136,Math.min(.353,(.98-view)*span*aspect*(1-depth)-.184))-.029;
   const edge=f.pageX(home,scale,aspect,span,view,cx,z,.555);
   const project=x=>view+(x-cx*depth)/((1-depth)*span*aspect);
   assert.ok(edge>=home&&project(edge+.202*scale)<.983);
   assert.ok(project(edge-.20*scale)>view+.224/(span*aspect))
  }
  f.step(1/60,aspect,Math.PI/2,Math.PI/2,0,1);
  assert.ok(f.centreShift<=backShift);
  if(aspect>=2.1)assert.equal(f.extraSpan,0)
 }
});

test("camera settles consistently after a full turn at 30, 60 and 120 Hz",()=>{
 for(const rate of [30,60,120]){
  const f=createFolioFraming(false);
  f.step(1/rate,1.3,Math.PI,Math.PI,0,1);
  assert.ok(f.opening>0&&f.opening<1&&f.centreShift<.033);
  for(let i=1;i<rate*2;i++)f.step(1/rate,1.3,Math.PI,Math.PI,0,1);
  assert.equal(f.opening,1);
  const held=offsets(f);
  f.step(1/rate,1.3,0,-Math.PI,0,1);
  assert.deepEqual(offsets(f),held);
  for(let i=0;i<rate*2;i++)f.step(1/rate,1.3,2*Math.PI,2*Math.PI,0,1);
  assert.deepEqual(offsets(f),[0,0,0,0])
 }
});
