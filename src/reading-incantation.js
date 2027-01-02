"use strict";
const T=require("three");
const DURATION=1.8;
const eased=(a,b,x)=>{
 const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
 return t*t*(3-2*t)
};
const hold=(t,a,b,c,d)=>eased(a,b,t)*(1-eased(c,d,t));
const relax=[.22,.24,.21,.15],close=[.06,.185,.32,.401],spread=[-.104,-.033,.055,.16];
const digits=["index","middle","ring","little","thumb"];
const links=["proximal","intermediate","distal"];
const V=()=>new T.Vector3(),Q=()=>new T.Quaternion();
function createIncantation(reduced){
 const pose=new Map(),fingers=[];
 const X=V(),Y=V(),Z=V(),H=V(),basis=new T.Matrix4();
 const upperQ=Q(),lowerQ=Q(),handQ=Q(),p=Q(),turn=Q(),rot=new T.Euler();
 const speech={value:new T.Vector2()};
 const tip=V(),rootWorld=Q();
 let character=null,chest=null,upper=null,lower=null,hand=null,tipBone=null;
 let clock=0,queued=false;
 function bind(root,map){
  character=root;pose.clear();fingers.length=0;
  function get(name){
   const b=map.get(name);
   if(b)pose.set(b,{q:b.quaternion.clone(),v:b.position.clone()});
   return b
  }
  chest=get("chest");
  upper=get("upper_armL");lower=get("lower_armL");hand=get("handL");
  tipBone=map.get("index_distalL");
  for(let i=0;i<digits.length;i++){
   for(let j=0;j<links.length;j++){
    const b=get(digits[i]+"_"+links[j]+"L");
    if(b)fingers.push([b,i,j])
   }
  }
 }
 function invoke(){
  if(reduced)return;
  if(clock>0){if(clock>1.13)queued=true;return}
  clock=.000001
 }
 function advance(dt){
  if(clock>0){
   clock+=dt;
   if(clock>=DURATION-1e-7){clock=queued?.000001:0;queued=false}
  }
  const t=clock;
  // Three unequal, silent syllables. The lips round on the central vowel.
  speech.value.set(
   .56*hold(t,.31,.411,.434,.556)+.94*hold(t,.533,.645,.728,.845)+.68*hold(t,.81,.954,.996,1.134),
   hold(t,.468,.635,.742,.872)
  )
 }
 function restore(){
  for(const [bone,base] of pose){bone.quaternion.copy(base.q);bone.position.copy(base.v)}
 }
 function apply(){
  // Cache each incoming clip pose. The primary gesture layer owns the
  // final restoration of the shared upper arm before mixer sampling.
  for(const [bone,base] of pose){base.q.copy(bone.quaternion);base.v.copy(bone.position)}
  const t=clock;
  if(!t)return;
  const inhale=hold(t,.00,.435,.47,1.035);
  if(chest){
   chest.position.y+=.007*inhale;
   chest.quaternion.multiply(turn.setFromEuler(rot.set(-.034*inhale,-.018*inhale,0)))
  }
  if(!upper||!lower||!hand)return;
  // Solve the upper arm and forearm in character space. The hinge plane
  // follows the elbow and wrist so that the long sleeve doesn't twist.
  const draw=hold(t,.16,.8,.926,1.446);
  const flick=hold(t,.755,1.076,1.18,1.58);
  const crest=hold(t,.46,.795,.886,1.303);
  const sweep=eased(.497,1.251,t);
  const upperWeight=hold(t,.032,.66,1.213,1.74);
  const foreWeight=hold(t,.113,.719,1.227,1.77);
  const wristWeight=hold(t,.209,.717,1.233,1.782);
  Y.set(.162-.019*draw,-.147+.021*draw+.010*flick,.094+.018*draw).normalize();
  H.set(.122+.016*draw+.020*flick,.042+.023*draw+.032*flick,.161-.025*draw).normalize();
  X.copy(H).addScaledVector(Y,-H.dot(Y)).normalize();
  Z.crossVectors(X,Y).normalize();
  upperQ.setFromRotationMatrix(basis.makeBasis(X,Y,Z));
  X.crossVectors(H,Z).normalize();
  lowerQ.setFromRotationMatrix(basis.makeBasis(X,H,Z));
  // A rolling open palm, leading with index and middle finger.
  Y.set(.89+.055*crest,.127+.118*crest-.052*sweep,.45-.16*flick).normalize();
  X.set(.41,-.14,-.91+.06*crest);
  X.addScaledVector(Y,-X.dot(Y)).normalize();
  Z.crossVectors(X,Y).normalize();
  handQ.setFromRotationMatrix(basis.makeBasis(X,Y,Z));
  character.getWorldQuaternion(rootWorld);
  upper.parent.getWorldQuaternion(p).invert().multiply(rootWorld).multiply(upperQ);
  upper.quaternion.slerp(p,upperWeight);
  lower.quaternion.slerp(p.copy(upperQ).invert().multiply(lowerQ),foreWeight);
  hand.quaternion.slerp(p.copy(lowerQ).invert().multiply(handQ),wristWeight);
  for(const [b,i,j] of fingers){
   const lag=(i===4?.035:.038*i)+j*.014;
   const curl=hold(t-lag,.207,.569,.669,.974);
   const open=hold(t-lag,.676,.959,1.26,1.598);
   let bend,fan;
   if(i===4){
    bend=(.073*open-.14*curl)*(j===0?.68:1);
    fan=j===0?-.112*open+.107*curl:0
   }else{
    bend=(relax[i]*open-close[i]*curl)*(j===2?.7:1);
    fan=j===0?spread[i]*(open+.18*curl):0
   }
   b.quaternion.multiply(turn.setFromEuler(rot.set(bend,0,fan,"XYZ")))
  }
 }
 return {
  bind,advance,invoke,restore,apply,speech,
  reduceMotion(v){reduced=v;if(v){queued=false;clock=0;speech.value.set(0,0)}},
  get phase(){return clock/DURATION},
  get handTip(){return tipBone?tipBone.localToWorld(tip.set(0,.014,0)):null},
  get eyelid(){return hold(clock,.098,.292,.992,1.252)},
  get nod(){return .053*hold(clock,.079,.394,.733,1.122)-.044*hold(clock,.918,1.166,1.225,1.697)}
 }
}
module.exports={createIncantation};
