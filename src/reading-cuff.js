"use strict";
const T=require("three");
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const ease=T.MathUtils.smoothstep;

// F08's cuff is a rigid tube, while the hand rolls independently.
// Three small offsets let the free edge follow the bend without also
// twisting the buttons and the stitched end of the sleeve.
function bindCuff(root,arm,knuckle,thumb){
 const cuff=root.getObjectByName("Atlas_Detail"),skin=cuff?.skeleton;
 if(!cuff?.isSkinnedMesh||!skin||!knuckle||!thumb)return null;
 const li=skin.bones.indexOf(arm.lower),hi=skin.bones.indexOf(arm.hand);
 const original=cuff.geometry,attr=original.attributes;
 if(li<0||hi<0||!attr.skinIndex||!attr.skinWeight||Object.keys(original.morphAttributes).length)return null;
 // Select the rigid band only. Skip unknown rigs and any authored shapes.
 const ids=[];
 for(let i=0;i<attr.position.count;i++)if(attr.skinIndex.getX(i)===li&&attr.skinWeight.getX(i)>.999)ids.push(i);
 if(ids.length!==518||attr.position.count!==1810)return null;
 const bind=cuff.bindMatrix.clone().invert();
 const base=i=>new T.Matrix4().multiplyMatrices(bind,skin.boneInverses[i].clone().invert());
 const forearm=base(li),pivot=V().setFromMatrixPosition(base(hi));
 const axis=pivot.clone().sub(V().setFromMatrixPosition(forearm)).normalize();
 const x=V().crossVectors(axis,V(0,0,1)).normalize(),y=V().crossVectors(axis,x);
 // Pressure shortens the band and opens the lip. The other two shapes
 // tilt it towards the hand, without dependent vertices on the near seam.
 const targets=[0,1,2].map(()=>new T.BufferAttribute(new Float32Array(attr.position.count*3),3));
 const v=V();
 for(const i of ids){
  const radial=V().fromBufferAttribute(attr.position,i).sub(pivot);
  const station=radial.dot(axis),u=T.MathUtils.clamp((station+.046)/.058,0,1);
  radial.addScaledVector(axis,-station).normalize();
  v.copy(axis).multiplyScalar(-.022*u).addScaledVector(radial,.004*u);
  targets[0].setXYZ(i,v.x,v.y,v.z);
  for(const [j,dir] of [[1,x],[2,y]]){
   v.copy(axis).multiplyScalar(-.024*u*radial.dot(dir));
   targets[j].setXYZ(i,v.x,v.y,v.z)
  }
 }
 const g=original.clone(),prev=cuff.morphTargetInfluences,names=cuff.morphTargetDictionary;
 g.morphTargetsRelative=true;g.morphAttributes.position=targets;
 cuff.geometry=g;cuff.updateMorphTargets();
 const weights=cuff.morphTargetInfluences,local=new T.Matrix4(),p=V(),m=V(),u=V();
 function fit(gain,reach=0){
  if(!gain){weights.fill(0);return}
  arm.hand.getWorldPosition(p);
  local.copy(arm.lower.matrixWorld).invert().premultiply(forearm);
  knuckle.getWorldPosition(m).sub(p).transformDirection(local);
  thumb.getWorldPosition(u).sub(p).transformDirection(local);
  const bend=Math.max(.73*ease(axis.angleTo(m),.14,1.13),ease(axis.angleTo(u),.86,1.83));
  // Pronation brings the base of the thumb up against the lip
  // even with an almost straight wrist. Ease the cuff back on reach.
  const strength=Math.max(bend,.56*ease(reach,.12,.58))*ease(gain,0,.32);
  m.lerp(u,.39).normalize();
  weights[0]=strength;
  weights[1]=strength*m.dot(x);
  weights[2]=strength*m.dot(y)
 }
 function dispose(){
  if(cuff.geometry===g){
   cuff.geometry=original;cuff.morphTargetInfluences=prev;cuff.morphTargetDictionary=names
  }
  g.dispose()
 }
 return {fit,dispose}
}

module.exports={bindCuff};
