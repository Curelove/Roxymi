"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),T=require("three");
const {createPerformance}=require("../src/reading-performance.js");
const {createWaterPose}=require("../src/reading-water-pose.js");
const {bindSpells}=require("../src/reading-spells.js");
const file=path.resolve(__dirname,"../assets/reading08/Roxy_F08.glb");
const privateRig={skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"};
const V=(...p)=>new T.Vector3(...p);
const ease=(x,a,b)=>T.MathUtils.smoothstep(x,a,b);
async function load(reduced=false){
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene,animations}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(file)).buffer,"");
 const mixer=new T.AnimationMixer(scene),action=mixer.clipAction(animations[0]);
 action.play();action.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 const acting=createPerformance(reduced);acting.bind(scene);
 const rig=createWaterPose(scene),spells=bindSpells(scene,reduced,rig),bones=new Map();
 scene.traverse(o=>{if(o.isBone||o.name.startsWith("Wand"))bones.set(o.name,o)});
 const at=name=>scene.worldToLocal(bones.get(name).getWorldPosition(V()));
 const offset=()=>bones.get("handR").worldToLocal(bones.get("WandSocket").getWorldPosition(V()));
 const grip=offset(),left=at("footL"),right=at("footR");
 let prior=null;
 const reset=()=>{
  spells.restore();
  if(prior)for(const [b,q] of prior)assert.ok(b.quaternion.equals(q),"failed to restore "+b.name);
  rig.restore();acting.restore()
 };
 function step(dt,weight=0,angle=0,sight=null){
  const pulse=acting.advance(dt);
  reset();
  action.time=pulse;mixer.update(0);scene.rotation.y=angle;
  acting.tick(dt,1,0,-.3,false,null,{},false,sight);
  rig.pose(acting.incantation,0,{});
  prior=Array.from(bones.values(),b=>[b,b.quaternion.clone()]);
  spells.pose(dt,acting.incantation,weight,{},sight);scene.updateMatrixWorld(true);
  for(const [b] of prior)assert.ok(Number.isFinite(b.quaternion.lengthSq()),"invalid orientation "+b.name);
  assert.ok(offset().distanceTo(grip)<.00001,"shaft slipped inside the glove");
  assert.ok(at("footL").distanceTo(left)<.00001&&at("footR").distanceTo(right)<.00001,"feet shifted");
  const palm=at("handL"),fore=palm.clone().sub(at("lower_armL")),digit=at("middle_proximalL").sub(palm);
  const orientation=bones.get("handL").getWorldQuaternion(new T.Quaternion());
  const {y,w}=bones.get("handL").quaternion;
  return {palm,staff:at("WandSocket"),tip:at("index_distalL"),up:V(0,0,-1).applyQuaternion(orientation).y,
   bend:fore.angleTo(digit),twist:Math.abs(Math.atan2(2*y*w,w*w-y*y)),phase:acting.incantation}
 }
 return {step,spells,bones,scene,invoke(name){spells.select(name);acting.invoke()},close(){
  reset();mixer.stopAllAction();mixer.uncacheRoot(scene);acting.dispose();rig.dispose()
 }}
}
test("unsupported rigs do not acquire a gesturing layer",()=>{
 const c=new T.Group();
 assert.equal(bindSpells(null,false,null),null);
 assert.equal(bindSpells(c,false,{}),null);
 assert.equal(bindSpells(c,false,{aimHand(){throw Error('no hand')}}),null);
 assert.equal(c.children.length,0)
});
test("the three rankings read as gathering, lifting and spreading at different frame rates",privateRig,async()=>{
 const r=await load();
 try{
  for(const fps of [24,60,120]){
   const peak={};
   for(const mode of ["score","publicScore",""]){
    r.invoke(mode);
    let previous;
    for(let i=1;i<=2*fps;i++){
     const f=r.step(1/fps,0,.54*Math.sin(2*i/fps));
     if(i===Math.round(.92*fps))peak[mode]=f;
     if(previous){
      assert.ok(f.palm.distanceTo(previous.palm)*fps<1.72,"wrist jump");
      assert.ok(f.tip.distanceTo(previous.tip)*fps<2.92,"index jump");
      assert.ok(f.staff.distanceTo(previous.staff)*fps<1.13,"staff jump")
     }
     assert.ok(f.bend<.60&&f.twist<1.14,"wrist folded");
     previous=f
    }
    assert.equal(previous.phase,0);assert.ok(previous.palm.y<.93);
    assert.ok(peak[mode].up>.76,"palm should face the water")
   }
   assert.ok(peak.score.palm.x+.16<peak[""].palm.x);
   assert.ok(peak.publicScore.staff.y>peak.score.staff.y+.096);
   assert.ok(peak.publicScore.palm.y+.104<peak.score.palm.y)
  }
 }finally{r.close()}
});
test("the water mirror retains the supporting hand after recitation and lowers it on exit",privateRig,async()=>{
 const r=await load();
 try{
  for(const fps of [24,60]){
   r.invoke("orb");
   let prev,min=Infinity,max=-Infinity;
   for(let i=1;i<=fps*5;i++){
    const t=i/fps,w=ease(t,0,.61)*(1-ease(t,4,4.46));
    const f=r.step(1/fps,w,-.082,{x:t<2.7?.15:-.25,y:1.24,z:.74,weight:w});
    if(prev)assert.ok(f.palm.distanceTo(prev.palm)*fps<1.76,"orb gesture jumped");
    if(t>1.95&&t<4){
     assert.equal(f.phase,0);assert.ok(f.up>.84);
     assert.ok(f.palm.z>.34&&f.palm.x<.17,"wrist should still support the orb");
     min=Math.min(min,f.palm.y);max=Math.max(max,f.palm.y)
    }
    prev=f
   }
   assert.ok(max-min>.005&&max-min<.016,"small breathing motion during the hold");
   assert.ok(prev.palm.y<.93&&prev.palm.z<.08)
  }
 }finally{r.close()}
});
test("rapid changes blend before the chant ends, then yield to the page hand",privateRig,async()=>{
 const r=await load();
 try{
  const choices=new Map([[1,"score"],[30,"publicScore"],[44,""],[70,"score"],[89,"publicScore"]]);
  let prev;
  for(let i=1;i<=240;i++){
   if(choices.has(i))r.invoke(choices.get(i));
   const f=r.step(1/60,0,1.63);
   if(prev){
    assert.ok(f.palm.distanceTo(prev.palm)<.039,"interrupted wrist");
    assert.ok(f.staff.distanceTo(prev.staff)<.022,"interrupted shaft")
   }
   prev=f
  }
  assert.equal(prev.phase,0);
  const base=[...r.bones.values()].map(b=>[b,b.quaternion.clone()]);
  r.spells.select("score");
  r.spells.pose(1/60,.51,.62,{read:1,reach:1,press:1});
  for(const [b,q] of base)assert.ok(b.quaternion.equals(q),"occupied hand changed "+b.name)
 }finally{r.close()}
});
test("reduced motion skips ranking gestures but keeps a static cast in the mirror",privateRig,async()=>{
 const r=await load(true);
 try{
  r.invoke("score");const off=r.step(.033);
  assert.equal(off.phase,0);assert.ok(off.palm.y<.93);
  r.invoke("orb");const first=r.step(.016,1);
  assert.ok(first.palm.z>.34);
  for(let i=0;i<100;i++){
   const f=r.step(1/30,1);
   assert.ok(first.palm.distanceTo(f.palm)<1e-7&&first.tip.distanceTo(f.tip)<1e-7)
  }
  const end=r.step(.033);
  assert.ok(end.palm.distanceTo(off.palm)<1e-7)
 }finally{r.close()}
});
test("a wide mirror gets a follow-through from the head and palm, with no residual twist after dismissal",privateRig,async()=>{
 const r=await load();
 try{
  const head=r.bones.get("head"),skin=r.scene.getObjectByName("Atlas_Face").skeleton;
  const inverse=skin.boneInverses[skin.bones.indexOf(head)];
  const target={x:.55,y:1.37,z:.68,weight:1};
  const first=r.step(1/60);
  r.invoke("orb");
  let last;
  for(let i=1;i<=260;i++){
   const t=i/60,w=ease(t,0,.655)*(1-ease(t,3.5,3.99));
   target.weight=w;
   const f=r.step(1/60,w,-.082+.144*w,target);
   if(t>1.55&&t<3.5){
    const eyes=V(0,1.514,.0902).applyMatrix4(inverse).applyMatrix4(head.matrixWorld);
    const forward=V(0,0,1).transformDirection(inverse).transformDirection(head.matrixWorld);
    const ray=V().copy(target).sub(eyes).normalize();
    assert.ok(forward.angleTo(ray)<.32,"head did not turn towards the mirror");
    assert.ok(f.palm.x>.173&&f.palm.z>.31&&f.up>.8,"palm did not follow the departing sphere");
    assert.ok(f.bend<.64&&f.twist<1.12,"wrist folded towards the sphere")
   }
   last=f
  }
  assert.ok(last.palm.distanceTo(first.palm)<1e-6&&last.staff.distanceTo(first.staff)<1e-6)
 }finally{r.close()}
});
test("ranking pickup starts at the current wrist if a half-formed or settled mirror is dismissed",privateRig,async()=>{
 const r=await load();
 try{
  for(const stop of [.19,.34,.51,.93,1.15,2.65]){
   r.invoke("orb");
   const fps=120;
   let previous,orientation,entry=0;
   for(let i=1;i<=(stop>1?4.8:2)*fps;i++){
    const t=i/fps;
    if(i===Math.ceil((stop+.093)*fps))r.invoke("score");
    entry=T.MathUtils.clamp(entry+(t<=stop?1/.655:-1/.49)/fps,0,1);
    const w=ease(entry,0,1);
    const f=r.step(1/fps,w,-.082+.144*w,w?{x:-.057+.628*w,y:1.426-.056*w,z:.68,weight:w}:null);
    const wrist=r.bones.get("handL").quaternion;
    if(previous){
     assert.ok(f.palm.distanceTo(previous.palm)*fps<2,"palm jumped");
     assert.ok(f.staff.distanceTo(previous.staff)*fps<1.25,"staff jumped");
     assert.ok(orientation.angleTo(wrist)*fps<13,"wrist snapped")
    }
    previous=f;orientation=wrist.clone()
   }
   assert.equal(previous.phase,0);assert.ok(previous.palm.y<.93)
  }
 }finally{r.close()}
});
