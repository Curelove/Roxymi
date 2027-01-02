"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const T=require("three");
const {createAttention}=require("../src/reading-attention");
const {createPerformance}=require("../src/reading-performance");
const {bindGaze}=require("../src/reading-gaze");
const file=path.join(__dirname,"../assets/reading08/Roxy_F08.glb");
const optional={skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"};
const state={x:0,y:.63,near:.71,rest:{},desk:0,reading:false,quiz:false,tracking:false,
 nod:0,mood:0,moment:0,chant:0,phase:0,kind:0};
const V=(x,y,z)=>new T.Vector3(x,y,z);

async function actor(){
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"materials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene,animations}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(file)).buffer,"");
 const mixer=new T.AnimationMixer(scene);mixer.clipAction(animations[0]).play();
 mixer.update(0);scene.updateMatrixWorld(true);
 return scene
}
const uniform=rig=>{
 const s={uniforms:{},fragmentShader:"#include <map_fragment>"};
 rig.setup(s);return s.uniforms
};

test("Fixations hold between jumps, include a line break and respect the frame rate",()=>{
 const times=[];
 for(const fps of [30,60,120]){
  const attention=createAttention(false);
  const x=[],y=[],changes=[];
  for(let i=0;i<fps*4;i++){
   const g=attention.step(1/fps,{...state,reading:true});
   if(i&&x[i-1]!==g.x)changes.push(i/fps);
   x.push(g.x);y.push(g.y)
  }
  assert.ok(changes.length>=10&&changes.length<16);
  assert.ok(changes.every((v,i)=>v-(changes[i-1]||0)>.17));
  assert.ok(Math.max(...x)-Math.min(...x)>.38);
  assert.ok(Math.max(...y)-Math.min(...y)>.09);
  times.push(changes)
 }
 for(const row of times)row.forEach((t,i)=>assert.ok(Math.abs(t-times[0][i])<.036))
});

test("The journal samples its moving line once per stop and yields to a selected cover",()=>{
 const attention=createAttention(false),target={active:false,away:0};
 const step=(x,y=.69)=>attention.step(1/60,{...state,desk:1,target,x,y});
 for(let i=0;i<18;i++)assert.equal(step(i/30).x,0);
 for(let i=18;i<22;i++)step(i/30);
 assert.ok(step(.72).x>.6);
 target.active=true;
 assert.equal(step(-.69).x,-.69);
 target.soft=1;
 const illustration=step(-.66).y;
 for(let i=0;i<43;i++)step(-.66);
 const caption=step(-.66).y;
 assert.ok(caption-illustration>.14);
 for(let i=0;i<72;i++)step(-.66);
 assert.equal(step(-.66).y,illustration);
 target.active=false;target.away=.75;
 assert.equal(step(.32,.21).y,.21);
 assert.equal(step(.25,.23).x,.25)
});

test("Blinks vary in spacing and stay clear of fingertips, sleep and recitation",()=>{
 for(const fps of [24,30,60,120]){
  const attention=createAttention(false),blinks=[];
  let closed=false;
  for(let i=0;i<fps*41;i++){
   const t=i/fps,turn=t>=3&&t<5,chant=t>=7&&t<9,sleep=t>=13&&t<15;
   const g=attention.step(1/fps,{...state,chant:chant?.36:0,
    rest:turn?{read:1,time:6,turn:1,direction:1,press:1,reach:1,stroke:.03}:{sleep:sleep?1:0}});
   if(turn||chant||sleep)assert.equal(g.blink,0);
   if(!closed&&g.blink>.95)blinks.push(t);
   closed=g.blink>.95
  }
  assert.ok(blinks[0]>=5&&blinks[0]<5.28);
  assert.ok(blinks.length>=5&&blinks.length<=9);
  assert.ok(blinks.every((t,i)=>!i||t-blinks[i-1]>3));
  assert.ok(new Set(blinks.slice(1).map((t,i)=>(t-blinks[i]).toFixed(1))).size>=3)
 }
});

test("Read both directions at the paper corner before the finger reaches it",()=>{
 for(const direction of [1,-1]){
  const attention=createAttention(false);
  const point=(stroke,press=0)=>{
   const rest={read:1,turn:1,time:2.3,stroke,direction,press};
   const s=attention.step(1/60,{...state,rest});
   return {...s.point}
  };
  const early=point(-.74),touch=point(0,1),landing=point(.65);
  assert.ok(early.x*direction>.11&&early.y<-.05);
  assert.ok(touch.x*direction>.11&&touch.y<-.05);
  assert.ok(landing.x*direction<-.07&&landing.y>.02);
  const shut=attention.step(1/60,{...state,rest:{read:1,time:6,turn:1,fold:1}});
  assert.ok(Math.abs(shut.point.x)<.001&&Math.abs(shut.point.y)<.001)
 }
});

test("A loose leaf moves first. She catches it with a raised brow, then stays on its last word",()=>{
 const a=createAttention(false),b=createAttention(false);
 const step=(u,rig,wind=true)=>{
  const s=rig.step(1/60,{...state,rest:{read:1,turn:1,time:5,wind,direction:-1,stroke:u}});
  return {...s,point:{...s.point}}
 };
 assert.deepEqual(step(.03,a),step(-2,b,false));
 const catchUp=step(.24,a),rest=step(-2,b,false);
 assert.ok(catchUp.brow>rest.brow+.55&&catchUp.lift>rest.lift+.21&&catchUp.shine>rest.shine);
 assert.ok(catchUp.point.y<-.06&&catchUp.blink===0);
 const land=step(.84,a),resume=step(.89,a);
 assert.ok(land.point.x>.078&&Math.abs(land.point.x-resume.point.x)<.007&&resume.point.y>.04)
});

test("A quiz response looks up then releases. Reduced motion ignores gestures and orb",()=>{
 for(const reduced of [false,true]){
  const rig=createPerformance(reduced,()=>.31),u=uniform(rig);
  const tick=()=>{rig.advance(1/60);rig.tick(1/60,0,0,0,true,null,{},false,reduced?V(.2,1.35,.48):null)};
  for(let i=0;i<45;i++)tick();
  const first=rig.expression.value.clone();
  rig.respond(true);
  for(let i=0;i<13;i++)tick();
  if(reduced){
   assert.deepEqual(rig.expression.value.toArray(),first.toArray());
   assert.deepEqual(u.readingAttention.value.toArray(),[0,0,0])
  }else{
   assert.ok(rig.expression.value.y<-.10&&rig.expression.value.x>-.10);
   assert.ok(u.readingAttention.value.x>.41)
  }
  for(let i=0;i<105;i++)tick();
  assert.ok(Math.abs(rig.expression.value.y-first.y)<.01);
  rig.dispose()
 }
});

test("F08 projects from the painted midpoint, respects head rotation and never diverges",optional,async()=>{
 const root=await actor(),gaze=bindGaze(root),face=root.getObjectByName("Atlas_Face"),head=root.getObjectByName("head");
 assert.ok(gaze);
 const origin=V(0,1.514,.0902),frame=new T.Matrix4();
 for(const angle of [-1.2,0,.79]){
  root.rotation.y=angle;root.updateMatrixWorld(true);
  frame.multiplyMatrices(head.matrixWorld,face.skeleton.boneInverses[face.skeleton.bones.indexOf(head)]);
  const see=(x,y,z)=>({...gaze.project(V(x,y,z).add(origin).applyMatrix4(frame))});
  assert.ok(see(.18,0,.51).x>.72&&see(-.18,0,.51).x<-.72);
  const near=see(0,-.16,.27),far=see(0,-.16,2.8);
  assert.ok(Math.abs(near.x)<.0001&&near.y>.9&&near.near>.89&&far.near<.02);
  assert.equal(see(.14,.12,-.3).weight,0)
 }
 root.rotation.y=0;root.updateMatrixWorld(true);
 const vertices=[3479,4222,3141,3960];
 const sample=()=>vertices.map(i=>face.getVertexPosition(i,V()).applyMatrix4(face.matrixWorld));
 const rest=sample();
 gaze.aim(0,0,1);root.updateMatrixWorld(true);
 const delta=sample().map((point,i)=>point.sub(rest[i]));
 assert.ok(delta[0].x>0&&delta[1].x<0);
 assert.ok(delta.every(p=>p.length()<.00055));
 for(const p of delta.slice(2))assert.ok(p.length()<1e-7);
 gaze.restore();root.updateMatrixWorld(true);
 sample().forEach((point,i)=>assert.ok(point.distanceTo(rest[i])<1e-7))
});

test("Late book and world targets cannot apply a second timestep or alter the pose",optional,async()=>{
 const root=await actor(),rig=createPerformance(false);
 rig.bind(root);
 const uniforms=uniform(rig),pivot=new T.Group(),book=new T.Group();
 pivot.add(book);book.rotation.y=Math.PI;book.position.set(0,1.351,.467);
 const head=root.getObjectByName("head"),hand=root.getObjectByName("index_distalL");
 const tick=(rest,orb)=>{
  rig.restore();rig.advance(1/60);rig.tick(1/60,0,0,0,false,null,rest,false,orb);
  const neck=head.quaternion.clone(),finger=hand.getWorldPosition(V());
  rig.finishGaze(book);
  const snap=rig.expression.value.toArray(),before=uniforms.readingFocus.value;
  rig.finishGaze(book);
  assert.deepEqual(rig.expression.value.toArray(),snap);
  assert.equal(uniforms.readingFocus.value,before);
  assert.ok(head.quaternion.angleTo(neck)<1e-6);
  assert.ok(hand.getWorldPosition(V()).distanceTo(finger)<1e-7);
  assert.ok(snap.every(Number.isFinite));
  return snap
 };
 for(let i=0;i<24;i++)tick({},V(-.33,1.41,.69));
 assert.ok(rig.expression.value.x<-.78);
 for(let i=0;i<24;i++)tick({},V(.33,1.41,.69));
 assert.ok(rig.expression.value.x>.78);
 for(let i=0;i<30;i++)tick({},{x:NaN,y:1.4,z:.41});
 assert.ok(Math.abs(rig.expression.value.x+.18)<.001);
 for(let i=0;i<36;i++)tick({read:1,turn:1,reach:1,press:1,time:3,stroke:.02,direction:1});
 assert.ok(rig.expression.value.x<-.65);
 assert.ok(rig.expression.value.y>.71);
 assert.equal(rig.expression.value.z,0);
 rig.dispose()
});
