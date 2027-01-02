"use strict";
const fs=require("node:fs");
const path=require("node:path");
const test=require("node:test");
const assert=require("node:assert/strict");
const T=require("three");
const {refineLocks}=require("../src/reading-locks");
const {createDynamics}=require("../src/reading-dynamics");
const file=path.join(__dirname,"../assets/reading08/Roxy_F08.glb");

const optional={skip:!fs.existsSync(file)&&"Optional F08 model not installed"};
async function prepare(){
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 // Keep the original rig, animation and skin. No browser image decoder is needed.
 loader.register(()=>({name:"testPlainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const bytes=fs.readFileSync(file);
 const {scene:root,animations}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),"");
 const mixer=new T.AnimationMixer(root),clip=mixer.clipAction(animations[0]);
 clip.play();clip.paused=true;mixer.update(0);
 return {root,mixer}
}

test("hanging braids stay inside the cape silhouette, rise in turns and settle again",optional,async()=>{
 const {root,mixer}=await prepare();
 assert.ok(refineLocks(root));
 assert.ok(require("../src/reading-plaits").refinePlaits(root));
 const mesh=root.getObjectByName("Atlas_Weave"),skin=mesh.skeleton,original=mesh.geometry.attributes.position;
 const local=node=>root.worldToLocal(node.getWorldPosition(new T.Vector3()));
 const points=["L","R"].map((side,i)=>{
  const bone=root.getObjectByName("braidC"+side);
  const offset=new T.Vector3(i?-.409:.409,.978,-.034).applyMatrix4(skin.boneInverses[skin.bones.indexOf(bone)]);
  return ()=>root.worldToLocal(bone.localToWorld(offset.clone()))
 });
 for(const fps of [30,60,120])for(const direction of [-1,1])for(const quiet of [false,true]){
  const rig=createDynamics(root,null,quiet);
  const frame=yaw=>{
   rig.restore();root.rotation.y=yaw;rig.step(1/fps);
   return points.map(point=>point())
  };
  const rest=frame(0);
  for(const [j,side] of ["L","R"].entries()){
   const b=local(root.getObjectByName("braidB"+side)),c=local(root.getObjectByName("braidC"+side));
   assert.ok(Math.abs(b.x)<Math.abs(c.x)&&Math.abs(rest[j].x)<Math.abs(c.x));
   assert.ok(Math.abs(rest[j].x)>.135&&Math.abs(rest[j].x)<.17);
   assert.ok(rest[j].y<.93&&rest[j].z<-.22);
  }
  let previous=rest,rise=[0,0],speed=0;
  for(let i=1;i<=3*fps;i++){
   const t=Math.min(1,i/(fps*.7)),current=frame(direction*Math.PI*t*t*(3-2*t));
   for(let j=0;j<2;j++){
    const p=current[j];
    speed=Math.max(speed,p.distanceTo(previous[j])*fps);
    rise[j]=Math.max(rise[j],p.y-rest[j].y);
    if(quiet)assert.ok(rest[j].distanceTo(p)<1e-5);
   }
   previous=current
  }
  assert.ok(speed<3.1);
  if(!quiet)assert.ok(Math.min(...rise)>.05&&Math.max(...rise)>.095);
  for(let j=0;j<2;j++)assert.ok(rest[j].distanceTo(previous[j])<.001);
  rig.dispose();
  assert.equal(mesh.geometry.attributes.position,original)
 }
 mixer.stopAllAction();mixer.uncacheRoot(root)
});


test("the first braid crossing stays open and falls over the moving shoulder while reading",optional,async()=>{
 const {root,mixer}=await prepare();
 root.updateMatrixWorld(true);
 assert.ok(require("../src/reading-mantle").insetMantleEdge(root));
 assert.ok(require("../src/reading-shoulder").fitCollars(root));
 assert.ok(require("../src/reading-cape-fit").fitCapeEdges(root));
 const collar=require("../src/reading-collar").bindCollar(root,false);
 const {refinePlaits,hairRows}=require("../src/reading-plaits");
 assert.ok(collar&&refineLocks(root)&&refinePlaits(root));
 const motion=createDynamics(root,null),rig=require("../src/reading-water-pose").createWaterPose(root);
 const hair=root.getObjectByName("Atlas_Weave"),rows=hairRows(hair.geometry);
 const paper=new T.Group();
 paper.scale.setScalar(.6578);
 paper.position.set(.339414,1.337,.296806);
 paper.quaternion.set(-.084907,-.877470,-.200891,.427178).normalize();
 try{
  for(let i=0;i<30;i++){
   motion.restore();rig.restore();
   rig.pose(0,0,{sigh:0,stretch:0,sleep:0,read:1,reach:1,press:1,stroke:.254,direction:1},0,paper);
   motion.step(1/60);collar.step(1/60);
  }
  root.updateMatrixWorld(true);
  const local=root.matrixWorld.clone().invert().multiply(hair.matrixWorld);
  for(const start of [0,3]){
   // Mean centre of the three strands. Skip the duplicate UV seam on each ring.
   const centres=Array.from({length:49},(_,row)=>{
    const p=new T.Vector3(),pt=new T.Vector3();
    let count=0;
    for(let k=start;k<start+3;k++)for(const vertex of rows[k][row].slice(1)){
     p.add(hair.getVertexPosition(vertex,pt));count++
    }
    return p.divideScalar(count).applyMatrix4(local)
   });
   for(let j=12;j<=41;j++){
    const a=centres[j].clone().sub(centres[j-6]),b=centres[j+6].clone().sub(centres[j]);
    const label="plait "+(start?"R":"L")+" at row "+j;
    assert.ok(b.y<0,label+" folds upwards");
    assert.ok(b.length()>.016,label+" collapses into the neck");
    assert.ok(a.angleTo(b)<Math.PI/3,label+" has a sharp kink")
   }
  }
 }finally{
  rig.restore();rig.dispose();motion.dispose();collar.dispose();
  mixer.stopAllAction();mixer.uncacheRoot(root)
 }
});
