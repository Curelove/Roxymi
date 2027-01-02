"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const T=require("three");
const {createLeisure}=require("../src/reading-leisure");
const {pagePhase}=require("../src/reading-page-gesture");
const {bendSheet,columns,rows}=require("../src/reading-sheet");
const {createWaterPose}=require("../src/reading-water-pose");

test("the two sweeps have different timing without skipping the beginning or end of a leaf",()=>{
 for(const dir of [-1,1]){
  for(const t of [-.17,0,1,1.18])assert.equal(pagePhase(t,dir),t);
  for(let n=1;n<=240;n++){
   const before=pagePhase((n-1)/240,dir),after=pagePhase(n/240,dir);
   assert.ok(after>before&&after<=1)
  }
 }
 assert.ok(pagePhase(.5,1)-pagePhase(.5,-1)>.075)
});

test("a loose leaf can drift back once, after the hand withdraws, and can be cancelled",()=>{
 for(const fps of [20,30,60,120])for(const wake of [false,true]){
  const tape=[.51,.51,.51,.51,.51,.51,.51,0];
  const leisure=createLeisure(()=>tape.shift()??.51);
  let reading=false,down=0,prev=-1,drifting=0;
  const turns=[];
  for(let i=0;i<fps*25;i++){
   const v=leisure.step(1/fps,true,false,(dir,duration,mode="hand")=>turns.push([dir,mode]));
   if(!v.read&&reading)break;
   if(!v.read)continue;
   reading=true;
   if(turns.length===1&&v.reach===0&&!down){
    down=v.time;
    if(wake)leisure.wake()
   }
   if(!v.wind)continue;
   assert.equal(v.direction,-1);
   assert.equal(v.reach,0);assert.equal(v.press,0);assert.equal(v.pat,0);
   assert.ok(v.stroke>=prev);
   prev=v.stroke;
   if(v.stroke>=0&&v.stroke<1)drifting++
  }
  assert.ok(down>0);
  assert.deepEqual(turns,wake?[[1,"hand"]]:[[1,"hand"],[-1,"wind"]]);
  if(!wake)assert.ok(drifting>=fps&&prev>=1)
 }
});

// Test the rendered triangles independently of the analytic point used by
// the hand solver. After the gutter the opposite face should touch the pad.
function checkLanding(geometry,paper,local,palm,dir){
 const p=geometry.attributes.position,indices=geometry.index;
 const t=new T.Triangle(),near=new T.Vector3(),normal=new T.Vector3();
 let best=Infinity,side=0;
 for(let i=0;i<indices.count;i+=3){
  t.a.fromBufferAttribute(p,indices.getX(i));
  t.b.fromBufferAttribute(p,indices.getX(i+1));
  t.c.fromBufferAttribute(p,indices.getX(i+2));
  t.closestPointToPoint(local,near);
  const gap=near.distanceTo(local);
  if(gap>=best)continue;
  best=gap;
  t.getNormal(normal).multiplyScalar(-dir);
  side=local.clone().sub(near).dot(normal)
 }
 assert.ok(side*paper.scale.x>.00008&&best*paper.scale.x<.00042);
 assert.ok(palm.dot(normal.transformDirection(paper.matrixWorld))<-.95)
}
const source=path.resolve(__dirname,"../assets/reading08/Roxy_F08.glb");
test("F08 changes its finger spacing, presses the opposite page, and lets go before casting",{
 skip:!fs.existsSync(source)&&"Optional private F08 model unavailable"
},async()=>{
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene,animations}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(source)).buffer,"");
 const mixer=new T.AnimationMixer(scene),clip=mixer.clipAction(animations[0]);
 clip.play();clip.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 const rig=createWaterPose(scene),hand=scene.getObjectByName("Atlas_Hands");
 const geometry=new T.PlaneGeometry(.155,.215,columns,rows);
 const pad=i=>hand.getVertexPosition(i,new T.Vector3()).applyMatrix4(hand.matrixWorld);
 const world=name=>scene.getObjectByName(name+"L").getWorldPosition(new T.Vector3());
 try{
  for(const [seed,dir,x,z,q] of [
   [.51,1,.339414,.296806,[-.084907,-.877470,-.200891,.427178]],
   [.21,-1,.363889,.343817,[.065598,.901709,.183123,-.386115]]
  ]){
   const paper=new T.Group();paper.scale.setScalar(.6578);
   paper.position.set(x,1.337,z);paper.quaternion.fromArray(q).normalize();
   const leisure=createLeisure(()=>seed);
   let startX=0,startWidth=0,fan=0,endWidth=0,frames=0,hold;
   const pose=(v,strong=0,chant=0,choose=0)=>{
    rig.restore();rig.pose(chant,strong,v,choose,paper);
    scene.updateMatrixWorld(true);
    return pad(364)
   };
   for(let i=0;i<20*60;i++){
    const v=leisure.step(1/60,true,false,()=>{});
    if(!v.reach||v.stroke<0)continue;
    if(v.stroke>1.035)break;
    const index=pose(v),local=paper.worldToLocal(index.clone()),span=index.distanceTo(pad(312));
    if(!startWidth){startWidth=span;startX=local.x}
    if(v.stroke<.6)fan=Math.max(fan,span);
    if(v.pat!==1)continue;
    frames++;endWidth=span;
    const u=Math.min(v.stroke,1);
    bendSheet(geometry.attributes.position,u*u*(3-2*u),dir);
    const palm=world("middle_proximal").sub(world("hand"))
     .cross(world("index_proximal").sub(world("little_proximal"))).normalize();
    checkLanding(geometry,paper,local,palm,dir);
    assert.ok(local.y<-.07&&local.y>-.108);
    assert.ok(dir*(startX-local.x)*paper.scale.x>.13);
    hold={...v,exit:.04}
   }
   assert.ok(frames>=9);
   if(dir<0)assert.ok(startWidth<.019&&endWidth-startWidth>.006);
   else assert.ok(startWidth>.02&&fan-startWidth>.003&&fan-endWidth>.003);
   // A discontinuous correction on the last few millimetres can look
   // harmless at 30 fps but causes a distinct jerk on a 120 Hz panel.
   const fine=createLeisure(()=>seed);
   let last,velocity,peak=0,samples=0;
   for(let i=0;i<2400;i++){
    const v=fine.step(1/120,true,false,()=>{});
    if(v.stroke<1.07)continue;
    if(v.stroke>1.24)break;
    const next=pose(v);
    if(last){
     const speed=next.clone().sub(last).multiplyScalar(120);
     if(velocity)peak=Math.max(peak,speed.distanceTo(velocity)*120);
     velocity=speed
    }
    last=next;samples++
   }
   assert.ok(samples>20&&peak<25,`last contact acceleration ${peak}`);
   const p=pose(hold);
   for(const args of [[.38,0,0],[0,.42,0],[0,0,.4]])assert.ok(p.distanceTo(pose(hold,...args))<1e-6);
   rig.restore()
  }
 }finally{
  rig.restore();rig.dispose();geometry.dispose();mixer.stopAllAction();mixer.uncacheRoot(scene)
 }
});
