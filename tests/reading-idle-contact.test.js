"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const T = require("three");
const {createLeisure} = require("../src/reading-leisure");
const {createWaterPose} = require("../src/reading-water-pose");
const {bindCuff} = require("../src/reading-cuff");

test("each leisure turn starts under the finger and stays coupled through lift, at multiple display rates",()=>{
 for(const fps of [20,24,30,60,120]){
  for(const [seed,want] of [[.16,0],[.2,1],[.51,1],[.739,2]]){
   const {step}=createLeisure(()=>seed);
   let first=Infinity,count=0,reading=false,held=0,release=0,turned=0;
   for(let frame=0;frame<fps*30;frame++){
    let turn;
    const v=step(1/fps,true,false,(dir,duration)=>{turn={dir,duration}});
    if(!v.read && reading)break;
    if(!v.read)continue;
    reading=true;
    for(const k of ["press","reach","turn"])assert.ok(v[k]>=0&&v[k]<=1,k);
    assert.equal(v.lid,0);
    assert.equal(v.sigh,0);
    if(v.press>0){
     assert.equal(v.turn,1);
     assert.equal(v.fold,0)
    }
    if(v.press===1&&v.stroke<0)first=Math.min(first,v.time);
    if(turn){
     assert.ok(v.time-first>.06);
     assert.equal(v.press,1);
     assert.equal(turn.dir,seed===.2?-1:1);
     assert.ok(turn.duration>=1.24&&turn.duration<=1.56);
     count++;first=Infinity;held=0;turned++
    }
    if(v.stroke>=0&&v.stroke<=.23){
     assert.equal(v.press,1);held++
    }
    if(turned&&v.stroke>=.54){
     assert.ok(held>=Math.floor(.23*fps));
     assert.equal(v.press,0);release++;turned=0
    }
   }
   assert.equal(count,want);assert.equal(release,want);
   assert.ok(reading)
  }
 }
});
test("long idle sessions vary their rhythm and reserve drowsiness for occasional nights",()=>{
 for(const night of [false,true]){
  let x=311,sleep=0,active="",turns=0,cycles=[],cooldown=0;
  const rand=()=>((x=Math.imul(1664525,x)+1013904223>>>0)/4294967296);
  const leisure=createLeisure(rand);
  for(let n=0;n<60*60*20;n++){
   const v=leisure.step(1/30,true,night,()=>turns++);
   const next=["read","sleep","stretch"].find(k=>v[k]);
   if(next){active=next;continue}
   if(!active)continue;
   if(active==="read")cycles.push([turns,v.time]);
   else if(active==="sleep"){sleep++;assert.equal(cooldown,0);cooldown=4}
   if(cooldown)cooldown--;
   active="";turns=0
  }
  const variants=new Set(cycles.map(c=>c[0]));
  assert.ok([0,1,2].every(n=>variants.has(n)));
  assert.ok(new Set(cycles.map(c=>c[1])).size>12);
  assert.ok(cycles.every(([count],i)=>i===0||cycles[i-1][0]!==count));
  assert.equal(sleep>0,night)
 }
});

test("a pointer wake in the middle of a tap cancels the leaf and clears the pose",()=>{
 const leisure=createLeisure(()=>.44);
 let leaves=0,v;
 const step=()=>leisure.step(1/60,true,false,()=>leaves++);
 for(let i=0;i<1000;i++){
  v=step();
  if(v.press===1)break
 }
 assert.equal(v.press,1);
 leisure.wake();
 const first=step();
 assert.ok(first.read>.85);
 for(let i=0;i<40;i++)v=step();
 assert.equal(leaves,0);
 for(const key of ["read","turn","press","sigh","sleep","fold"])assert.equal(v[key],0,key)
});

test("a different character keeps its own geometry and morphs",()=>{
 const root=new T.Group(),mesh=new T.Mesh(new T.PlaneGeometry());
 mesh.name="Atlas_Detail";
 root.add(mesh);
 const g=mesh.geometry;
 assert.equal(bindCuff(root,{},null,null),null);
 assert.equal(mesh.geometry,g);
 g.dispose();mesh.material.dispose()
});

const file=path.resolve(__dirname,"../assets/reading08/Roxy_F08.glb");
test("the F08 palm tracks the moving sheet, returns to rest and releases its cuff correction",{
 skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"
},async()=>{
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene,animations}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(file)).buffer,"");
 const mixer=new T.AnimationMixer(scene),clip=mixer.clipAction(animations[0]);
 clip.play();clip.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 const cuff=scene.getObjectByName("Atlas_Detail"),original=cuff.geometry;
 // The source quaternion is just short of unit length. Check restoration bit for bit.
 const palm=scene.getObjectByName("handL"),q=palm.quaternion.clone();
 const rig=createWaterPose(scene);
 const paper=new T.Group();
 paper.position.set(.164,1.337,.418);
 paper.rotation.set(-.44,-2.795,-.025,"YXZ");
 paper.scale.setScalar(.658);
 const hold={read:1,turn:0,stretch:0,sleep:0,sigh:0,press:1,reach:1,direction:1,stroke:.15,time:3.1};
 const pos=()=>palm.getWorldPosition(new T.Vector3());
 assert.notEqual(cuff.geometry,original);
 const correction=cuff.geometry;
 let released=false;
 correction.addEventListener("dispose",()=>{released=true});
 rig.pose(0,0,hold,0,paper);
 scene.updateMatrixWorld(true);
 const p=pos();
 assert.ok(cuff.morphTargetInfluences[0]>.2);
 rig.restore();
 assert.ok(q.equals(palm.quaternion));
 assert.ok(cuff.morphTargetInfluences.every(n=>n===0));
 const delta=new T.Vector3(.016,.009,.012);
 paper.position.add(delta);
 rig.pose(0,0,hold,0,paper);
 scene.updateMatrixWorld(true);
 assert.ok(pos().distanceTo(p.add(delta))<.0008);
 rig.restore();
 rig.pose(0,0,{...hold,read:0,sleep:1,sigh:.91},0,paper);
 scene.updateMatrixWorld(true);
 assert.ok(pos().y>1.31);
 rig.restore();
 rig.dispose();
 assert.equal(cuff.geometry,original);
 assert.ok(released);
 assert.ok(q.equals(palm.quaternion));
 mixer.stopAllAction();mixer.uncacheRoot(scene)
});

test("The hand leaves the sheet in character space if the book swings away after an interruption",{
 skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"
},async()=>{
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene,animations}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(file)).buffer,"");
 const mixer=new T.AnimationMixer(scene),clip=mixer.clipAction(animations[0]);
 clip.play();clip.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 const rig=createWaterPose(scene),hand=scene.getObjectByName("handL"),paper=new T.Group();
 paper.scale.setScalar(.6578);
 const leisure=createLeisure(()=>.21);
 const step=()=>leisure.step(1/60,true,false,()=>{});
 const apply=idle=>{
  rig.restore();rig.pose(0,0,idle,0,paper);scene.updateMatrixWorld(true);
  // angleTo assumes unit quaternions. The GLB scale leaves a small length error.
  return {q:hand.getWorldQuaternion(new T.Quaternion()).normalize(),p:hand.getWorldPosition(new T.Vector3())}
 };
 try{
  paper.position.set(.363889,1.337,.343817);
  paper.quaternion.set(.065598,.901709,.183123,-.386115).normalize();
  let idle;
  for(let i=0;i<1000;i++){
   idle=step();
   if(idle.stroke>.36)break
  }
  assert.equal(idle.direction,-1);assert.ok(idle.reach>.99);
  apply(idle);leisure.wake();
  for(let i=0;i<14;i++){idle=step();apply(idle)}
  assert.ok(idle.reach>.5&&idle.press===0);
  const a=apply(idle);
  paper.position.set(-.14,1.13,.52);paper.rotation.set(.1,-.07,.27);
  const b=apply(idle);
  assert.ok(a.p.distanceTo(b.p)<.0001);
  assert.ok(a.q.angleTo(b.q)<.0001);
  for(let i=0;i<32;i++)apply(idle=step());
  assert.equal(idle.read,0);
  assert.equal(idle.reach,0)
 }finally{
  rig.restore();rig.dispose();mixer.stopAllAction();mixer.uncacheRoot(scene)
 }
});
