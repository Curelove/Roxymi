"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const T=require("three");
const {createWater}=require("../src/reading-water.js");

function fixture(){
 const world=new T.Scene(),water=createWater(world,null);
 const root=new T.Group(),hand=new T.Group(),gem=new T.Group();
 root.add(hand,gem);world.add(root);
 gem.position.set(-.51,1.75,.18);
 hand.position.set(.32,1.18,.25);
 const halo=world.children[0],[crystal,streams]=halo.children;
 const frame=(p,t=0,star=gem)=>water.frame({hand},hand.position,star,t,p);
 return {world,water,root,gem,halo,crystal,streams,frame}
}

test("quiet casting keeps the book guide attached to the hand and clears on exit",()=>{
 const {water,halo,crystal,streams,frame}=fixture();
 frame(0);assert.ok(!halo.visible);
 frame(0,.48);assert.ok(halo.visible&&crystal.visible&&!streams.visible);
 assert.equal(water.center,crystal.position);
 assert.ok(water.center.y>1.28&&water.center.y<1.33);
 frame(.43);assert.ok(!crystal.visible&&streams.visible);
 frame(.44,0,null);assert.ok(!streams.visible);
 frame(.97);assert.ok(!halo.visible)
});

test("the water leaves the moving gem, pinches off, and reuses two draws across turns",()=>{
 const {root,gem,streams,frame}=fixture();
 const [wave,spray]=streams.children;
 assert.equal(streams.children.length,2);
 assert.ok(wave.isMesh&&spray.isInstancedMesh);
 assert.equal(wave.material.depthWrite,false);
 assert.equal(wave.material.depthTest,true);
 const pos=wave.geometry.attributes.position,normal=wave.geometry.attributes.normal;
 const matrix=spray.instanceMatrix;
 let gap=false,front=false,back=false;
 for(const yaw of [-1.18,0,.64,2.14]){
  root.rotation.y=yaw;
  for(const p of [.167,.25,.38,.43,.46,.5,.55]){
   gem.position.x=-.449-p*.16;
   frame(p);
   assert.equal(wave.geometry.attributes.position,pos);
   assert.equal(spray.instanceMatrix,matrix);
   const tip=gem.getWorldPosition(new T.Vector3());
   const first=wave.localToWorld(new T.Vector3().fromBufferAttribute(pos,0));
   assert.ok(first.distanceTo(tip)<1e-6);
   assert.ok(pos.array.every(Number.isFinite)&&normal.array.every(Number.isFinite));
   assert.ok(matrix.array.every(Number.isFinite));
   if(p>.4)assert.ok(spray.count>0);
   for(let i=120;i<pos.count-120;i++){
    const z=pos.getZ(i);
    front||=z>.5;back||=z<-.2;
    if(p>.4&&pos.getX(i)===pos.getX(i-1)&&pos.getY(i)===pos.getY(i-1)&&z===pos.getZ(i-1))gap=true
   }
  }
 }
 assert.ok(front&&back&&gap);
 const before=pos.array.slice();
 frame(.83);assert.notDeepEqual(pos.array,before);
 frame(.55);assert.deepEqual(pos.array,before)
});
