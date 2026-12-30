"use strict";
const T=require("three");
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Q=()=>new T.Quaternion();
const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)};
const ease=(t,a,b)=>smooth((t-a)/(b-a));
const windowed=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
const reflect=q=>new T.Quaternion(q.x,-q.y,-q.z,q.w);
// All targets are in the character frame, so orbiting the viewer never changes a grip.
function createWaterPose(root) {
 const bones=new Map();root.traverse(b=>{if(b.isBone||b.name.startsWith("Wand"))bones.set(b.name.replaceAll(".",""),b)});
 const b=id=>bones.get(id),local=o=>root.worldToLocal(o.getWorldPosition(V()));
 root.updateMatrixWorld(true);
 const rel=o=>root.getWorldQuaternion(Q()).invert().multiply(o.getWorldQuaternion(Q()));
 const saved=new Map(),cache=id=>{const node=b(id);if(!node)throw Error("Missing pose bone "+id);saved.set(node,Q());return node};
 const chest=cache("chest"),head=cache("head"),socket=b("WandSocket"),aim=b("WandAim");
 function arm(side){
  const upper=cache("upper_arm"+side),lower=cache("lower_arm"+side),hand=cache("hand"+side);
  const a=local(upper),e=local(lower),h=local(hand);
  return {upper,lower,hand,u:e.clone().sub(a).normalize(),l:h.clone().sub(e).normalize(),uq:rel(upper),lq:rel(lower),hq:rel(hand),A:e.distanceTo(a),B:h.distanceTo(e)}
 }
 const L=arm("L"),R=arm("R");
 const leg=cache("upper_legR"),knee=cache("lower_legR"),foot=cache("footR");
 const digits=[];
 for(const name of ["thumb","index","middle","ring","little"])for(const link of ["proximal","intermediate","distal"]){
  const id=name+"_"+link;
  digits.push([cache(id+"L"),b(id+"R")])
 }
 const handle=local(socket).sub(local(R.hand)),axis=local(aim).sub(local(socket)).normalize();
 const otherGrip=handle.clone();otherGrip.x*=-1;
 const otherAxis=axis.clone();otherAxis.x*=-1;
 const bindQ=reflect(R.hq);
 // Transport rest rotations to a two-segment arm with an outward elbow hint.
 function setRootRotation(node,q,t) {
  const out=rel(node).slerp(q,t);
  node.quaternion.copy(rel(node.parent).invert().multiply(out));
 }
 function reach(r,goal,wrist,pole,t){
  const start=local(r.upper),dir=goal.clone().sub(start);
  const d=T.MathUtils.clamp(dir.length(),Math.abs(r.A-r.B)+.001,r.A+r.B-.0002);dir.normalize();
  const x=(r.A*r.A+d*d-r.B*r.B)/(2*d),y=Math.sqrt(Math.max(0,r.A*r.A-x*x));
  const elbow=dir.clone().multiplyScalar(x).addScaledVector(pole.addScaledVector(dir,-pole.dot(dir)).normalize(),y);
  const forearm=dir.multiplyScalar(d).sub(elbow).normalize();
  setRootRotation(r.upper,Q().setFromUnitVectors(r.u,elbow.normalize()).multiply(r.uq),t);
  setRootRotation(r.lower,Q().setFromUnitVectors(r.l,forearm).multiply(r.lq),t);
  setRootRotation(r.hand,wrist,t)
 }
 let active=false;
 function restore(){
  if(!active)return;
  for(const [node,q] of saved)node.quaternion.copy(q);
  active=false
 }
 const index=b("index_distalL"),finger=local(index).sub(local(L.hand)),up=V(0,1,0);
 function casual(idle){
  const read=idle.read,rest=idle.sleep,stretch=idle.stretch,n=read+rest+stretch;
  const t=idle.time;
  chest.quaternion.multiply(Q().setFromEuler(new T.Euler(
   .049*read+.032*rest+.037*idle.sigh-.042*stretch,
   .103*read-.089*stretch,-.036*read-.064*rest+.041*stretch
  )));
  if(rest||stretch){
   // Tilt the entire gripping hand. The staff remains parented to the grip.
   const direction=V(-.58,1,-.065).normalize();
   const rotation=Q().setFromUnitVectors(axis,direction);
   const grip=V(-.278,.851,.263).sub(handle.clone().applyQuaternion(rotation));
   reach(R,grip,rotation.multiply(R.hq),V(-1,-.84,-.4),rest*.87+stretch*.28)
  }
  if(read||rest){
   const touch=read?V(-.55,.383,.79).normalize():V(-.396,.907,.131).normalize();
   const spin=Q().setFromAxisAngle(touch,read?-.43:-.67);
   const turn=spin.multiply(Q().setFromUnitVectors(finger.clone().normalize(),touch));
   const lift=Math.sin(t*2.94+.6);
   const tip=read?V(.212+.036*Math.sin(t*1.7),1.239+.021*lift,.352-.038*idle.turn):V(.074,1.408-.014*idle.sigh,.132);
   const wrist=tip.sub(finger.clone().applyQuaternion(turn));
   const gain=read?read*(1-.22*idle.turn):rest;
   reach(L,wrist,turn.multiply(L.hq),V(1,-.91,.06),gain);
   for(let i=0;i<digits.length;i++){
    const [node,other]=digits[i];
    const fingerIndex=Math.floor(i/3);
    const curl=rest*(fingerIndex===1?.25:.58)+read*(fingerIndex===1?.045: .23+.048*lift);
    node.quaternion.slerp(reflect(other.quaternion),curl)
   }
  }
 }
 function pose(chant,strong,idle,choosing=0){
  const casualPose=idle&&(idle.read||idle.sleep||idle.stretch);
  if(!chant&&!strong&&!casualPose&&!choosing)return;
  active=true;
  for(const [node,q] of saved)q.copy(node.quaternion);
  if(casualPose)casual(idle);
  if(choosing){
   const w=windowed(choosing,0,.27,.53,.9),s=ease(choosing,.19,.59);
   const direction=V(-.036-.32*s,1,-.037+.07*s).normalize();
   const turn=Q().setFromUnitVectors(axis,direction);
   const grip=V(-.261-.047*s,1.001-.045*s,.218+.083*s).sub(handle.clone().applyQuaternion(turn));
   reach(R,grip,turn.multiply(R.hq),V(-.9,-.98,-.4),w);
   chest.quaternion.multiply(Q().setFromEuler(new T.Euler(0,-.14*w,.05*w)))
  }
  if(!chant&&!strong)return;
  const t=strong||chant;
  const hold=windowed(t,.015,strong?.344:.313,strong?.69:.647,.997);
  const release=strong?ease(t,.3,.62):0,wind=strong?windowed(t,.05,.32,.394,.77):0;
  const shift=strong?-.205*wind+.143*release:.05;
  chest.quaternion.multiply(Q().setFromEuler(new T.Euler(.03*hold,shift*hold,(strong?-.094:.038)*hold)));
  head.quaternion.multiply(Q().setFromEuler(new T.Euler((strong?.007:-.007)*hold,-.76*shift*hold,(strong?.074:-.122)*hold)));
  if(strong){
   const plant=windowed(t,.052,.335,.684,.941);
   const lift=windowed(t,.056,.19,.211,.366)+windowed(t,.686,.786,.806,.943);
   const side=V(1,0,0),twist=V(0,0,1);
   setRootRotation(leg,Q().setFromAxisAngle(side,.079*plant-.171*lift).multiply(Q().setFromAxisAngle(twist,-.27*plant)).multiply(rel(leg)),1);
   setRootRotation(knee,Q().setFromAxisAngle(side,.137*plant+.42*lift).multiply(rel(knee)),1);
   setRootRotation(foot,Q().setFromAxisAngle(twist,.21*plant).multiply(rel(foot)),1)
  }
  const staff=V(strong?-.585-.16*release:-.54,1,strong?-.102+.094*release:.018).normalize();
  const grip=V(strong?-.168+.038*wind-.023*release:-.17,strong?1.239+.041*wind-.012*release:1.228,strong?.256+.021*release:.275);
  const turn=Q().setFromAxisAngle(staff,.91).multiply(Q().setFromUnitVectors(axis,staff));
  reach(R,grip.clone().sub(handle.clone().applyQuaternion(turn)),turn.multiply(R.hq),V(-.76,-1,-.54),hold);
  if(strong){
   const low=local(socket),dir=local(aim).sub(low).normalize();
   const grab=windowed(strong,.079,.382,.654,.96);
   const q=Q().setFromAxisAngle(dir,-1.16).multiply(Q().setFromUnitVectors(otherAxis,dir));
   const wrist=low.addScaledVector(dir,-.267).sub(otherGrip.clone().applyQuaternion(q));
   reach(L,wrist,q.multiply(bindQ),V(1,-1,-.44),grab);
   for(const [left,right] of digits)left.quaternion.slerp(reflect(right.quaternion),windowed(strong,.24,.427,.661,.823))
  }
 }
 function error(){
  const q=rel(L.hand).multiply(bindQ.clone().invert());
  const grip=local(L.hand).add(otherGrip.clone().applyQuaternion(q)),p=local(socket);
  return grip.sub(p).cross(local(aim).sub(p).normalize()).length()
 }
 return {pose,restore,error,hand:L.hand}
}
module.exports={createWaterPose};
