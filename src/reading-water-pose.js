"use strict";
const T=require("three");
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Q=()=>new T.Quaternion();
const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)};
const ease=(t,a,b)=>smooth((t-a)/(b-a));
const windowed=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
const reflect=q=>new T.Quaternion(q.x,-q.y,-q.z,q.w);
const {pageGesture}=require("./reading-page-gesture.js");
const {bindCuff}=require("./reading-cuff.js");

// All targets are in the character frame, so orbiting the viewer never changes a grip.
function createWaterPose(root) {
 const bones=new Map();root.traverse(b=>{if(b.isBone||b.name.startsWith("Wand"))bones.set(b.name.replaceAll(".",""),b)});
 const b=id=>bones.get(id),local=o=>root.worldToLocal(o.getWorldPosition(V()));
 root.updateMatrixWorld(true);
 const rel=o=>root.getWorldQuaternion(Q()).invert().multiply(o.getWorldQuaternion(Q()));
 const saved=new Map(),cache=id=>{const node=b(id);if(!node)throw Error("Missing pose bone "+id);saved.set(node,Q());return node};
 const spine=cache("spine"),chest=cache("chest"),head=cache("head"),socket=b("WandSocket"),aim=b("WandAim");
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
  const elbow=dir.clone().multiplyScalar(x).addScaledVector(pole.clone().addScaledVector(dir,-pole.dot(dir)).normalize(),y);
  const forearm=dir.multiplyScalar(d).sub(elbow).normalize();
  setRootRotation(r.upper,Q().setFromUnitVectors(r.u,elbow.normalize()).multiply(r.uq),t);
  setRootRotation(r.lower,Q().setFromUnitVectors(r.l,forearm).multiply(r.lq),t);
  setRootRotation(r.hand,wrist,t)
 }
 let active=false;
 function restore(){
  if(!active)return;
  cuff?.fit(0);
  for(const [node,q] of saved)node.quaternion.copy(q);
  active=false
 }
 const up=V(0,1,0),cuff=bindCuff(root,L,b("middle_proximalL"),b("thumb_proximalL"));
 // Rotate a resting hand into a palm frame. Explicit thumb side avoids
 // the sudden half-turn of a single direction vector near its antipode.
 function orient(x,y){
  y.normalize();
  const z=x.cross(y).normalize();
  return Q().setFromRotationMatrix(new T.Matrix4().makeBasis(V().crossVectors(y,z),y,z))
 }
 // The cross product of the palm axis and little-to-index-finger
 // span determines which side of the hand faces the paper.
 const palm=orient(V(.3712,.3873,.8439),V(-.6594,-.53,.5332));
 const face=root.getObjectByName("Atlas_Face"),sk=face?.skeleton,hi=sk?.bones.indexOf(head);
 // The eye joints are pivots behind the face, not the painted pupils.
 const eyes=hi>=0?V(0,1.514,.0902).applyMatrix4(sk.boneInverses[hi]):V(0,.062,.09);
 const open=orient(V(.81,.125,.65),V(.42,.255,-.91));
 const curled=orient(V(.11,.31,.89),V(.91,-.278,.58));
 function curlFingers(amounts,weight){
  for(let i=0;i<digits.length;i++){
   const [node,other]=digits[i];
   node.quaternion.slerp(reflect(other.quaternion),amounts[Math.floor(i/3)]*weight)
  }
 }
 function freeHand(goal,q,w,arc,pole,relaxed,returning=false){
  // Use a bent-elbow intermediate pose on the way into a page turn.
  // This keeps the elbow pole away from a fully extended forearm.
  const wrist=local(L.hand);
  const rotation=rel(L.hand);
  if(relaxed){
   const rise=ease(w,0,.78),arrive=ease(w,.26,1);
   wrist.lerp(arc,rise).lerp(goal,arrive);
   // Returning by the approach path brushes the base of the thumb
   // against the hanging coat. Pass just inside it as the wrist drops.
   if(returning)wrist.x-=.018*Math.sin(w*Math.PI);
   pole=V(.62,-1,-.59).lerp(pole,ease(w,.34,.791));
   rotation.slerp(relaxed,rise).slerp(q,returning ? w*w : arrive)
  }else{
   wrist.lerp(goal,w).addScaledVector(arc,4*w*(1-w));
   rotation.slerp(q,w)
  }
  reach(L,wrist,rotation,pole,ease(w,0,.31))
 }
 function cheek(rest){
  const q=rel(head);
  // Local to the head so a sigh or a turn also carries the contact point.
  const turn=q.clone().multiply(curled);
  const contact=local(head).add(V(.045,.067,.09344).applyQuaternion(q));
  const wrist=contact.addScaledVector(V(-.031,-.106,.034).applyQuaternion(turn),-1);
  freeHand(wrist,turn.multiply(L.hq),rest,V(.064,-.021,.163),V(.64,-1,-.135));
  curlFingers([.49,.684,.75,.82,.81],rest)
 }
 // A single rigidly weighted point on the finger pad. The last
 // alignment accounts for non-uniform chest scale during breathing.
 const skin=root.getObjectByName("Atlas_Hands"),attr=skin?.geometry.attributes;
 const finger=b("index_distalL"),padIndex=364;
 const pad=attr?.position?.count===3300&&attr.skinWeight?.getX(padIndex)===1&&
  skin.skeleton?.bones[attr.skinIndex.getX(padIndex)]===finger?
  V().fromBufferAttribute(attr.position,padIndex).applyMatrix4(skin.bindMatrix)
   .applyMatrix4(skin.skeleton.boneInverses[attr.skinIndex.getX(padIndex)]):null;
 const released=V(),tilt=Q();let anchored=false;
 const normal=V(0,0,1),fingerRoll=normal.clone().applyQuaternion(palm.clone().multiply(L.hq).invert());
 function folioHand(idle,archive){
  if(idle.turn)archive.faceReader?.(head.localToWorld(eyes.clone()),idle.turn,idle.exit);
  const w=idle.reach;
  if(!w){anchored=false;return}
  const book=archive.book||archive,point=V(),u=idle.stroke,dir=idle.direction;
  const {tilt:pitch,swivel,offset,curls,spread,clear,elbow}=pageGesture(idle,point);
  const tangent=rel(book).multiply(Q().setFromAxisAngle(up,-pitch));
  const target=root.worldToLocal(book.localToWorld(point))
   .addScaledVector(normal.clone().applyQuaternion(tangent),offset);
  const rotation=tangent.multiply(Q().setFromAxisAngle(normal,swivel)).multiply(palm);
  if(dir<0&&clear){
   const away=clear*windowed(u,.12,.275,.46,.74);
   target.addScaledVector(V(.024,0,.036),away);
  }
  // Measure the current F08 pad after shaping the fingers. A constant
  // offset from the wrist would leave the fingertip floating as it curls.
  curlFingers(curls,w);
  for(let i=6;i<=12;i+=3)digits[i][0].quaternion.premultiply(
   Q().setFromAxisAngle(fingerRoll,spread*w*(i===6?1:i===9 ? .68 : .36)));
  const tip=pad?L.hand.worldToLocal(finger.localToWorld(pad.clone())).applyQuaternion(L.hq):
   V(-.0083657,-.1395399,.0428105);
  const wrist=target.clone().sub(tip.applyQuaternion(rotation));
  // After the pad peels away, let the book turn independently. The
  // retreat then interpolates from the last wrist pose in body space.
  if(anchored&&idle.exit>.17){
   wrist.copy(released);rotation.copy(tilt)
  }else{
   released.copy(wrist);tilt.copy(rotation);anchored=true
  }
  const pole=V(elbow,-1,-.56);
  freeHand(wrist,rotation.multiply(L.hq),w,V(.269,1.078,.169),pole,open.clone().multiply(L.hq),u>.41||(idle.exit>0&&u>=0));
  if(pad&&w>.98){
   const residual=target.sub(root.worldToLocal(finger.localToWorld(pad.clone())));
   // Fade the final millimetre correction as the wrist leaves the page.
   // A hard distance cutoff produces a single-frame jump at high fps.
   const settle=ease(w,.98,1)*(1-ease(residual.length(),.001,.008));
   if(settle)reach(L,wrist.add(residual),rotation,pole,settle)
  }
 }
 function casual(idle,page){
  const read=idle.read,rest=idle.sleep,stretch=idle.stretch;
  if(read)spine.quaternion.multiply(Q().setFromAxisAngle(up,.17*read));
  chest.quaternion.multiply(Q().setFromEuler(new T.Euler(
   .049*read+.014*rest+(.014*rest+.037*read)*idle.sigh-.042*stretch,
   .413*read-.089*stretch,-.036*read-.064*rest+.041*stretch
  )));
  if(read){
   // Lead the left sleeve slightly forward as the ribs turn into the book.
   setRootRotation(L.upper,Q().setFromAxisAngle(V(1,0,0),-.327*read).multiply(rel(L.upper)),1);
   const rot=Q().setFromUnitVectors(axis,V(-.145,1,-.024).normalize());
   const grip=V(-.236,1.064,.276).sub(handle.clone().applyQuaternion(rot));
   reach(R,grip,rot.multiply(R.hq),V(-.55,-1,-.4),read)
  }
  if(rest||stretch){
   // Tilt the entire gripping hand. The staff remains parented to the grip.
   const direction=V(-.58,1,-.065).normalize();
   const rotation=Q().setFromUnitVectors(axis,direction);
   const grip=V(-.278,.851,.263).sub(handle.clone().applyQuaternion(rotation));
   reach(R,grip,rotation.multiply(R.hq),V(-1,-.84,-.4),rest*.87+stretch*.28)
  }
  if(rest)cheek(rest);
  if(read&&page)folioHand(idle,page);
  cuff?.fit((idle.reach||0)+rest,idle.reach)
 }
 function pose(chant,strong,idle,choosing=0,page=null){
  const casualPose=idle&&(idle.read||idle.sleep||idle.stretch);
  if(!chant&&!strong&&!casualPose&&!choosing)return;
  active=true;
  for(const [node,q] of saved)q.copy(node.quaternion);
  if(casualPose)casual(idle,page);
  // During a wake the first movement belongs to the pad, then to the
  // wrist. Give the spell control as the reading pose releases each arm.
  const free=idle?.exit?1-Math.max(idle.read||0,idle.stretch||0,idle.sleep||0,idle.reach||0):1;
  if(!free)return;
  if(choosing){
   const w=free*windowed(choosing,0,.27,.53,.9),s=ease(choosing,.19,.59);
   const direction=V(-.036-.32*s,1,-.037+.07*s).normalize();
   const turn=Q().setFromUnitVectors(axis,direction);
   // Keep some elbow bend so the gloved arm can pass the rear cape.
   const grip=V(-.261-.047*s,1.001-.045*s,.218+.039*s).sub(handle.clone().applyQuaternion(turn));
   reach(R,grip,turn.multiply(R.hq),V(-1.37+.47*s,-1,.47-.065*w-.585*s),w);
   chest.quaternion.multiply(Q().setFromEuler(new T.Euler(0,-.14*w,.05*w)))
  }
  if(!chant&&!strong)return;
  const t=strong||chant;
  const hold=free*windowed(t,.015,strong?.344:.313,strong?.69:.647,.997);
  const release=strong?ease(t,.3,.62):0,wind=strong?windowed(t,.05,.32,.394,.77):0;
  const shift=strong?-.205*wind+.143*release:.05;
  chest.quaternion.multiply(Q().setFromEuler(new T.Euler(.03*hold,shift*hold,(strong?-.094:.038)*hold)));
  head.quaternion.multiply(Q().setFromEuler(new T.Euler((strong?.007:-.007)*hold,-.76*shift*hold,(strong?.074:-.122)*hold)));
  if(strong){
   const plant=free*windowed(t,.052,.335,.684,.941);
   const lift=free*(windowed(t,.056,.19,.211,.366)+windowed(t,.686,.786,.806,.943));
   const side=V(1,0,0),twist=V(0,0,1);
   setRootRotation(leg,Q().setFromAxisAngle(side,.079*plant-.171*lift).multiply(Q().setFromAxisAngle(twist,-.27*plant)).multiply(rel(leg)),1);
   setRootRotation(knee,Q().setFromAxisAngle(side,.137*plant+.42*lift).multiply(rel(knee)),1);
   setRootRotation(foot,Q().setFromAxisAngle(twist,.21*plant).multiply(rel(foot)),1)
  }
  const staff=V(strong?-.585-.16*release:-.54,1,strong?-.102+.094*release:.018).normalize();
  const grip=V(strong?-.168+.038*wind-.023*release:-.17,strong?1.239+.041*wind-.012*release:1.228,strong?.256+.021*release:.275);
  const turn=Q().setFromAxisAngle(staff,.91).multiply(Q().setFromUnitVectors(axis,staff));
  reach(R,grip.clone().sub(handle.clone().applyQuaternion(turn)),turn.multiply(R.hq),V(-.38,-1,-.54),hold);
  if(strong){
   const low=local(socket),dir=local(aim).sub(low).normalize();
   const grab=free*windowed(strong,.079,.382,.654,.96);
   const q=Q().setFromAxisAngle(dir,-1.16).multiply(Q().setFromUnitVectors(otherAxis,dir));
   const wrist=low.addScaledVector(dir,-.267).sub(otherGrip.clone().applyQuaternion(q));
   reach(L,wrist,q.multiply(bindQ),V(1,-1,-.44),grab);
   for(const [left,right] of digits)left.quaternion.slerp(reflect(right.quaternion),free*windowed(strong,.24,.427,.661,.823))
  }
 }
 function error(){
  const q=rel(L.hand).multiply(bindQ.clone().invert());
  const grip=local(L.hand).add(otherGrip.clone().applyQuaternion(q)),p=local(socket);
  return grip.sub(p).cross(local(aim).sub(p).normalize()).length()
 }
 // The optional spell layer saves its own overlay before calling this
 // and removes it before restore(). All inputs use character space.
 function aimHand(side,goal,wrist,pole,weight){
  if(weight>0&&(side==="L"||side==="R"))reach(side==="L"?L:R,goal,wrist,pole,Math.min(1,weight))
 }
 return {pose,restore,error,hand:L.hand,aimHand,dispose:()=>cuff?.dispose()}
}
module.exports={createWaterPose};
