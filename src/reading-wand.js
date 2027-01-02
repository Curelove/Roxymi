"use strict";
const T=require("three");

// Local rotation-vector offsets, in degrees, from the loaded F08 grip.
// The thumb stays anchored. Stagger the distal curls so the index closes
// in front of the thumb and the smaller fingers follow the taper of the hand.
const grip={
 index:[[12.23,-.16,-3.38],[-6.59,-10.88,5.73],[-9.87,-.42,-13.12]],
 middle:[[4.44,-3.6,-.37],[1.29,.65,-3.09],[-11.16,4.72,-1.54]],
 ring:[[.89,-2.7,2.7],[.44,-1.59,-1.94],[-7.87,.1,-.93]],
 little:[[.74,1.23,.15],[-.79,-1.34,2.13],[-2.28,-.85,-.04]]
};
const links=["proximal","intermediate","distal"];
function fitGrip(root,hands){
 if(hands?.geometry?.attributes.position?.count!==3300)return [];
 const entries=[];
 for(const [digit,angles] of Object.entries(grip)){
  let parent=root.getObjectByName("handR");
  for(let i=0;i<links.length;i++){
   const bone=root.getObjectByName(digit+"_"+links[i]+"R");
   if(!bone?.isBone||bone.parent!==parent)return [];
   const axis=new T.Vector3(...angles[i]),angle=axis.length()*Math.PI/180;
   entries.push([bone,new T.Quaternion(),new T.Quaternion().setFromAxisAngle(axis.normalize(),angle)]);
   parent=bone
  }
 }
 return entries
}

// Interpolate independent wind samples without resetting on a loop.
function breeze(t){
 const i=Math.floor(t),u=t-i;
 const sample=k=>{const a=Math.sin(38.71*k+2.44)*4317.51;return 2*(a-Math.floor(a))-1};
 return T.MathUtils.lerp(sample(i),sample(i+1),u*u*(3-2*u))
}
function attachTies(wand){
 const body=wand?.getObjectByName("Staff_Body"),g=body?.geometry,p=g?.attributes.position;
 const shapes=g?.morphAttributes.position,weights=body?.morphTargetInfluences;
 // The first two relative shapes belong to the turn/cast simulation.
 // Leave the knot, loops and rigid shaft intact. The free ends share a
 // slow bend, then each picks up its own lighter out-of-plane ripple.
 if(p?.count!==16560||!g.morphTargetsRelative||shapes?.length!==2||weights?.length!==2)return null;
 const extra=Array.from({length:3},()=>new T.BufferAttribute(new Float32Array(p.count*3),3));
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i);
  if(x>-.067||y>=.302)continue;
  const short=x<-.119-(.317-y)*.32,t=T.MathUtils.clamp((.302-y)/(short?.104:.154),0,1);
  const swing=t*t*(short?.0045:.0054);
  extra[0].setXYZ(i,swing,(x+(short?.132:.097))*t*t*.026,.0016*t*t);
  extra[short?1:2].setXYZ(i,.0022*t*t*t,0,(short?-.004:.004)*t*t)
 }
 const combined=shapes.concat(extra),mix=weights.concat(0,0,0);
 g.morphAttributes.position=combined;body.morphTargetInfluences=mix;body.material.needsUpdate=true;
 let t=0;
 return {
  rest(){mix.fill(0,2);t=0},
  step(dt){
   t+=dt;
   const w=T.MathUtils.smoothstep(t,0,.72)/(1+2*Math.abs(mix[0])+Math.abs(mix[1]));
   mix[2]=w*breeze(t*.67+3.23);
   mix[3]=w*breeze(t*1.07+27.17);
   mix[4]=w*breeze(t*.91+19.43)
  },
  dispose(){
   if(g.morphAttributes.position!==combined)return;
   weights[0]=mix[0];weights[1]=mix[1];
   g.morphAttributes.position=shapes;body.morphTargetInfluences=weights;body.material.needsUpdate=true
  }
 }
}

function bindWand(character,wand,reduced=false){
 const hands=character?.getObjectByName("Atlas_Hands"),bones=fitGrip(character,hands);
 // Only the hands use this atlas. Retain the stage lighting and dusk pass.
 const color=bones.length?hands.material?.color:null,prior=color?.clone();
 if(color)color.multiply(new T.Color(.996,.967,.942));
 let ties=reduced?null:attachTies(wand);
 let active=false,closed=false;
 function restore(){
  if(!active)return;
  for(const [bone,q] of bones)bone.quaternion.copy(q);
  active=false
 }
 return {
  restore,
  reduceMotion(v){
   if(closed||v===reduced)return;
   reduced=v;
   if(v)ties?.rest();else ties??=attachTies(wand)
  },
  // The mixer and the opposite hand's mirrored pose must see the source grip.
  pose(){
   if(active||closed)return;
   for(const [bone,q,offset] of bones){
    q.copy(bone.quaternion);bone.quaternion.multiply(offset)
   }
   active=true
  },
  step(dt){
   if(!closed&&!reduced&&Number.isFinite(dt)&&dt>0)ties?.step(Math.min(dt,.05))
  },
  dispose(){
   if(closed)return;
   restore();closed=true;
   if(color)color.copy(prior);
   ties?.dispose()
  }
 }
}
module.exports={bindWand};
