"use strict";
const fs=require("node:fs");
const path=require("node:path");
const T=require("three");
const here=path.resolve(__dirname,"..");
// Remove only texture references to load the production skin and animation in Node.
async function load(name){
 const file=fs.readFileSync(path.join(here,"assets/reading08/"+name+".glb"));
 const size=file.readUInt32LE(12),j=JSON.parse(file.toString("utf8",20,20+size));
 delete j.textures;delete j.images;delete j.samplers;delete j.extensionsUsed;delete j.extensionsRequired;
 for(const m of j.materials){delete m.pbrMetallicRoughness;delete m.normalTexture;delete m.emissiveTexture;delete m.occlusionTexture}
 const json=Buffer.from(JSON.stringify(j)),len=(json.length+3)&~3;
 const body=file.subarray(20+size);
 const b=Buffer.alloc(20+len+body.length,32);file.copy(b,0,0,20);b.writeUInt32LE(b.length,8);b.writeUInt32LE(len,12);json.copy(b,20);body.copy(b,20+len);
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 return new GLTFLoader().parseAsync(b.buffer,"")
}
async function setup(){
 const a=await load("Roxy_F08"),w=await load("Roxy_Staff");
 const c=a.scene,wand=w.scene;
 const mixer=new T.AnimationMixer(c),action=mixer.clipAction(a.animations[0]);action.play();action.paused=true;
 const q=new T.Quaternion(),v=new T.Vector3(),y=new T.Vector3(0,1,0);
 const socket=c.getObjectByName("WandSocket"),ref=c.getObjectByName("WandAim");
 const h=c.getObjectByName('head');
 let rest=h.quaternion.clone();
 function pose(time=0,yaw=0,pitch=0,nod=0){
  h.quaternion.copy(rest);action.time=time;mixer.update(0);rest.copy(h.quaternion);
  c.rotation.y=yaw;c.updateMatrixWorld(true);
  h.parent.getWorldQuaternion(q);
  h.quaternion.premultiply(new T.Quaternion().setFromEuler(new T.Euler(pitch,nod,0)).multiply(q).premultiply(q.invert()));
  c.updateMatrixWorld(true);
  socket.getWorldPosition(wand.position);ref.getWorldPosition(v);
  wand.quaternion.setFromUnitVectors(y,v.sub(wand.position).normalize());wand.rotateY(yaw-.08);wand.updateMatrixWorld(true);
 }
 pose();
 return {c,wand,pose}
}

const test=require('node:test');
const assert=require('node:assert/strict');
const {createDynamics}=require('../src/reading-dynamics.js');

test('F08 dynamics follow the loaded chains, conserve lengths, settle and detach',{skip:!fs.existsSync(path.resolve(__dirname,"../assets/reading08")) && "Optional local 3D model unavailable"},async()=>{
 const {c,wand,pose}=await setup();
 const braids=[];
 c.traverse(b=>{if(b.isBone&&b.name.startsWith('braid'))braids.push(b)});
 assert.equal(braids.length,6);
 const locks=c.getObjectByName('Atlas_Locks'),coat=c.getObjectByName('Atlas_Body'),ribbon=wand.getObjectByName('Staff_Body');
 const old=locks.material.onBeforeCompile;
 const reduced=createDynamics(c,wand,true);
 reduced.step(1/60);assert.equal(locks.morphTargetInfluences,undefined);
 reduced.dispose();assert.equal(locks.material.onBeforeCompile,old);
 const d=createDynamics(c,wand);
 const sample=(angle,dt=1/60)=>{
  d.restore();pose(0,angle);
  const before=braids.map(b=>b.quaternion.clone());
  d.step(dt);
  for(const bone of braids){
   const other=bone.children.find(o=>o.name.startsWith('braid'));
   if(other){
    const length=bone.getWorldPosition(new T.Vector3()).distanceTo(other.getWorldPosition(new T.Vector3()));
    assert.ok(Math.abs(length-other.position.length())<1e-5)
   }
   assert.ok(Math.abs(bone.quaternion.lengthSq()-1)<1e-5)
  }
  for(const mesh of [locks,coat,ribbon])assert.ok(mesh.morphTargetInfluences.every(t=>Number.isFinite(t)&&Math.abs(t)<=1));
  const rot=braids.map(b=>b.quaternion.clone());
  d.restore();assert.ok(braids.every((b,i)=>b.quaternion.equals(before[i])));
  return rot
 };
 for(let i=0;i<75;i++)sample(0);
 const steady=sample(0);
 for(let i=1;i<=9;i++)sample(i*.078);
 const swing=sample(.78);
 assert.ok(steady.every((q,i)=>q.angleTo(swing[i])>.002));
 for(const mesh of [locks,coat,ribbon])assert.ok(mesh.morphTargetInfluences.some(t=>Math.abs(t)>.02));
 sample(-2.28,.17);sample(0,NaN);
 for(let i=0;i<140;i++)sample(0);
 const settled=sample(0);
 assert.ok(steady.every((q,i)=>q.angleTo(settled[i])<.003));
 const g=ribbon.geometry,p=g.attributes.position;
 let moving=0;
 for(let i=0;i<p.count;i++){
  const dz=g.morphAttributes.position[0].getZ(i);
  if(p.getX(i)>=-.067||p.getY(i)>=.324)assert.equal(dz,0);
  if(dz)moving++
 }
 assert.ok(moving>100);
 d.dispose();d.dispose();
 assert.equal(locks.material.onBeforeCompile,old);
 for(const mesh of [locks,coat,ribbon])assert.equal(mesh.geometry.morphAttributes.position,undefined)
});
