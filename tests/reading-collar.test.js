"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const T=require("three");
const {fitCollars}=require("../src/reading-shoulder");
const {fitCapeEdges}=require("../src/reading-cape-fit");
const {bindCollar}=require("../src/reading-collar");
const {createDynamics}=require("../src/reading-dynamics");
const file=path.resolve(__dirname,"../assets/reading08/Roxy_F08.glb");
const local={skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"};

async function load(){
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene,animations}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(file)).buffer,"");
 const mixer=new T.AnimationMixer(scene),clip=mixer.clipAction(animations[0]);
 clip.play();clip.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 assert.ok(fitCollars(scene));
 assert.ok(fitCapeEdges(scene));
 const find=name=>scene.getObjectByName(name);
 return {scene,find,body:find("Atlas_Body"),detail:find("Atlas_Detail"),facings:find("Atlas_Facings")}
}
const vec=()=>new T.Vector3();

test("A room without a matched F08 outfit retains its own meshes",()=>{
 assert.equal(bindCollar(null),null);
 const scene=new T.Group();
 assert.equal(bindCollar(scene),null);
 assert.equal(scene.children.length,0)
});

test("The standing collar leaves another front trim and unrelated accessories alone",local,async()=>{
 const {scene,detail,facings}=await load();
 const d=detail.geometry,f=facings.geometry;
 const idx=d.index.getX(1632*3);
 d.index.setX(1632*3,42);
 assert.equal(bindCollar(scene),null);
 d.index.setX(1632*3,idx);
 d.attributes.position.setY(1058,1.45);
 assert.equal(bindCollar(scene),null);
 assert.equal(detail.geometry,d);assert.equal(facings.geometry,f)
});

test("An unrecognised nape mesh leaves both lapels and the shared hair atlas unchanged",local,async()=>{
 const {scene,detail,facings,find}=await load();
 const g=find("Atlas_Weave").geometry,d=detail.geometry,f=facings.geometry;
 const uv=g.attributes.uv,old=uv.getX(3050),idx=g.index;
 uv.setX(3050,.42);
 assert.equal(bindCollar(scene),null);
 uv.setX(3050,old);
 const start=idx.array.findIndex(i=>i>=3050&&i<4298),top=idx.getX(start);
 assert.ok(start>0);
 idx.setX(start,10);
 assert.equal(bindCollar(scene),null);
 idx.setX(start,top);
 assert.equal(detail.geometry,d);assert.equal(facings.geometry,f);
 assert.equal(g.index,idx);assert.equal(find("F08_StandingCollar"),undefined)
});

test("The fitted rear rim yields with the head, keeps its foot sewn and preserves hair refinement on release",local,async()=>{
 const {refineLocks}=require("../src/reading-locks");
 const {refinePlaits}=require("../src/reading-plaits");
 const runHair=scene=>{
  assert.ok(refineLocks(scene)&&refinePlaits(scene));
  const dynamics=createDynamics(scene,null);
  dynamics.step(1/60);dynamics.restore();dynamics.dispose()
 };
 const {scene,find}=await load(),control=await load();
 const shared=find("Atlas_Weave").geometry,before=shared.index;
 const isRim=i=>i>=3050&&i<4298;
 assert.equal(before.array.filter(isRim).length,624*3);
 const staticFit=bindCollar(scene,true);
 assert.ok(staticFit);
 assert.deepEqual(shared.index.array,before.array.filter(i=>!isRim(i)));
 staticFit.dispose();
 assert.equal(shared.index,before);
 const fit=bindCollar(scene);
 const {position:p,skinIndex:joint,skinWeight:w}=find("F08_StandingCollar").geometry.attributes;
 const head=find("Atlas_Body").skeleton.bones.indexOf(find("head"));
 let rear=0;
 for(let i=0;i<p.count;i++){
  assert.ok(Math.abs(w.getX(i)+w.getY(i)-1)<1e-6);
  assert.ok(w.getY(i)>=0&&w.getY(i)<.46);
  if(p.getY(i)<1.322||p.getZ(i)>.025)assert.equal(w.getY(i),0);
  if(p.getZ(i)<-.09&&p.getY(i)>1.38){
   assert.equal(joint.getY(i),head);
   assert.ok(w.getY(i)>.35);
   rear++
  }
 }
 assert.ok(rear>12);
 runHair(scene);runHair(control.scene);
 assert.equal(find("Atlas_Weave").geometry,shared);
 assert.ok(!shared.index.array.some(isRim));
 fit.dispose();fit.dispose();
 const expected=control.find("Atlas_Weave").geometry;
 for(const k of ["position","normal","uv","skinIndex","skinWeight"]){
  assert.deepEqual(shared.attributes[k].array,expected.attributes[k].array,k)
 }
 assert.deepEqual(shared.index.array,expected.index.array);
 const after=shared.index,again=bindCollar(scene,true);
 assert.ok(again&&!shared.index.array.some(isRim));
 again.dispose();assert.equal(shared.index,after)
});

test("F08 collar bind, unbind and rebind preserve the cloth, trim and rig",local,async()=>{
 const {scene,find,body,detail,facings}=await load();
 const base=body.geometry,d=detail.geometry,f=facings.geometry;
 const before=[d.index.array.slice(),f.index.array.slice()];
 for(const reduced of [false,true]){
  const b=bindCollar(scene,reduced),piece=find("F08_StandingCollar");
  assert.ok(b&&piece?.isSkinnedMesh);
  assert.equal(bindCollar(scene),null);
  assert.equal(piece.skeleton,body.skeleton);
  assert.ok(piece.bindMatrix.equals(body.bindMatrix));
  assert.equal(piece.material.onBeforeCompile,body.material.onBeforeCompile);
  assert.equal(body.geometry,base);
  assert.deepEqual(detail.geometry.index.array,before[0].filter(i=>!(i>=1036&&i<=1116)&&!(i>=1423&&i<=1503)));
  assert.deepEqual(facings.geometry.index.array,before[1].filter(i=>i<228));
  const g=piece.geometry,p=g.attributes.position,idx=g.index.array;
  assert.ok(idx.length<3*6000);
  // Continue the facing past the eight original corner points, under the lower band.
  for(const i of [228,231,234,237,396,399,402,405]){
   const old=vec().fromBufferAttribute(f.attributes.position,i);
   let clasp=-1;
   for(let j=0;j<p.count;j++)if(vec().fromBufferAttribute(p,j).distanceTo(old)<1e-7){clasp=j;break}
   assert.ok(clasp>0,"unsewn clasp at "+i);
   const tip=vec().fromBufferAttribute(p,clasp-1);
   assert.ok(old.y-tip.y>.023&&old.y-tip.y<.026,"placket ends at lower band");
   assert.ok(Math.abs(tip.x)<Math.abs(old.x)&&tip.z>old.z&&tip.z-old.z<.01);
   for(const delta of g.morphAttributes.position){
    assert.equal(vec().fromBufferAttribute(delta,clasp-1).length(),0);
    assert.equal(vec().fromBufferAttribute(delta,clasp).length(),0)
   }
  }
  const edges=new Map();
  for(let i=0;i<idx.length;i+=3){
   for(let j=0;j<3;j++){
    const a=idx[i+j],z=idx[i+(j+1)%3];
    assert.ok(a!==z&&a<p.count);
    const key=Math.min(a,z)*p.count+Math.max(a,z);
    const e=edges.get(key)||{uses:0,orientation:0};
    e.uses++;e.orientation+=a<z?1:-1;edges.set(key,e)
   }
  }
  for(const e of edges.values())assert.ok(e.uses===2&&!e.orientation,"unpaired rim edge");
  assert.equal(p.count-edges.size+idx.length/3,4,"two closed panels");
  for(let i=0;i<p.count;i++){
   assert.ok(vec().fromBufferAttribute(p,i).toArray().every(Number.isFinite));
   assert.equal(piece.skeleton.bones[g.attributes.skinIndex.getX(i)],find("upperChest"));
   if(p.getY(i)<1.321||p.getZ(i)<-.025)for(const delta of g.morphAttributes.position){
    assert.equal(vec().fromBufferAttribute(delta,i).length(),0,"sewn edge drifted")
   }
  }
  b.dispose();b.dispose();b.step(1/60,1);
  assert.equal(find("F08_StandingCollar"),undefined);
  assert.equal(detail.geometry,d);assert.equal(facings.geometry,f);
  assert.deepEqual(d.index.array,before[0]);assert.deepEqual(f.index.array,before[1])
 }
});

test("All four buttons have cloth behind them without the straps breaking through the lining",local,async()=>{
 const {scene,body,find}=await load();
 const b=bindCollar(scene,true),piece=find("F08_StandingCollar");
 const ray=new T.Ray(vec(),new T.Vector3(0,0,-1)),hit=vec(),a=vec(),c=vec(),d=vec();
 function depth(g,start=0,end=Infinity){
  const p=g.attributes.position,idx=g.index.array,out=[];
  for(let i=0;i<idx.length;i+=3){
   if(idx[i]<start||idx[i]>=end)continue;
   a.fromBufferAttribute(p,idx[i]);c.fromBufferAttribute(p,idx[i+1]);d.fromBufferAttribute(p,idx[i+2]);
   if(ray.intersectTriangle(a,c,d,false,hit))out.push(hit.z)
  }
  // The turned-in lining can double back behind the narrow lower edge.
  // Use the nearest closed interval, requiring each entry to have an exit.
  assert.ok(out.length>=2&&out.length%2===0,"open section at "+ray.origin.toArray());
  return out.sort((a,b)=>b-a)
 }
 // Sample the stud centre and the sewn tail towards the piping in bind space.
 for(const [start,mid] of [[4103,1297],[4451,1338]]){
  for(const sign of [-1,1])for(const x of [48.76,51,55,59])for(const y of [mid-6,mid,mid+6]){
   ray.origin.set(x*sign*.001,y*.001,.2);
   const [front,back]=depth(body.geometry,start,start+120);
   const [cloth,lining]=depth(piece.geometry);
   assert.ok(front-cloth>.0015&&back-lining>.002,"exposed backing");
   assert.ok(cloth-back>.0008&&cloth-back<.0022,"unseated tab")
  }
 }
 b.dispose()
});

test("The hand presses only its own collar point and the crease releases after a sudden turn",local,async()=>{
 const {scene,body,find}=await load();
 const b=bindCollar(scene),hand=find("handL"),piece=find("F08_StandingCollar");
 const bone=find("upperChest"),index=body.skeleton.bones.indexOf(bone);
 const rest=hand.position.clone(),q=hand.quaternion.clone();
 scene.rotation.y=.81;scene.updateMatrixWorld(true);
 const contact=new T.Vector3(.14,1.39,.178)
  .applyMatrix4(body.skeleton.boneInverses[index]).applyMatrix4(bone.matrixWorld);
 hand.position.copy(hand.parent.worldToLocal(contact));
 b.step(1/60);
 const g=piece.geometry,pressure=g.morphAttributes.position[3];
 assert.ok(piece.morphTargetInfluences[3]>.99);
 let stroke=0;
 for(let i=0;i<pressure.count;i++){
  const travel=vec().fromBufferAttribute(pressure,i).length();
  if(g.attributes.position.getX(i)<0)assert.equal(travel,0);
  else stroke=Math.max(stroke,travel)
 }
 assert.ok(stroke>.012&&stroke<.022);
 hand.position.copy(rest);scene.rotation.y=-1.3;scene.updateMatrixWorld(true);
 b.step(1/60);
 assert.ok(piece.morphTargetInfluences[3]>.8,"contact released in a single frame");
 for(let i=0;i<90;i++)b.step(1/60);
 assert.ok(piece.morphTargetInfluences[3]<.001);
 assert.ok(hand.position.equals(rest)&&hand.quaternion.equals(q));
 b.dispose()
});

test("Only the free rim trails rotation and wind, then returns without driving the skirt",local,async()=>{
 const {scene,body,find}=await load();
 const b=bindCollar(scene),dyn=createDynamics(scene,null),m=find("F08_StandingCollar");
 const g=m.geometry,base=g.attributes.position;
 let tip=0;
 for(let i=1;i<base.count;i++)if(base.getZ(i)>base.getZ(tip))tip=i;
 const displacement=i=>{
  const result=vec();
  g.morphAttributes.position.forEach((a,j)=>result.addScaledVector(vec().fromBufferAttribute(a,i),m.morphTargetInfluences[j]));
  return result.multiplyScalar(1000)
 };
 function tick(dt,wind=0){
  dyn.restore();scene.updateMatrixWorld(true);dyn.step(dt);
  const skirt=body.morphTargetInfluences.slice();
  b.step(dt,wind);
  assert.deepEqual(body.morphTargetInfluences,skirt);
  return displacement(tip)
 }
 scene.rotation.y=Math.PI-.005;
 assert.equal(tick(1/60).length(),0);
 scene.rotation.y=-Math.PI+.005;
 assert.ok(tick(1/60).length()<.2,"angle wrap");
 find("upperChest").scale.y=1.0029;
 for(let i=0;i<75;i++)tick(1/60);
 assert.ok(displacement(tip).length()<.01);
 for(const [dir,fps] of [[1,60],[-1,30],[1,120]]){
  for(let i=0;i<fps/5;i++){
   scene.rotation.y+=dir*8/fps;
   tick(1/fps)
  }
  const d=displacement(tip);
  assert.ok(dir*d.x<-1.5&&d.length()<11,"opposing lag");
  scene.rotation.x=.1;
  tick(1/fps);
  for(let i=0;i<fps;i++)tick(1/fps);
  assert.ok(displacement(tip).length()<.02,"rest after release");
 }
 for(let i=0;i<60;i++)tick(1/60,1);
 assert.ok(displacement(tip).y>1&&displacement(tip).z>1,"wind lifts the front corner");
 for(const dt of [NaN,-1,0,Infinity,1,.016])assert.ok(tick(dt,NaN).toArray().every(Number.isFinite));
 dyn.dispose();b.dispose();
 const quiet=bindCollar(scene,true);
 for(let i=0;i<30;i++){
  scene.rotation.y-=.21;quiet.step(1/30,1)
 }
 assert.ok(find("F08_StandingCollar").morphTargetInfluences.every(x=>x===0));
 quiet.dispose()
});
