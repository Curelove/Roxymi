"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const T=require("three");
const {bindWand}=require("../src/reading-wand.js");
const {createDynamics}=require("../src/reading-dynamics.js");
const {createWaterPose}=require("../src/reading-water-pose.js");
const asset=name=>path.join(__dirname,"../assets/reading08",name+".glb");
const optional={skip:!["Roxy_F08","Roxy_Staff"].every(n=>fs.existsSync(asset(n)))&&"Optional F08 models unavailable"};
const v=(...args)=>new T.Vector3(...args);

async function loadRig(){
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const load=name=>loader.parseAsync(Uint8Array.from(fs.readFileSync(asset(name))).buffer,"");
 const [{scene:actor,animations},{scene:wand}]=await Promise.all([load("Roxy_F08"),load("Roxy_Staff")]);
 const mixer=new T.AnimationMixer(actor),clip=mixer.clipAction(animations[0]);
 clip.play();clip.paused=true;mixer.update(0);actor.updateMatrixWorld(true);
 const socket=actor.getObjectByName("WandSocket"),aim=actor.getObjectByName("WandAim");
 function align(){
  actor.updateMatrixWorld(true);
  socket.getWorldPosition(wand.position);
  wand.quaternion.setFromUnitVectors(v(0,1,0),aim.getWorldPosition(v()).sub(wand.position).normalize());
  wand.rotateY(actor.rotation.y-.08);wand.updateMatrixWorld(true)
 }
 align();
 return {actor,wand,align,hand:actor.getObjectByName("Atlas_Hands"),rod:wand.getObjectByName("Staff_Body")}
}

test("models without the F08 gesture and ribbon channels are left intact",()=>{
 const actor=new T.Group(),wand=new T.Group();
 const hand=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial());
 hand.name="Atlas_Hands";actor.add(hand);
 const details=bindWand(actor,wand);
 details.pose();details.step(1/60);details.restore();details.dispose();
 assert.equal(hand.material.color.getHex(),0xffffff);
 assert.deepEqual(hand.geometry.morphAttributes,{})
});

test("the grip closes around the real shaft without moving its aim, the thumb or the page hand",optional,async()=>{
 const {actor,wand,align,hand,rod}=await loadRig();
 const bones=hand.skeleton.bones,attr=hand.geometry.attributes;
 const base=bones.map(b=>b.quaternion.clone()),pose=wand.matrixWorld.clone();
 const finger=/^(index|middle|ring|little)_(proximal|intermediate|distal)R$/;
 const color=hand.material.color.clone(),face=actor.getObjectByName("Atlas_Face").material.color.clone();
 const axis=rod.geometry.attributes.position;
 let radius=0;
 for(let i=0;i<axis.count;i++)if(Math.abs(axis.getY(i))<.065)
  radius=Math.max(radius,Math.hypot(axis.getX(i),axis.getZ(i)));
 assert.ok(radius>.013&&radius<.014);
 const pads=["index","middle","ring","little"].map(n=>{
  const ids=[];
  for(let i=0;i<attr.position.count;i++)if(bones[attr.skinIndex.getX(i)].name===n+"_distalR")ids.push(i);
  return ids
 });
 function checkPads(){
  const toWand=wand.matrixWorld.clone().invert().multiply(hand.matrixWorld);
  for(const ids of pads){
   let gap=Infinity;
   for(const i of ids){
    const p=hand.getVertexPosition(i,v()).applyMatrix4(toWand);
    gap=Math.min(gap,Math.hypot(p.x,p.z)-radius)
   }
   assert.ok(gap>0&&gap<.00062,"pad clearance in mm: "+gap*1000)
  }
 }
 // A separating plane for the opposing pads in the original shaft frame.
 // A positive interval separates whole faces, including their interiors.
 function thumbGap(){
  const toWand=wand.matrixWorld.clone().invert().multiply(hand.matrixWorld),axis=v(-.704,-.03,1).normalize();
  let thumb=-Infinity,index=Infinity;
  for(let i=0;i<attr.position.count;i++){
   const name=bones[attr.skinIndex.getX(i)].name;
   if(!/^(index|thumb)_.*R$/.test(name))continue;
   const distance=hand.getVertexPosition(i,v()).applyMatrix4(toWand).dot(axis);
   if(name.startsWith("thumb"))thumb=Math.max(thumb,distance);
   else index=Math.min(index,distance)
  }
  return index-thumb
 }
 assert.ok(thumbGap()<0);
 const water=createWaterPose(actor),details=bindWand(actor,wand,true);
 assert.equal(rod.geometry.morphAttributes.position,undefined);
 assert.ok(hand.material.color.b>color.b*.93&&hand.material.color.b<hand.material.color.g);
 assert.ok(actor.getObjectByName("Atlas_Face").material.color.equals(face));
 details.pose();details.pose();align();checkPads();
 assert.ok(wand.matrixWorld.equals(pose));
 assert.ok(thumbGap()>.0002&&thumbGap()<.0006);
 for(const [i,b] of bones.entries()){
  if(!finger.test(b.name))assert.ok(b.quaternion.equals(base[i]),b.name);
  else if(b.name.includes("distal"))assert.ok(b.quaternion.angleTo(base[i])>.035,b.name)
 }
 const curls=pads.map(ids=>{
  const i=attr.skinIndex.getX(ids[0]);
  return bones[i].quaternion.angleTo(base[i])
 });
 assert.equal(new Set(curls.map(a=>a.toFixed(2))).size,4);
 for(const strength of [0,.19,.36,.52,.72,.95,0]){
  details.restore();water.restore();
  for(const [i,b] of bones.entries())assert.ok(b.quaternion.equals(base[i]),b.name);
  water.pose(0,strength);
  const mirror=actor.getObjectByName("index_distalL"),original=mirror.quaternion.clone();
  details.pose();align();checkPads();
  assert.ok(mirror.quaternion.equals(original))
 }
 details.dispose();details.dispose();water.dispose();details.pose();
 assert.ok(hand.material.color.equals(color));
 for(const [i,b] of bones.entries())assert.ok(b.quaternion.equals(base[i]),b.name)
});

test("small independent tie movement is additive, rooted, reversible and disabled with reduced motion",optional,async()=>{
 const {actor,wand,align,rod}=await loadRig(),dynamics=createDynamics(actor,wand);
 const geometry=rod.geometry,base=geometry.morphAttributes.position,weights=rod.morphTargetInfluences;
 assert.equal(base.length,2);
 const reduced=bindWand(actor,wand,true);
 reduced.step(.02);reduced.dispose();
 assert.equal(geometry.morphAttributes.position,base);
 const details=bindWand(actor,wand),p=geometry.attributes.position;
 const shapes=geometry.morphAttributes.position;
 assert.equal(shapes[0],base[0]);assert.equal(shapes[1],base[1]);
 const tips=[];
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i);
  if(x>-.067||y>=.302){
   for(const a of shapes.slice(2))assert.equal(v().fromBufferAttribute(a,i).lengthSq(),0);
  }else{
   const k=+(x<-.132);
   if(tips[k]===undefined||y<p.getY(tips[k]))tips[k]=i
  }
 }
 const position=i=>rod.getVertexPosition(i,v()).sub(v().fromBufferAttribute(p,i));
 const displacements=[[],[]];
 for(let f=0;f<360;f++){
  details.step(1/60);
  for(const [k,i] of tips.entries()){
   const delta=position(i);
   assert.ok(delta.length()<.009);
   const series=displacements[k];
   if(series.length)assert.ok(delta.distanceTo(series.at(-1))<.00045);
   series.push(delta)
  }
 }
 for(const series of displacements)assert.ok(Math.max(...series.map(p=>Math.abs(p.x)))>.002);
 assert.ok(displacements[0].some((p,i)=>p.z*displacements[1][i].z<0));
 let peak=0;
 for(let i=0;i<=45;i++){
  dynamics.restore();actor.rotation.y=.92*Math.sin(i*.11);align();dynamics.step(1/60);
  const before=rod.morphTargetInfluences.slice(0,2);
  details.step(1/60);
  assert.deepEqual(rod.morphTargetInfluences.slice(0,2),before);
  peak=Math.max(peak,position(tips[0]).length())
 }
 assert.ok(peak>.02);
 details.dispose();
 assert.equal(geometry.morphAttributes.position,base);
 assert.equal(rod.morphTargetInfluences,weights);
 dynamics.dispose();
 assert.equal(geometry.morphAttributes.position,undefined)
});
