"use strict";
const assert=require("node:assert/strict");
const T=require("three");
const {slotsFor,place,createArc}=require("../src/reading-arc.js");
for(let n of [0,1,2,3,4,5,8,9,13,14,51,5000]){
 for(let at=0;at<Math.max(1,n);at++){
  const map=slotsFor(n,at);
  assert.equal(map.size,Math.min(n,13));
  if(n)assert.equal(map.get(at),0);
  for(const [id,d] of map)assert.equal((at+n+d)%n,id);
 }
}
// Test the horizontal separating distance of the actual glass cases across
// a continuous drag and dolly, including the full camera turn.
let gap=Infinity,baseGap=Infinity;
for(let j=0;j<=40;j++){
 for(let q=-200;q<200;q++){
  let a=place(q/40,j/40),b=place(q/40+1,j/40);
  for(const angle of [-.54,-.16,0,.18,.48]){
   function bound(p,width,depth){const h=p.yaw+.52*angle;return .5*p.scale*(width*Math.abs(Math.cos(h))+depth*Math.abs(Math.sin(h)))}
   gap=Math.min(gap,b.x-a.x-bound(a,1.09,.21)-bound(b,1.09,.21));
   baseGap=Math.min(baseGap,b.x-a.x-bound(a,1.158,.678)-bound(b,1.158,.678))
  }
 }
}
console.log("min horizontal clearance",gap,baseGap);
assert(gap>.01);
assert(baseGap>0);
// Exercise the same matrices used by the picker. No DOM, graphics or network.
const nop=()=>{};
function art(w,h,paint){
 const g=new Proxy({measureText:()=>({width:100}),createLinearGradient:()=>({addColorStop:nop}),createRadialGradient:()=>({addColorStop:nop})},{get:(o,k)=>o[k]||nop});
 paint(g,w,h);
 return new T.Texture({getContext:()=>g});
}
const canvas={getBoundingClientRect:()=>({width:1300,height:780,left:135,top:42})};
for(const reduced of [false,true]){
 const view=createArc(art,nop,nop,reduced);
 const arr=Array.from({length:80},(_,i)=>({title:"Test"+i,score:8.1,publicScore:7.7}));
 view.set(arr,79);
 for(const [far,drag] of [[0,0],[.5,.52],[1,-.75]]){
  view.drag(drag);
  for(let i=0;i<80;i++)view.frame(1/60,1,1300/780,far,.66,.4,0);
  view.scene.updateMatrixWorld();
  let count=0;
  view.scene.traverseVisible(obj=>{
   if(!obj.userData.slot)return;
   const p=obj.getWorldPosition(new T.Vector3()).project(view.camera);
   if(Math.max(Math.abs(p.x),Math.abs(p.y))>=1)return;
   const touched=view.hit(135+650*(1+p.x),42+390*(1-p.y),new T.Camera(),canvas);
   assert.equal(touched?.dx,obj.userData.slot.dx);
   count++;
  });
  assert(count>=2);
  view.release()
 }
 view.set(arr,0,1);
 view.set(arr.slice(0,3),0,0,true);
 for(let i=0;i<140;i++)view.frame(1/60,1,1.55,1,0,0,0);
 view.scene.updateMatrixWorld();
 let found=new Set();
 view.scene.traverseVisible(o=>{if(o.userData.slot)found.add(o.userData.slot.item.title)});
 assert.deepEqual([...found].sort(),["Test0","Test1","Test2"]);
 view.close()
}
console.log("arc projection, bounds, wrap and reordering OK");