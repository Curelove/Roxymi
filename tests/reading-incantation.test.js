"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const T=require("three");
const {createPerformance}=require("../src/reading-performance.js");
const fs=require("node:fs"),path=require("node:path");
// Load the shipped rest skin and clip in Node without a DOM texture decoder.
async function setup(){
 const file=fs.readFileSync(path.resolve(__dirname,"../assets/reading08/Roxy_F08.glb"));
 const size=file.readUInt32LE(12),j=JSON.parse(file.toString("utf8",20,20+size));
 for(const key of ["textures","images","samplers","extensionsUsed","extensionsRequired"])delete j[key];
 j.materials=j.materials.map(({name})=>({name}));
 const json=Buffer.from(JSON.stringify(j)),len=(json.length+3)&~3;
 const body=file.subarray(20+size),b=Buffer.alloc(20+len+body.length,32);
 file.copy(b,0,0,20);b.writeUInt32LE(b.length,8);b.writeUInt32LE(len,12);json.copy(b,20);body.copy(b,20+len);
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loaded=await new GLTFLoader().parseAsync(b.buffer,""),c=loaded.scene;
 const mixer=new T.AnimationMixer(c),action=mixer.clipAction(loaded.animations[0]);action.play();action.paused=true;
 mixer.update(0);c.updateMatrixWorld(true);
 return {c,mixer,action}
}
test("F08 recitation: breath, three vowels, closed eyes, hand arc, individual fingers, exact return",{skip:!fs.existsSync(path.resolve(__dirname,"../assets/reading08")) && "Optional local 3D model unavailable"},async()=>{
 const {c,mixer,action}=await setup();
 for(const fps of [30,60,120]){
  const performance=createPerformance(false);
  assert.equal(performance.bind(c).length,5);
  const shader={uniforms:{},fragmentShader:"#include <map_fragment>"};
  performance.setup(shader);
  assert.match(shader.fragmentShader,/lashRim\(srcX/);
  const speech=shader.uniforms.readingSpeech.value;
  const chest=c.getObjectByName("chest"),startChest=chest.position.clone();
  const fingers=[];
  c.traverse(b=>{if(b.isBone&&/_(proximal|intermediate|distal)L$/.test(b.name))fingers.push([b,b.quaternion.clone(),0])});
  assert.equal(fingers.length,15);
  const tip=performance.handTip.clone(),prev=tip.clone();
  let peaks=0,high=false,rise=0,lift=0,jump=0,closed=0,openPalm=0;
  performance.invoke();
  for(let i=1;i<=fps*1.8;i++){
   performance.restore();
   action.time=performance.advance(1/fps);mixer.update(0);
   performance.tick(1/fps,1,0,-.3,false,{x:-.12,y:1.23,z:.77,soft:1,active:true});
   c.updateMatrixWorld(true);
   if(i===Math.round(fps*.45))performance.invoke(); // early retrigger coalesces
   const next=performance.handTip;
   jump=Math.max(jump,prev.distanceTo(next)*fps);prev.copy(next);
   // The free hand now presents the crystal to the side, not up beside the face.
   const palmNormal=new T.Vector3(0,0,-1).applyQuaternion(c.getObjectByName('handL').getWorldQuaternion(new T.Quaternion()));
   if(next.x>.48&&next.y>1.23&&next.y<1.35&&palmNormal.y>.84)openPalm++;
   lift=Math.max(lift,next.y-tip.y);rise=Math.max(rise,chest.position.y-startChest.y);
   if(performance.expression.value.z>.999)closed++;
   if(!high&&speech.x>.35)peaks++;
   high=speech.x>.35;
   for(const f of fingers)f[2]=Math.max(f[2],f[0].quaternion.angleTo(f[1]))
  }
  assert.equal(performance.incantation,0);
  assert.equal(peaks,3);
  assert.ok(closed/fps>.65&&rise>.006);
  assert.ok(openPalm/fps>.28&&lift>.46&&lift<.57&&jump<2.7,"continuous hand arc "+JSON.stringify({lift,jump,openPalm}));
  performance.restore();
  assert.ok(chest.position.distanceTo(startChest)<1e-7);
  for(const [b,q,a] of fingers)assert.ok(a>.025&&b.quaternion.angleTo(q)<1e-5,b.name);
  console.log({fps,peaks,closed,lift,jump})
 }
});
test("reduced-motion recitation is disabled; repeated late requests queue a single release",()=>{
 for(const reduced of [true,false]){
  const performance=createPerformance(reduced);
  performance.invoke();performance.advance(1.25);
  performance.invoke();performance.invoke();performance.advance(.55);
  assert.equal(performance.incantation>0,!reduced);
  performance.advance(1.8);assert.equal(performance.incantation,0)
 }
});

test("strong dual grip, cold open, release and nape UV seams",{skip:!fs.existsSync(path.resolve(__dirname,"../assets/reading08")) && "Optional local 3D model unavailable"},async()=>{
 const {c,mixer,action}=await setup();
 const g=c.getObjectByName('Atlas_Weave').geometry,old=g.attributes.position;
 const {refineLocks}=require('../src/reading-locks.js');
 assert.equal(refineLocks(c),true);assert.equal(refineLocks(c),false);
 const {position,skinIndex,skinWeight,normal,uv}=g.attributes;
 assert.equal(position.count,old.count+12*(27*17-14*9)+24*8);
 const seams=new Map();
 for(let i=0;i<position.count;i++){
  const y=uv.getY(i);
  if(y>.7485&&y<.7675)continue; // split end caps checked in reading-seams.test.js
  if(y<.5445||y>.7435){
   for(let k=0;k<3;k++)assert.equal(position.array[3*i+k],old.array[3*i+k]);
   continue
  }
  const key=Math.floor(uv.getX(i)/.0825)+'/'+y;
  assert.equal(skinIndex.getX(i),6);
  const joint=Math.floor(uv.getX(i)/.0825)<6?7:10;
  if(y<.67)assert.equal(skinWeight.getX(i),1);
  if(skinWeight.getY(i)>0)assert.equal(skinIndex.getY(i),joint);
  assert.ok(Math.abs(1-skinWeight.getX(i)-skinWeight.getY(i))<1e-6);
  if(!seams.has(key))seams.set(key,[]);seams.get(key).push(i);
 }
 assert.equal(seams.size,12*27);
 const bridges=[0,0];
 for(const [key,row] of seams)if(skinWeight.getY(row[0])>.05)bridges[Number(key.split('/')[0])<6?0:1]++;
 assert.ok(bridges.every(n=>n>4));
 for(const row of seams.values()){
  row.sort((a,b)=>uv.getX(a)-uv.getX(b));assert.equal(row.length,17);
  for(const attr of [position,normal])assert.ok(new T.Vector3().fromBufferAttribute(attr,row[0]).distanceTo(new T.Vector3().fromBufferAttribute(attr,row[16]))<1e-6)
 }
 const stage=fs.readFileSync(path.resolve(__dirname,'../src/reading-stage.js'),'utf8');
 assert.match(stage,/mixer\.update\(0\);character\.updateMatrixWorld\(true\);[\s\S]{0,50}acting\.bind\(character\)/);
 mixer.update(0);c.updateMatrixWorld(true);
 const acting=createPerformance(false);acting.bind(c);
 const rig=require('../src/reading-water-pose.js').createWaterPose(c);
 const sock=c.getObjectByName("WandSocket"),get=()=>sock.getWorldPosition(new T.Vector3());
 for(const fps of [30,60,120]){
  let last=get(),peak=0,count=0;
  for(let i=0;i<3*fps;i++){
   if(i===fps/2)acting.request(0);
   rig.restore();acting.restore();action.time=acting.advance(1/fps);mixer.update(0);
   acting.tick(1/fps,0,0,0,false,null);rig.pose(0,acting.phase);c.updateMatrixWorld(true);
   if(acting.phase>.42&&acting.phase<.63){assert.ok(rig.error()<.003);count++}
   const point=get();peak=Math.max(peak,point.y);
   if(!acting.phase)assert.ok(point.y<1.12&&point.z>.22);
   assert.ok(point.distanceTo(last)*fps<3.6);last=point
  }
  assert.ok(count>=10&&peak>1.24)
 }
 acting.dispose()
});
