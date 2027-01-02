"use strict";
const T=require("three");
const V=(...a)=>new T.Vector3(...a),Q=()=>new T.Quaternion();
const ease=(x,a,b)=>T.MathUtils.smoothstep(x,a,b);
const windowed=(x,a,b,c,d)=>ease(x,a,b)*(1-ease(x,c,d));
const clamp=(x,k)=>Math.min(k,Math.max(-k,x));

// All distances are in F08's character space. The staff is still attached
// to the right glove. Left-hand targets describe the wrist, not the fingers.
// Start the change of support at the ribs, then the elbow, then the palm.
function personal(t){
 const gather=ease(t,.36,.93),release=ease(t,1.02,1.49);
 return {
  torso:[.017,.068,-.044],nod:[-.052,.161,.094],
  grip:[-.255+.025*gather,1.07+.079*gather,.295-.02*gather],
  staff:[-.36+.10*gather,.058,.42+.12*gather],
  wrist:[.326-.147*gather+.06*release,1.143+.087*gather-.029*release,.282+.033*gather],
  palm:[.32-.65*gather,.09+.075*gather,.94,.273],
  open:.50+.23*release
 }
}
function audience(t){
 const lift=ease(t,.25,.86),unwind=ease(t,.81,1.31);
 return {
  torso:[-.042,.149,-.068],nod:[-.069,-.264,.132],
  grip:[-.186-.082*lift,1.135+.144*lift-.034*unwind,.283+.052*lift],
  staff:[-.94+.33*lift-.17*unwind,.085-.093*lift,.65-.12*lift],
  wrist:[.301+.045*unwind,1.052+.084*unwind,.221+.039*unwind],
  palm:[.63+.092*unwind,-.04+.19*unwind,.801,.297],
  open:.72+.18*unwind
 }
}
function library(t){
 const spread=ease(t,.38,1.13),lift=windowed(t,.42,.78,.85,1.29);
 return {
  torso:[.007,-.15+.144*spread,.062],nod:[-.031,.073-.18*spread,.033],
  grip:[-.185-.085*spread,1.16-.059*spread+.021*lift,.31],
  staff:[-.36-.606*spread,-.017,.75-.288*spread],
  wrist:[.267+.148*spread,1.155+.084*lift,.31-.112*spread],
  palm:[.54+.426*spread,.03+.19*lift,.84-.314*spread,.257],
  open:.63+.29*spread
 }
}
function mirror(t){
 // The hand carries the water forward, then relaxes as it settles.
 const present=ease(t,.34,1.07),breath=Math.sin((t-.23)*1.67),lag=Math.sin((t-.57)*1.67);
 return {
  torso:[.018+.008*breath,-.142,.027],nod:[-.052-.007*lag,.083,.044],
  grip:[-.21+.028*present,1.182+.016*present+.005*lag,.321+.037*present],
  staff:[-.58+.13*present,.066+.24*present+.013*lag,.65+.13*present],
  wrist:[.224-.097*present,1.19-.043*present+.006*breath,.316+.035*present],
  palm:[-.04-.32*present,.234-.085*present+.029*lag,.95,.31],
  open:.81-.21*present+.033*lag
 }
}
const types=new Map([["score",personal],["publicScore",audience],["",library]]);
function blend(a,b,w){
 if(w>=1)return b;
 if(w<=0)return a;
 const result={open:a.open+(b.open-a.open)*w};
 for(const key of ["torso","nod","grip","staff","wrist","palm"]){
  result[key]=a[key].map((v,i)=>v+(b[key][i]-v)*w)
 }
 return result
}
function bindSpells(root,reduced,rig){
 if(!root||!rig?.aimHand)return null;
 const saved=[],lookup=new Map();
 root.traverse(node=>{if(node.isBone||node.name.startsWith("Wand"))lookup.set(node.name.replaceAll(".",""),node)});
 function track(name){
  const b=lookup.get(name);
  if(b)saved.push([b,Q()]);
  return b
 }
 const spine=track("spine"),chest=track("chest"),neck=track("neck"),head=track("head");
 const left=track("shoulderL"),right=track("shoulderR");
 for(const side of ["L","R"])for(const part of ["upper_arm","lower_arm","hand"])track(part+side);
 const hand=lookup.get("handR"),socket=lookup.get("WandSocket"),ref=lookup.get("WandAim");
 if(!spine||!chest||!head||!hand||!socket||!ref||!lookup.get("handL")||
    !lookup.get("upper_armL")||!lookup.get("lower_armL"))return null;
 const fingers=[];
 for(const [d,name] of ["index","middle","ring","little","thumb"].entries()){
  for(const [j,joint] of ["proximal","intermediate","distal"].entries()){
   const bone=track(name+"_"+joint+"L");
   if(bone)fingers.push({bone,base:bone.quaternion.clone(),d,j})
  }
 }
 const local=node=>root.worldToLocal(node.getWorldPosition(V()));
 const held=local(socket),axis=local(ref).sub(held).normalize(),offset=held.sub(local(hand));
 const bind=root.getWorldQuaternion(Q()).invert().multiply(hand.getWorldQuaternion(Q()));
 const arm=V(),pole=V(),x=V(),y=V(),z=V(),dir=V(),rot=Q(),target=Q(),basis=new T.Matrix4(),e=new T.Euler();
 const curve=[.226,.234,.204,.182],fan=[-.076,-.021,.038,.093],thumb=[-.057,-.085,-.119];
 const yaw=V(0,1,0),forearm=lookup.get("lower_armL"),upper=lookup.get("upper_armL"),palm=lookup.get("handL");
 // Use part of the arm's available axial rotation before the wrist.
 // Counter-rotate the child to preserve the elbow, fingertip and staff path.
 function distribute(weight){
  const {y,w}=palm.quaternion;
  const twist=Math.atan2(2*y*w,w*w-y*y);
  const desired=(twist-.036)*.84;
  const roll=desired/Math.pow(1+(desired/1.51)**6,1/6)*weight;
  upper.quaternion.multiply(rot.setFromAxisAngle(yaw,.286*roll));
  forearm.quaternion.premultiply(rot.invert());
  forearm.quaternion.multiply(rot.setFromAxisAngle(yaw,roll));
  palm.quaternion.premultiply(rot.invert())
 }
 let selected=null,from=null,last=null,time=0,transition=0,active=false;
 let watchX=0,watchY=0,entering=false,casting=false,arrival=1;
 const skin=root.getObjectByName("Atlas_Face")?.skeleton;
 const inverse=skin?.boneInverses[skin.bones.indexOf(head)];
 const facing=V(0,0,1),eyes=V(0,.062,.09);
 if(inverse){facing.transformDirection(inverse);eyes.set(0,1.514,.0902).applyMatrix4(inverse)}
 const localHead=Q(),prior=V();
 function select(order){
  if(order==="orb"){entering=true;return}
  if(!types.has(order))return;
  entering=false;
  const next=types.get(order);
  if(next===selected)return;
  // A dismissed mirror can leave the chant half-finished. Fade the new
  // grip in from this frame, even if the normal pickup has elapsed.
  if(!selected)arrival=casting?0:1;
  from=last;
  transition=0;selected=next
 }
 function restore(){
  if(!active)return;
  for(const [b,q] of saved)b.quaternion.copy(q);
  active=false
 }
 function incline(b,dx,dy,dz,gain){
  if(b&&gain)b.quaternion.premultiply(rot.setFromEuler(e.set(dx*gain,dy*gain,dz*gain,"YXZ")))
 }
 function pose(dt,phase,orbWeight=0,idle={},sight=null){
  const orb=T.MathUtils.clamp(orbWeight||0,0,1);
  casting=!!(phase||orb);
  time=orb&&!reduced?time+dt:0;
  if(!orb)watchX=watchY=0;
  if(!phase&&!orb){selected=last=from=null;entering=false;return}
  const tab=selected&&phase&&!reduced;
  if(!orb&&!tab)return;
  const free=1-Math.max(idle?.read||0,idle?.sleep||0,idle?.stretch||0,idle?.reach||0,idle?.press||0);
  if(free<=0)return;
  if(tab)arrival=Math.min(1,arrival+dt/.36);
  const t=phase*1.8,reach=tab?(1-orb)*ease(arrival,0,1):0;
  let p;
  if(tab){
   p=selected(t);
   if(from){
    transition+=dt;
    const w=ease(transition,0,.32);
    p=blend(p,from,1-w);
    if(w===1)from=null
   }
   last=p
  }
  if(orb){
   const age=reduced?1.73:time,m=mirror(age);
   let dx=0,dy=0;
   if(sight&&Number.isFinite(sight.x+sight.y+sight.z)){
    const weight=Number.isFinite(sight.weight)?T.MathUtils.clamp(sight.weight,0,1):1;
    root.worldToLocal(dir.copy(sight)).sub(root.worldToLocal(head.localToWorld(x.copy(eyes))));
    localHead.copy(root.getWorldQuaternion(rot)).invert().multiply(head.getWorldQuaternion(target));
    prior.copy(facing).applyQuaternion(localHead);
    // The live reader may still be returning from a scan. Subtract its
    // bearing, otherwise the face wanders away while a result is held.
    const bearing=Math.atan2(dir.x,Math.max(.27,dir.z));
    const elevation=Math.atan2(-dir.y,Math.max(.27,Math.hypot(dir.x,dir.z)));
    dx=clamp(.75*elevation+Math.asin(clamp(prior.y,1))+.032,.131)*weight;
    dy=clamp(.84*bearing-Math.atan2(prior.x,prior.z)+.055,.725)*weight
   }
   const follow=reduced?1:-Math.expm1(-dt*7.8);
   watchX+=(dx-watchX)*follow;watchY+=(dy-watchY)*follow;
   // On the wide shelf the sphere travels from the palm to the right.
   // The torso turns first. Keep a centred hold on a narrow screen.
   const send=ease(watchY,.085,.45)*ease(age,.57,1.34);
   m.torso[1]+=.16*send;
   m.nod[0]+=watchX;m.nod[1]+=watchY-.16*send;m.nod[2]-=.045*send;
   m.wrist[0]+=.063*send;m.wrist[1]-=.018*send;m.wrist[2]-=.021*send;
   m.palm[0]+=.84*send;m.palm[1]-=.069*send;m.palm[2]-=.098*send;
   // The old ranking loses its influence before its 1.8 s clock wraps.
   // Otherwise re-triggering late in the chant makes the palm pop.
   const carry=reach*windowed(t,.122,.64,1.061,1.657);
   p=tab?blend(p,m,orb/(orb+carry)):m;
   if(entering&&orb>=.999)selected=from=last=null
  }
  const gain=(a,b,c,d)=>free*(orb+reach*windowed(t,a,b,c,d));
  const body=gain(.017,.53,1.128,1.743),look=gain(.065,.64,1.072,1.692);
  const lift=gain(.094,.633,1.068,1.662),offer=gain(.188,.675,1.038,1.629);
  for(const [b,q] of saved)q.copy(b.quaternion);
  active=true;
  // Both heels stay planted. The line of the clavicles follows the turn,
  // while the head compensates for it just before the crystal comes up.
  const [rx,ry,rz]=p.torso;
  incline(spine,rx*.43,ry*.41,rz*.64,body);
  incline(chest,rx*.57,ry*.59,rz*.36,body);
  incline(left,0,-.058,-.02+Math.max(0,p.wrist[1]-1.13)*.35,offer);
  incline(right,0,.049,-Math.max(0,p.grip[1]-1.087)*.47,lift);
  const [hx,hy,hz]=p.nod;
  incline(neck,hx,hy,hz,.44*look);
  incline(head,hx,hy,hz,.56*look);
  // Rotate the bind grip into the new staff axis. The grip offset must
  // rotate with the glove or the shaft will slip sideways at the crest.
  const [sx,sz,roll]=p.staff;
  dir.set(sx,1,sz).normalize();
  rot.setFromAxisAngle(dir,roll).multiply(target.setFromUnitVectors(axis,dir));
  arm.fromArray(p.grip).sub(x.copy(offset).applyQuaternion(rot));
  rig.aimHand("R",arm,target.copy(rot).multiply(bind),pole.set(-.59,-1,-.48),lift);
  // The palm faces up. The thumb stays on the outside as the hand turns
  // from the side towards the visitor.
  y.fromArray(p.palm).normalize();z.set(0,-1,0);
  x.crossVectors(y,z).normalize();z.crossVectors(x,y).normalize();
  target.setFromRotationMatrix(basis.makeBasis(x,y,z)).multiply(rot.setFromAxisAngle(yaw,p.palm[3]));
  rig.aimHand("L",arm.fromArray(p.wrist),target,pole.set(.245,-1,-.346),offer);
  distribute(gain(.023,.426,1.397,1.762));
  for(const {bone,base,d,j} of fingers){
   const lag=(d===4?.051:d*.032)+.019*j;
   const u=gain(.218+lag,.662+lag,1.028+lag,1.527+lag);
   const curl=d===4?thumb[j]:curve[d]*(j===2?.72:1)*p.open;
   const spread=j===0?(d===4?.211:fan[d]*p.open):0;
   target.copy(base).multiply(rot.setFromEuler(e.set(curl,0,spread,"XYZ")));
   bone.quaternion.slerp(target,u)
  }
 }
 return {select,restore,pose,reduceMotion(v){reduced=v}}
}
module.exports={bindSpells};
