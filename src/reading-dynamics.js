"use strict";
const T = require("three");
const {templeTone}=require("./reading-temple-tone");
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
 const chest=find(root,"upperChest"),head=find(root,"head");
 const ci=skin.bones.indexOf(chest),hi=skin.bones.indexOf(head);
 const shoulderFrame=ci>=0&&hi>=0&&find(root,"F08_StandingCollar")?new T.Matrix4():null;
 // The end effector is the centre of the bow, not the extrapolated local +Y.
 const end=V().set(.409*sign,.978,-.034).applyMatrix4(skin.boneInverses[lastIndex]);
 const upper=find(root,"upper_arm."+side),fore=find(root,"lower_arm."+side),hand=find(root,"hand."+side);
 // In the reference pose the upper segment clears the shoulder, then the
 // weight of the braid takes over. The bind pose fans out for skinning and
 // is not a suitable gravity target.
 const nominal=[[.011,-.193,-.076],[.016+sign*.003,-.179,-.019],[-.014+sign*.004,-.156,-.056+sign*.004]];
 const joints=chain.map((bone,i)=>({
   bone,base:bone.quaternion.clone(),offset:i===2?end:chain[i+1].position.clone(),
   axis:V().fromArray(nominal[i]).multiply(new T.Vector3(sign,1,1)).normalize(),
   target:V(),anchor:V(),prev:V(),vel:V(),initialized:false
 }));
 const a=V(),b=V(),c=V(),d=V(),point=V(),normal=V(),axis=V(),old=V(),delta=V(),dir=V(),forward=V(),move=V(),parentQ=Q(),rotation=Q();
 const p=[V(),V(),V()];
 let swing=0;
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
  // The shoulder carries the side of the mantle behind the back as
  // the torso turns toward the book. The middle joint passes its widest
  // part. A static clearance plane misses that moving fold during a flick.
  const fold=upper&&fore&&hand ? .055*curve(.005,.065,-p[0].z) : 0;
  // Only the first link rides the turned shoulder. A body-fixed depth
  // stop can be farther from the leading root than the whole link. The
  // resulting near-horizontal bone folds the first skinned crossing back.
  let yaw=0;
  if(shoulderFrame){
   const basis=shoulderFrame.elements;
   shoulderFrame.multiplyMatrices(inverse,chest.matrixWorld).multiply(skin.boneInverses[ci]);
   const x=basis[8],z=basis[10];
   yaw=Math.atan2(x,z);
   shoulderFrame.multiplyMatrices(inverse,head.matrixWorld).multiply(skin.boneInverses[hi]);
   const turn=Math.atan2(basis[8]*z-basis[10]*x,basis[8]*x+basis[10]*z);
   // The trailing braid sinks under gravity. The leading braid follows
   // part of the extra head turn before it falls back over the shoulder.
   yaw-=yaw*.19*curve(.065,.42,sign*yaw);
   yaw+=turn*.58*curve(.045,.24,-sign*turn)
  }
  const follow=curve(.052,.27,Math.abs(yaw)),theta=follow*yaw;
  const cosine=Math.cos(theta),sine=Math.sin(theta);
  // Capture every unmodified orientation before the parent's solve rotates
  // the child. Otherwise head rotation is amplified at each joint.
  for(const o of joints){
   o.base.copy(o.bone.quaternion);
   o.anchor.setFromMatrixPosition(o.bone.matrixWorld).applyMatrix4(inverse);
   o.target.copy(o.offset).applyMatrix4(o.bone.matrixWorld).applyMatrix4(inverse).sub(o.anchor)
  }
  // Filter the drive once per frame so a mouse flick lifts the ends
  // after the roots, and does not drop them on the first stationary frame.
  const drive=curve(.55,7.3,Math.abs(speed));
  swing+=(drive-swing)*(still?1:-Math.expm1(-dt*11.4));
  for(let i=0;i<3;i++){
   const o=joints[i],bone=o.bone;
   const length=o.target.length();
   if(length<.001)continue;
   a.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse);
   b.copy(o.offset).applyMatrix4(bone.matrixWorld).applyMatrix4(inverse).sub(a).normalize();
   dir.copy(o.target).normalize().lerp(o.axis,[.936,.973,.967][i]).normalize();
   // Centrifugal deflection is continuous. The lag still comes from the
   // accumulated world-space velocity, independently on the two sides.
   dir.x+=sign*swing*[.212,.63,.808][i];
   dir.z+=swing*[-.014,-.081,-.034][i];
   const shoulder=i===0&&follow>0;
   if(shoulder)dir.set(dir.x*cosine+dir.z*sine,dir.y,dir.z*cosine-dir.x*sine);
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
    const sideX=sign*(shoulder?point.x*cosine-point.z*sine:point.x);
    const clear=curve(.345,.55,sideX);
    const coat=curve(1.177,.868,point.y);
    // A trailing tassel can swing back across the raised centre pleat.
    // Reserve that depth only as it approaches the middle of the coat.
    const tip=i===2?.021*curve(.052,.236,sign*yaw)*curve(.169,.095,sideX):0;
    const depth=[.155,.154+.056*coat,.169+.088*coat][i]+fold*[.2*(1-follow),1,.6][i]+tip;
    const x=sign*Math.max(sideX,[.128,.119,.096][i]);
    const z=Math.min(shoulder?point.x*sine+point.z*cosine:point.z,-depth+clear*depth*.64);
    point.x=shoulder?x*cosine+z*sine:x;
    point.z=shoulder?z*cosine-x*sine:z;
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
  const weights=make(p.x,p.y,p.z,sk?.bones[index]?.name||"",i);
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

// The left sleeve slides under the short cape as the reader reaches.
// Drive both cloth layers from elbow travel in chest space. This keeps
// the outer seam fixed to the shoulder when the viewer turns the figure.
function fitRaisedSleeve(root,chest){
 const cape=find(root,"Atlas_Body"),shirt=find(root,"Atlas_Cloth");
 const elbow=find(root,"lower_armL"),sk=cape?.skeleton;
 const index=sk?.bones.indexOf(chest)??-1;
 const cover=cape?.geometry.attributes.position,inner=shirt?.geometry.attributes.position;
 if(index<0||!elbow||!find(root,"F08_ShoulderCollar")||cover?.count!==19156||inner?.count!==15323||
    !shirt.skeleton||!shirt.geometry.attributes.skinIndex)return null;
 const piece=new T.BufferAttribute(new Float32Array(cover.count*3),3);
 const liftOnly=piece.clone();
 const sleeve=new T.BufferAttribute(new Float32Array(inner.count*3),3);
 for(let i=8381;i<=12983;i++){
  const x=cover.getX(i),y=cover.getY(i),z=cover.getZ(i);
  const lift=curve(.071,.151,x)*curve(1.399,1.246,y)*curve(-.068,.032,z);
  const dy=.041*lift*(1+.16*curve(.19,.267,x));
  // The cuff brushes the upper fold on the outward stroke. Let the front
  // edge draw back, with a small turn up near the tip on the return.
  const lip=curve(.067,.101,x)*curve(.217,.164,x)*curve(1.276,1.234,y)*curve(.081,.124,z);
  const curl=lip*curve(.155,.116,x);
  piece.setXYZ(i,0,dy+.0016*curl,.017*lift-.0034*lip);liftOnly.setY(i,dy)
 }
 const joints=shirt.geometry.attributes.skinIndex;
 for(let i=0;i<inner.count;i++){
  const bone=shirt.skeleton.bones[joints.getX(i)]?.name;
  if(bone!=="upper_armL"&&bone!=="upperChest")continue;
  const x=inner.getX(i),y=inner.getY(i),z=inner.getZ(i);
  // Tuck the sleeve head under the fixed collar seam when the elbow
  // is forward. Include both sides of the arm-to-chest weight blend.
  const cap=curve(.104,.131,x)*curve(.166,.144,x)*curve(1.285,1.328,y)*curve(.012,.038,z);
  // The front of the upper sleeve bunches under the shoulder at full
  // elbow lift. Keep the back and the visible edge rounded.
  const fold=curve(.193,.24,x)*curve(.328,.281,x)*curve(-.028,.005,z);
  const ease=bone==="upper_armL" ? (.14+.126*fold)*curve(.11,.165,x)*curve(.359,.254,x) : 0;
  sleeve.setXYZ(i,0,(1.29-y)*ease-.0021*cap,-z*ease)
 }
 const left=cape.geometry.morphAttributes.position.push(piece)-1;
 const high=cape.geometry.morphAttributes.position.push(liftOnly)-1;
 const arm=shirt.geometry.morphAttributes.position.push(sleeve)-1;
 cape.updateMorphTargets();shirt.updateMorphTargets();
 const relative=new T.Matrix4(),p=V();
 return ()=>{
  relative.multiplyMatrices(chest.matrixWorld,sk.boneInverses[index]).invert();
  p.setFromMatrixPosition(elbow.matrixWorld).applyMatrix4(relative);
  const height=curve(.004,.169,p.z);
  // A raised elbow lifts the hem without pushing it into the forearm.
  const up=height*curve(1.155,1.247,p.y);
  cape.morphTargetInfluences[left]=height;
  cape.morphTargetInfluences[high]=up;
  shirt.morphTargetInfluences[arm]=height+up*1.48
 }
}

function clothShapes(root,staff){
 const forelocks=motionMesh(find(root,"Atlas_Locks"),(x,y,z)=>{
  const a=Math.abs(x),t=curve(1.556,a>.04?1.415:1.497,y),s=Math.sign(x);
  if(!t)return null;
  return [-.009*t,0,.005*s*t, .003*s*t,.0015*t,.004*t]
 });
 const weave=find(root,"Atlas_Weave"),sk=weave?.skeleton;
 const mHead=find(root,"head"),mChest=find(root,"upperChest");
 const skinHead=sk?.bones.indexOf(mHead)??-1,skinChest=sk?.bones.indexOf(mChest)??-1;
 // Blend the impulse by influence instead of switching on the dominant
 // joint. A switch here draws a crease across the middle of an overlap.
 function headWeight(i){
  const {skinIndex,skinWeight}=weave.geometry.attributes;
  let share=0;
  for(let k=0;k<4;k++)if(skinIndex.getComponent(i,k)===skinHead)share+=skinWeight.getComponent(i,k);
  return share
 }
 const back=motionMesh(weave,(x,y,z,b,i)=>{
  if(z>-.029||y<1.27||y>1.55||skinHead<0)return null;
  const share=headWeight(i);
  if(!share)return null;
  const k=curve(1.48,1.35,y)*curve(.065,.132,Math.abs(x))*curve(1.27,1.318,y)*curve(-.029,-.057,z)*share;
  return [.007*k,0,.006*Math.sign(x)*k,0,.003*k,-.005*k]
 });
 // Under a bowed, sideways gaze the upper roots can enter the shoulder cape
 // before the first braid joint. Correct in chest space, fading to zero at
 // the scalp. Both loose locks and the braided strands share this field.
 let easeShoulder=null;
 if(back&&skinHead>=0&&skinChest>=0){
  const g=weave.geometry,before=g.attributes.position,src=g.morphAttributes.position;
  const f08=require('./reading-locks').isRefined(g);
  const uv=g.attributes.uv;
  function atTemple(i){
   if(!f08||!uv)return false;
   const v=uv.getY(i);
   return v>.5445&&v<.7435&&Math.floor(uv.getX(i)/.0825)%6===5
  }
  for(const side of [1,-1]){
   const offset=new T.BufferAttribute(new Float32Array(before.count*3),3);
   for(let i=0;i<before.count;i++){
    const x=before.getX(i)*side,y=before.getY(i),z=before.getZ(i);
    const b=sk.bones[g.attributes.skinIndex.getX(i)]?.name;
    if(b!=="head"&&!b?.startsWith("braid"))continue;
    const f=curve(.032,.092,x)*curve(.363,.195,x)*curve(1.118,1.274,y)*curve(1.517,1.386,y)*curve(.046,-.031,z);
    if(!f)continue;
    // Ease the plait down as it clears the shoulder. Pushing every row
    // straight back compresses the first crossing under a bowed head.
    // The edge just behind the ear should follow the head. Leave the
    // shoulder clearance field at full strength below the ear.
    // Taper off before the cap, whose UV island is separate from the strand.
    const keep=atTemple(i)?1-.78*curve(1.401,1.458,y)*curve(1.5,1.47,y)*curve(-.049,-.008,z):1;
    offset.setXYZ(i,0,-.024*(1-headWeight(i))*f*keep,-.054*f*keep)
   }
   src.push(offset)
  }
  // The high collar comes up under the ear when the head dips. Let just
  // the two overlapping edges slide up and back, independently of the
  // shoulder below. A dip and a shoulder swing need not happen together.
  if(f08)for(const side of [1,-1]){
   const collar=new T.BufferAttribute(new Float32Array(before.count*3),3);
   for(let i=0;i<before.count;i++){
    if(!atTemple(i))continue;
    const x=before.getX(i)*side,y=before.getY(i),z=before.getZ(i);
    const f=curve(.055,.104,x)*curve(1.382,1.429,y)*curve(1.5,1.448,y)*curve(-.094,-.039,z);
    if(f)collar.setXYZ(i,0.001*side*f,0.022*f,-0.012*f)
   }
   src.push(collar)
  }
  weave.updateMorphTargets();
  const relative=new T.Matrix4(),q=V();
  easeShoulder=()=>{
   relative.multiplyMatrices(mChest.matrixWorld,sk.boneInverses[skinChest]).invert().multiply(mHead.matrixWorld).multiply(sk.boneInverses[skinHead]);
   for(let i=0;i<2;i++){
    q.set(i===0?.144:-.144,1.319,-.097).applyMatrix4(relative);
    const pressure=q.z+.097+(1.319-q.y)*.35;
    weave.morphTargetInfluences[2+i]=clip((pressure+.006)/.079,0,1);
    if(!f08)continue;
    q.set(i===0?.115:-.115,1.437,-.014).applyMatrix4(relative);
    weave.morphTargetInfluences[4+i]=clip((1.43-q.y)/.03,0,1)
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
 const easeSleeve=garment&&skirt?fitRaisedSleeve(root,mChest):null;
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
   garment?.apply(wind,peak);skirt?.apply(tail,peak);easeSleeve?.();
   ribbon?.apply(ribbons(rod,dt),tail)
  },
  rest(){for(const shape of ready)shape.apply(0,0)},
  release(){for(const shape of ready)shape.release()}
 }
}

// Restrict the cleanup to the front hair UV sheet. Keep the painted glints
// while softening the baked dark seams and picking up a narrow blue rim.
function hairShader(mesh,temples){
 if(!mesh?.material)return null;
 const mat=mesh.material,compile=mat.onBeforeCompile,cache=mat.customProgramCacheKey;
 mat.customProgramCacheKey=()=>cache.call(mat)+(temples?"-forelocks-v23":"-forelocks-v10");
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
  const templeLight=temples?`
    if(vMapUv.x>.5&&vMapUv.y>.75){
      // The tiny temple flare has a circumferential UV, with a longitudinal
      // axis that turns nearly ninety degrees from crown to tip.
      float h=smoothstep(.099,.151,abs(lockRest.x));
      float u=fract(vMapUv.x*4.);
      float v=clamp((vMapUv.y-.755)/.213,0.,1.);
      float line=6.28318*(u+.012*sin(6.*v)+.016*sin(3.*v+6.*u));
      float facing=abs(nLock.z);
      float key=dot(nLock,normalize(vec3(-.26,.20,1.)));
      float brim=smoothstep(1.515,1.548,lockRest.y);
      float tint=.15+.47*smoothstep(.10,.67,key);
      vec3 silk=mix(vec3(.043,.043,.121),vec3(.196,.246,.516),tint);
      float rib=cos(line*6.+v*2.);
      float ridge=pow(max(0.,cos(4.*line+.83*v)),10.);
      float hairline=pow(max(0.,sin(9.*line-1.3*v)),15.);
      float track=lockRest.y-1.514+.020*h+.006*sin(3.*line+v*4.)+.0017*rib;
      float glow=(1.-smoothstep(.004,.019,abs(track)))*(.41+.35*facing);
      float mask=smoothstep(-.33,.78,sin(line*4.+v*5.)+.16*rib);
      float flash=(1.-smoothstep(.002,.0055,abs(track+.005*rib)))*(.13+.88*mask);
      silk*=1.-.30*brim-.142*ridge+.052*rib;
      silk+=vec3(.028,.039,.073)*hairline;
      silk+=vec3(.086,.109,.181)*(glow+1.21*flash)*(.29+.71*smoothstep(.12,.68,key));
      silk+=vec3(.019,.025,.052)*(1.-smoothstep(.15,.42,facing));
      silk*=.89+.11*smoothstep(.02,.34,facing);
      diffuseColor.rgb=mix(diffuseColor.rgb,silk,.83);
    }else{
      // Follow the side plane into the original painted highlight without
      // replacing the brows, the long tips or the bright flecks on the fringe.
      float gate=smoothstep(.059,.10,abs(lockRest.x))*(1.-smoothstep(.036,.078,lockRest.z));
      gate*=smoothstep(1.398,1.476,lockRest.y);
      float band=lockRest.y-1.517-.21*(lockRest.z-.026);
      float ray=(1.-smoothstep(.001,.013,abs(band)))*smoothstep(.06,.76,abs(nLock.z));
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.84,.92,1.06)+vec3(.010,.013,.027)*ray,gate*.75);
    }
  `:"";
  s.fragmentShader="varying vec3 lockRest; varying vec3 lockNormal;\n"+s.fragmentShader.replace(
    "#include <color_fragment>","#include <color_fragment>\n"+patch+templeLight);
  if(temples){
   const out="#include <opaque_fragment>";
   s.fragmentShader=templeTone+s.fragmentShader.replace(out,
    "if(vMapUv.x>.5&&vMapUv.y>.75)outgoingLight=joinTempleLight(outgoingLight,lockRest,normalize(lockNormal),archiveDusk);\n"+out)
  }
 };
 mat.needsUpdate=true;
 return ()=>{mat.onBeforeCompile=compile;mat.customProgramCacheKey=cache;mat.needsUpdate=true}
}

// The sculpt opens out from the nape well before the A joints carry the
// plaits. Gather those first crossings and the loose locks together so the
// transition into the hanging length has no sharp outward kink. F08 only.
function gatherNape(root){
 const g=find(root,'Atlas_Weave')?.geometry;
 const pos=g?.attributes.position,uv=g?.attributes.uv;
 const {isRefined,isGatheredHair}=require('./reading-locks');
 if(!uv||!isRefined(g))return;
 const shaped=pos.clone();
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),v=uv.getY(i);
  const u=uv.getX(i);
  if(!isGatheredHair(u,v))continue;
  const tuck=curve(.036,.121,Math.abs(x))*curve(-.019,-.092,z)*curve(1.489,1.393,y)*curve(1.238,1.389,y);
  const side=curve(.042,.097,Math.abs(x))*curve(-.092,-.028,z)*curve(1.365,1.427,y)*curve(1.515,1.443,y);
  shaped.setXYZ(i,x+Math.sign(x)*(.007*side-.033*tuck),y+.019*side-.002*tuck,z-.015*tuck-.023*side)
 }
 // The two outer nape locks also cover the temple. Restore their front
 // edge against the ear, fading before the hair ties and both seam vertices.
 const rows=require('./reading-plaits').hairRows(g);
 for(const path of [rows[11],rows[17]]){
  if(path?.length!==27||path.some(row=>row.length!==17))continue;
  for(let j=2;j<20;j++){
   const blend=curve(1,6,j)*curve(20,11.25,j);
   for(let col=9;col<16;col++){
    const i=path[j][col],w=blend*curve(8,12,col)*curve(16,13,col);
    const x=shaped.getX(i),y=shaped.getY(i),z=shaped.getZ(i);
    shaped.setXYZ(i, x+Math.sign(x)*.002*w,y+.58*w*(pos.getY(i)-y),z+w*(pos.getZ(i)+.001-z))
   }
  }
 }
 // Reserve the space occupied by the short collar when the head dips.
 // Apply this once, before skinning. Fade into the existing swept locks
 // above and below the fold, including the paired UV seams and end caps.
 if(find(root,"F08_ShoulderCollar")){
  for(let i=0;i<pos.count;i++){
   if(!isGatheredHair(uv.getX(i),uv.getY(i)))continue;
   const x=shaped.getX(i),y=shaped.getY(i),z=shaped.getZ(i);
   const fit=curve(-.038,-.079,z)*curve(-.252,-.151,z)*curve(.226,.146,Math.abs(x))*
             curve(1.252,1.352,y)*curve(1.481,1.396,y);
   if(fit)shaped.setZ(i,z-.0115*fit)
  }
 }
 g.setAttribute("position",shaped);
 const restoreNormals=require('./reading-plaits').fitGatheredNormals(g);
 return ()=>{
  g.setAttribute("position",pos);
  restoreNormals?.()
 }
}

// Turn the two temple tips back along the skull. Keep the painted fringe
// and face intact. The free ends already have head weights and a closed cap.
function combTemple(root){
 const g=find(root,'Atlas_Locks')?.geometry;
 const {position,normal,uv}=g?.attributes||{};
 if(!position||!normal||!uv||position.count!==5694||!g.index||Object.keys(g.morphAttributes).length)return;
 const points=[];
 for(let i=0;i<uv.count;i++)if(uv.getX(i)>.5&&uv.getY(i)>.75)points.push(i);
 if(points.length!==608)return;
 const shaped=position.clone();
 for(const i of points){
  const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
  const s=Math.sign(x),t=curve(.093,.171,Math.abs(x));
  const fall=curve(1.56,1.478,y);
  shaped.setXYZ(i,x-s*.004*t*t,y-(s>0?.022:.011)*t*t-.004*fall*t,z-.042*t*(.18+.82*fall))
 }
 g.setAttribute('position',shaped);
 const fitted=normal.clone(),groups=new Map();
 let generated;
 g.deleteAttribute('normal');
 try{g.computeVertexNormals();generated=g.attributes.normal}
 finally{g.setAttribute('normal',normal)}
 for(const i of points){
  const k=[0,1,2].map(j=>Math.round(position.getComponent(i,j)*1e6)).join('/');
  if(!groups.has(k))groups.set(k,[]);
  groups.get(k).push(i)
 }
 const v=V(),n=V();
 for(const row of groups.values()){
  n.setScalar(0);
  for(const i of row)n.add(v.fromBufferAttribute(generated,i));
  if(n.lengthSq()<1e-10)continue;
  n.normalize();
  for(const i of row)fitted.setXYZ(i,n.x,n.y,n.z)
 }
 g.setAttribute('normal',fitted);
 return ()=>{g.setAttribute("position",position);g.setAttribute("normal",normal)}
}
function createDynamics(character,wand,reduced=false){
 const releaseTemple=combTemple(character);
 const unpatch=hairShader(find(character,"Atlas_Locks"),!!releaseTemple);
 const empty={restore(){},step(){},dispose(){unpatch?.()}};
 if(!character)return empty;
 const releaseNape=gatherNape(character);
 const sk=find(character,"Atlas_Weave")?.skeleton;
 const chains=["L","R"].map(side=>makeBraid(character,side,sk)).filter(Boolean);
 let morph=reduced?null:clothShapes(character,wand);
 const head=find(character,"head");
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
  if(!reduced)morph?.tick(dt,turn,twist,lift,rod);
  for(const chain of chains)chain.solve(dt,inverse,root,reduced?0:twist,reduced);
  first=false
 }
 function dispose(){
  if(disposed)return;
  restore();disposed=true;morph?.release();releaseNape?.();unpatch?.();releaseTemple?.()
 }
 return {restore,step,dispose,reduceMotion(v){
  if(disposed||v===reduced)return;
  first=true;reduced=v;
  if(v)morph?.rest();else morph??=clothShapes(character,wand)
 }}
}
module.exports={createDynamics};
