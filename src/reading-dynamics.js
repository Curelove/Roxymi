"use strict";
const T = require("three");
const V = () => new T.Vector3();
const Q = () => new T.Quaternion();
const clip = (x,min=-1,max=1) => Math.max(min,Math.min(max,x));
const curve = (a,b,v) => { const u=clip((v-a)/(b-a),0,1); return u*u*(3-2*u) };
const find = (node,name) => node?.getObjectByName(name) || node?.getObjectByName(name.replaceAll(".",""));

// Y up, metres. The action supplies a moving rest pose. Each tail has inertia in
// world space, while the length, bend and collision constraints use body space.
// See VRMC_springBone 1.0 and pixiv/three-vrm for the underlying joint model.
function makeBraid(root,side,skin){
 const sign=side==="L"?1:-1;
 const chain=["braidA","braidB","braidC"].map(n=>find(root,n+"."+side));
 if(!chain.every(Boolean)||!skin)return null;
 const lastIndex=skin.bones.indexOf(chain[2]);
 if(lastIndex<0)return null;
 // The end effector is the centre of the bow, not the extrapolated local +Y.
 const end=V().set(.409*sign,.978,-.034).applyMatrix4(skin.boneInverses[lastIndex]);
 const upper=find(root,"upper_arm."+side),fore=find(root,"lower_arm."+side),hand=find(root,"hand."+side);
 // In the reference pose the upper segment clears the shoulder, then the
 // weight of the braid takes over. The bind pose fans out for skinning and
 // is not a suitable gravity target.
 const nominal=[[.101,-.177,-.078],[.036+sign*.014,-.176,-.016],[-.021+sign*.008,-.156,-.045+sign*.006]];
 const joints=chain.map((bone,i)=>({
   bone,base:bone.quaternion.clone(),offset:i===2?end:chain[i+1].position.clone(),
   axis:V().fromArray(nominal[i]).multiply(new T.Vector3(sign,1,1)).normalize(),
   target:V(),anchor:V(),prev:V(),vel:V(),initialized:false
 }));
 const a=V(),b=V(),c=V(),d=V(),point=V(),normal=V(),axis=V(),old=V(),delta=V(),dir=V(),forward=V(),move=V(),parentQ=Q(),rotation=Q();
 const p=[V(),V(),V()];
 function limitCapsule(from,to,radius){
  axis.subVectors(to,from);
  const t=clip(normal.subVectors(point,from).dot(axis)/Math.max(.0001,axis.lengthSq()),0,1);
  normal.addScaledVector(axis,-t);
  const len=normal.length();
  if(len<radius&&len>1e-5)point.addScaledVector(normal,(radius-len)/len)
 }
 function pin(o,anchor,length){
  delta.subVectors(point,anchor);
  if(delta.lengthSq()<1e-12)delta.copy(o.axis);
  point.copy(anchor).addScaledVector(delta.normalize(),length)
 }
 function solve(dt,inverse,rootRotation,speed,still){
  if(upper&&fore&&hand){
   p[0].setFromMatrixPosition(upper.matrixWorld).applyMatrix4(inverse);
   p[1].setFromMatrixPosition(fore.matrixWorld).applyMatrix4(inverse);
   p[2].setFromMatrixPosition(hand.matrixWorld).applyMatrix4(inverse)
  }
  // Capture every unmodified orientation before the parent's solve rotates
  // the child. Otherwise head rotation is amplified at each joint.
  for(const o of joints){
   o.base.copy(o.bone.quaternion);
   o.anchor.setFromMatrixPosition(o.bone.matrixWorld).applyMatrix4(inverse);
   o.target.copy(o.offset).applyMatrix4(o.bone.matrixWorld).applyMatrix4(inverse).sub(o.anchor)
  }
  for(let i=0;i<3;i++){
   const o=joints[i],bone=o.bone;
   const length=o.target.length();
   if(length<.001)continue;
   a.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse);
   b.copy(o.offset).applyMatrix4(bone.matrixWorld).applyMatrix4(inverse).sub(a).normalize();
   dir.copy(o.target).normalize().lerp(o.axis,[.79,.91,.94][i]).normalize();
   // Centrifugal deflection is continuous. The lag still comes from the
   // accumulated world-space velocity, independently on the two sides.
   const swing=curve(.45,6.8,Math.abs(speed));
   dir.x+=sign*swing*[.132,.354,.464][i];
   dir.z+=swing*[0,.085,.22][i];
   c.copy(a).addScaledVector(dir.normalize(),length);
   if(!o.initialized||still){
    o.initialized=true;point.copy(c);o.vel.setScalar(0)
   }else{
    old.copy(o.prev).applyMatrix4(inverse);
    point.copy(old);
    move.copy(o.vel).applyQuaternion(rootRotation);
    const k=[610,399,274][i],drag=[29,23,18.4][i];
    const n=Math.max(1,Math.ceil(dt*120)),h=dt/n;
    for(let j=0;j<n;j++){
     move.addScaledVector(delta.subVectors(c,point),k*h).multiplyScalar(Math.exp(-drag*h));
     point.addScaledVector(move,h)
    }
   }
   // A cone on the animated pose keeps the plait from flipping on a jump cut.
   delta.subVectors(point,c).clampLength(0,[.049,.063,.074][i]);
   point.copy(c).add(delta);
   pin(o,a,length);
   for(let j=0;j<3;j++){
    // F08 back profile measured in body space. Keep the knot and the
    // weighted tuft below it behind the flaring cape, relaxing only past
    // its outer edge. A lateral hard stop would force the old A-pose.
    const sideX=sign*point.x;
    const clear=curve(.268,.434,sideX);
    const coat=curve(1.177,.868,point.y);
    const depth=[.153,.153+.068*coat,.171+.063*coat][i];
    point.z=Math.min(point.z,-depth+clear*(depth+.064));
    point.x=sign*Math.max(sideX,[.128,.119,.096][i]);
    point.y=Math.min(point.y,a.y-.066);
    if(upper&&fore&&hand){
     limitCapsule(p[0],p[1],.138);
     limitCapsule(p[1],p[2],.118)
    }
    pin(o,a,length)
   }
   if(dt>0){
    old.copy(o.prev);
    o.prev.copy(point).applyMatrix4(root.matrixWorld);
    if(old.lengthSq()>.001){
     // Keep only tangential velocity after the length constraint, then damp
     // velocities pointing through an obstacle.
     delta.subVectors(o.prev,old).multiplyScalar(1/dt).clampLength(0,1.52);
     forward.subVectors(point,a).transformDirection(root.matrixWorld);
     delta.addScaledVector(forward,-delta.dot(forward));
     o.vel.lerp(delta,1-Math.exp(-53.5*dt))
    }
   }
   d.subVectors(point,a).normalize();
   bone.parent.getWorldQuaternion(parentQ);
   parentQ.premultiply(rootRotation);
   rotation.setFromUnitVectors(b,d).multiply(parentQ).premultiply(parentQ.invert());
   bone.quaternion.premultiply(rotation).normalize();
   bone.updateMatrixWorld(true)
  }
 }
 return {solve,restore(){for(const o of joints)o.bone.quaternion.copy(o.base)}}
}

// A bounded damped follower for lighter secondary motion. Inputs are measured
// joint turns and excursions, not a free-running sine function.
function makeFollower(freq,friction){
 let v=0,x=0;
 return (drive,dt)=>{
  const n=Math.max(1,Math.ceil(dt*120)),h=dt/n;
  for(let i=0;i<n;i++){
   v+=(clip(drive)-x)*freq*freq*h;
   v*=Math.exp(-friction*h);x+=v*h;
  }
  return clip(x)
 }
}

// F08's loose locks, skirt, bow tails and staff ties share meshes with rigid
// pieces. A pair of relative pre-skin morphs leaves the anchors untouched.
function motionMesh(mesh,make){
 if(!mesh?.geometry||Object.keys(mesh.geometry.morphAttributes).length)return null;
 const g=mesh.geometry,attr=g.attributes.position,sk=mesh.skeleton;
 const delta=[0,1].map(()=>new T.BufferAttribute(new Float32Array(attr.count*3),3));
 const p=V();
 for(let i=0;i<attr.count;i++){
  p.fromBufferAttribute(attr,i);
  const index=g.attributes.skinIndex?.getX(i);
  const weights=make(p.x,p.y,p.z,sk?.bones[index]?.name||"");
  if(!weights)continue;
  delta[0].setXYZ(i,weights[0],weights[1],weights[2]);
  delta[1].setXYZ(i,weights[3],weights[4],weights[5])
 }
 const prior=g.morphTargetsRelative;
 g.morphAttributes.position=delta;g.morphTargetsRelative=true;
 mesh.updateMorphTargets();mesh.material.needsUpdate=true;
 return {
  apply(x,y){mesh.morphTargetInfluences[0]=x;mesh.morphTargetInfluences[1]=y},
  release(){
   delete g.morphAttributes.position;g.morphTargetsRelative=prior;
   mesh.morphTargetInfluences=mesh.morphTargetDictionary=undefined;
   mesh.material.needsUpdate=true
  }
 }
}

function clothShapes(root,staff){
 const forelocks=motionMesh(find(root,"Atlas_Locks"),(x,y,z)=>{
  const a=Math.abs(x),t=curve(1.556,a>.04?1.415:1.497,y),s=Math.sign(x);
  if(!t)return null;
  return [-.009*t,0,.005*s*t, .003*s*t,.0015*t,.004*t]
 });
 const back=motionMesh(find(root,"Atlas_Weave"),(x,y,z,b)=>{
  if(b!=="head"||z>-.029||y<1.31||y>1.55)return null;
  const k=curve(1.48,1.35,y)*curve(.065,.132,Math.abs(x));
  return [.007*k,0,.006*Math.sign(x)*k,0,.003*k,-.005*k]
 });
 // Under a bowed, sideways gaze the upper roots can enter the shoulder cape
 // before the first braid joint. Correct in chest space, fading to zero at
 // the scalp. Both loose locks and the braided strands share this field.
 const weave=find(root,"Atlas_Weave"),sk=weave?.skeleton;
 const mHead=find(root,"head"),mChest=find(root,"upperChest");
 const skinHead=sk?.bones.indexOf(mHead)??-1,skinChest=sk?.bones.indexOf(mChest)??-1;
 let easeShoulder=null;
 if(back&&skinHead>=0&&skinChest>=0){
  const g=weave.geometry,before=g.attributes.position,src=g.morphAttributes.position;
  for(const side of [1,-1]){
   const offset=new T.BufferAttribute(new Float32Array(before.count*3),3);
   for(let i=0;i<before.count;i++){
    const x=before.getX(i)*side,y=before.getY(i),z=before.getZ(i);
    const b=sk.bones[g.attributes.skinIndex.getX(i)]?.name;
    if(b!=="head"&&!b?.startsWith("braid"))continue;
    const f=curve(.032,.092,x)*curve(.314,.181,x)*curve(1.196,1.298,y)*curve(1.436,1.338,y)*curve(-.013,-.047,z);
    offset.setZ(i,-.058*f)
   }
   src.push(offset)
  }
  weave.updateMorphTargets();
  const relative=new T.Matrix4(),q=V();
  easeShoulder=()=>{
   relative.multiplyMatrices(mChest.matrixWorld,sk.boneInverses[skinChest]).invert().multiply(mHead.matrixWorld).multiply(sk.boneInverses[skinHead]);
   for(let i=0;i<2;i++){
    q.set(i===0?.144:-.144,1.319,-.097).applyMatrix4(relative);
    const pressure=q.z+.097+(1.319-q.y)*.35;
    weave.morphTargetInfluences[2+i]=clip((pressure+.003)/.051,0,1)
   }
  }
 }
 const garment=motionMesh(find(root,"Atlas_Body"),(x,y,z,b)=>{
  if(b!=="hips"||y>.85)return null;
  const k=curve(.85,.235,y);
  return [-.038*k*z/.24,.003*k*Math.sign(x),.045*k*x/.44,.012*k*Math.sign(x),.012*k,-.024*k]
 });
 const skirt=motionMesh(find(root,"Atlas_Cloth"),(x,y,z,b)=>{
  if(b.startsWith("braidC")){
   const k=curve(.97,.794,y),s=Math.sign(x);
   return [.025*k,.004*s*k,.036*k*s,.021*k,.012*k,-.017*k]
  }
  if(b!=="hips"||y>.861)return null;
  const k=curve(.861,.719,y);
  return [-.012*k*z/.16,.002*k*Math.sign(x),.012*k*x/.24,.006*k*Math.sign(x),.004*k,-.005*k]
 });
 const ribbon=motionMesh(find(staff,"Staff_Body"),(x,y,z)=>{
  if(x>-.067||y>.324)return null;
  const branch=x<-.119-(.317-y)*.32;
  const k=curve(.324,branch?.198:.149,y);
  return [k*(branch?.031:.022),k*.002,k*(branch?.07:.054),k*-.011,k*.006,k*(branch?-.016:.019)]
 });
 const loose=makeFollower(26,23),hem=makeFollower(14,14),ribbons=makeFollower(18,11),rise=makeFollower(13,12),delayed=makeFollower(12,11);
 const ready=[forelocks,back,garment,skirt,ribbon].filter(Boolean);
 return {
  tick(dt,head,twist,lift,rod){
   const hair=loose(head*.26,dt),tail=delayed(hair*.8+twist*.12,dt);
   const wind=hem(twist*.175,dt),peak=rise(Math.abs(wind)*.78+lift*.12,dt);
   forelocks?.apply(hair,peak);back?.apply(hair,tail);easeShoulder?.();
   garment?.apply(wind,peak);skirt?.apply(tail,peak);
   ribbon?.apply(ribbons(rod,dt),tail)
  },
  release(){for(const shape of ready)shape.release()}
 }
}

// Restrict the cleanup to the front hair UV sheet. Keep the painted glints
// while softening the baked dark seams and picking up a narrow blue rim.
function hairShader(mesh){
 if(!mesh?.material)return null;
 const mat=mesh.material,compile=mat.onBeforeCompile,cache=mat.customProgramCacheKey;
 mat.customProgramCacheKey=()=>cache.call(mat)+"-forelocks-v10";
 mat.onBeforeCompile=function(s,renderer){
  compile.call(this,s,renderer);
  s.vertexShader="varying vec3 lockRest; varying vec3 lockNormal;\n"+s.vertexShader.replace(
    "#include <project_vertex>",
    "#include <project_vertex>\nlockRest=position;lockNormal=normalize(transformedNormal);");
  const patch=`
    vec3 nLock=normalize(lockNormal);
    float sideLock=smoothstep(.032,.079,abs(lockRest.x))*(1.-smoothstep(1.525,1.563,lockRest.y));
    float glintLock=smoothstep(.51,.76,diffuseColor.b);
    float strandLight=.5+.5*dot(nLock,normalize(vec3(-.52,.52,.64)));
    float lipLock=pow(clamp(1.-abs(nLock.z),0.,1.),2.35);
    float tintLock=.106+.122*strandLight+.027*lipLock;
    vec3 cleanLock=vec3(.87,1.,1.66)*tintLock;
    float dirtLock=1.-smoothstep(.04,.21,diffuseColor.g);
    diffuseColor.rgb=mix(diffuseColor.rgb,cleanLock,sideLock*(.38+.32*dirtLock)*(1.-glintLock));
    diffuseColor.rgb+=vec3(.015,.023,.046)*lipLock*sideLock;
  `;
  s.fragmentShader="varying vec3 lockRest; varying vec3 lockNormal;\n"+s.fragmentShader.replace(
    "#include <color_fragment>","#include <color_fragment>\n"+patch)
 };
 mat.needsUpdate=true;
 return ()=>{mat.onBeforeCompile=compile;mat.customProgramCacheKey=cache;mat.needsUpdate=true}
}

function createDynamics(character,wand,reduced=false){
 const unpatch=hairShader(find(character,"Atlas_Locks"));
 const empty={restore(){},step(){},dispose(){unpatch?.()}};
 if(!character)return empty;
 const sk=find(character,"Atlas_Weave")?.skeleton;
 const chains=["L","R"].map(side=>makeBraid(character,side,sk)).filter(Boolean);
 const morph=reduced?null:clothShapes(character,wand),head=find(character,"head");
 const inverse=new T.Matrix4(),root=Q(),face=Q(),prevRoot=Q(),prevHead=Q(),tmp=Q(),tip=V(),lastTip=V();
 let first=true,disposed=false;
 function restore(){if(!disposed)for(const chain of chains)chain.restore()}
 function step(dt){
  if(disposed)return;
  dt=clip(Number.isFinite(dt)?dt:.016,.001,.05);
  character.updateWorldMatrix(true,true);
  inverse.copy(character.matrixWorld).invert();
  character.getWorldQuaternion(root);(head||character).getWorldQuaternion(face);
  const twist=first?0:clip(tmp.copy(root).multiply(prevRoot.invert()).y*2/dt,-9,9);
  const turn=first?0:clip(tmp.copy(face).multiply(prevHead.invert()).y*2/dt,-12,12);
  prevRoot.copy(root);prevHead.copy(face);
  root.invert();
  let lift=0,rod=0;
  if(wand){
   tip.set(-.112,.329,0).applyMatrix4(wand.matrixWorld);
   if(!first){lastTip.sub(tip).applyQuaternion(root).multiplyScalar(1/dt);lift=-lastTip.y;rod=lastTip.z*.46+lastTip.x*.52+twist*.064}
   lastTip.copy(tip)
  }
  morph?.tick(dt,turn,twist,lift,rod);
  for(const chain of chains)chain.solve(dt,inverse,root,reduced?0:twist,reduced);
  first=false
 }
 function dispose(){
  if(disposed)return;
  restore();disposed=true;morph?.release();unpatch?.()
 }
 return {restore,step,dispose}
}
module.exports={createDynamics};
