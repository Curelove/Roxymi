"use strict";
const T=require("three");
const {smoothstep,clamp}=T.MathUtils;

// The F07R eyes are painted onto the curved face. Keep the canthi, lash roots
// and lower rim on the head. Ramp over more than one full pupil excursion.
function eyeWeight(u,v){
 const x=Math.min(u,1-u)*640,y=v*640;
 const dx=(x-204)/53;
 const top=219+.0024*(x-212)**2;
 const bottom=279-38*dx*dx-(u>.5?3:0);
 return smoothstep(x,157,182)*(1-smoothstep(x,229,253))*
  smoothstep(y,top,top+16)*(1-smoothstep(y,bottom-16,bottom))
}
function bindGaze(root){
 const face=root?.getObjectByName?.("Atlas_Face"),g=face?.geometry,sk=face?.skeleton;
 if(!sk||g?.attributes.uv?.count!==5417)return null;
 const {uv,skinIndex,skinWeight}=g.attributes;
 const head=sk.bones.findIndex(b=>b.name==="head");
 const indices=["eyeR","eyeL"].map(name=>sk.bones.findIndex(b=>b.name.replace(".","")===name));
 if(head<0||indices.some(i=>i<0||sk.bones[i].parent!==sk.bones[head]))return null;
 const baked=face.userData?.gazeRig===14;
 if(!baked){
  for(let i=0;i<uv.count;i++){
   if(skinIndex.getX(i)!==head||skinWeight.getX(i)!==1)return null
  }
  for(let i=0;i<uv.count;i++){
   const u=uv.getX(i),w=eyeWeight(u,uv.getY(i));
   if(!w)continue;
   skinIndex.setY(i,indices[Number(u>.5)]);
   skinWeight.setXY(i,1-w,w)
  }
  skinIndex.needsUpdate=skinWeight.needsUpdate=true
 }
 // Rotate around the local centre of curvature, not the empty locator in
 // front of the cheek. F14 has this pivot baked into its inverse binds.
 const eyes=indices.map((j,i)=>{
  const b=sk.bones[j],p=b.position.clone(),q=b.quaternion.clone();
  const pivot=new T.Vector3(i?.005:-.005,1.499,-.04).applyMatrix4(sk.boneInverses[head]);
  const arm=p.clone().sub(pivot);
  return {b,p,q,pivot,arm}
 });
 const rot=new T.Quaternion(),e=new T.Euler(0,0,0,"YXZ");
 function aim(x,y,focus=0){
  for(let i=0;i<eyes.length;i++){
   const {b,pivot,arm,q}=eyes[i];
   const yaw=.026*clamp(x,-1,1)+(i?-1:1)*.0032*clamp(focus,0,1);
   rot.setFromEuler(e.set(.024*clamp(y,-.54,1.07),yaw,0));
   b.quaternion.copy(q).premultiply(rot);
   if(!baked)b.position.copy(arm).applyQuaternion(rot).add(pivot)
  }
 }
 function restore(){
  for(const {b,p,q} of eyes){b.position.copy(p);b.quaternion.copy(q)}
 }
 return {aim,restore,eyes}
}
module.exports={bindGaze};
