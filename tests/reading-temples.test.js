"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const T = require("three");
const { createDynamics } = require("../src/reading-dynamics");
const { refineLocks } = require("../src/reading-locks");
const { refinePlaits } = require("../src/reading-plaits");
const file=path.join(__dirname,"../assets/reading08/Roxy_F08.glb");

test("Temple correction skips unrelated head meshes",()=>{
 const group=new T.Group();
 const m=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial());
 m.name="Atlas_Locks";group.add(m);
 const {position,normal}=m.geometry.attributes;
 const rig=createDynamics(group,null,true);
 rig.step(.016);
 assert.equal(m.geometry.attributes.position,position);
 assert.equal(m.geometry.attributes.normal,normal);
 rig.dispose();
});

test("F08 keeps the fringe fixed, feathers both tips, lifts only the low side at the collar and restores on close", {
 skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"
}, async()=>{
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene,animations}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(file)).buffer,"");
 const mixer=new T.AnimationMixer(scene),clip=mixer.clipAction(animations[0]);
 clip.play();clip.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 assert.ok(refineLocks(scene));
 assert.ok(refinePlaits(scene));
 const weave=scene.getObjectByName("Atlas_Weave"),fore=scene.getObjectByName("Atlas_Locks"),head=scene.getObjectByName("head");
 const g=fore.geometry,rest=head.quaternion.clone(),base=weave.geometry.attributes.position;
 const {position,normal,uv}=g.attributes,indices=g.index,pt=new T.Vector3();
 const prev=fore.material.onBeforeCompile;
 for(const reduced of [false,true]){
  const rig=createDynamics(scene,null,reduced);
  assert.equal(g.index,indices);
  assert.equal(g.attributes.uv,uv);
  const swept=[0,0],moved=[0,0];
  for(let i=0;i<position.count;i++){
   const side=position.getX(i)>0?1:0;
   const dz=position.getZ(i)-g.attributes.position.getZ(i);
   if(uv.getX(i)>.5&&uv.getY(i)>.75){
    assert.ok(dz>=0 && dz<.044);
    if(dz>0)moved[side]++;
    if(dz>.02)swept[side]++;
    assert.ok(Math.abs(pt.fromBufferAttribute(g.attributes.normal,i).length()-1)<1e-5);
   }else{
    for(let j=0;j<3;j++){
     assert.equal(position.getComponent(i,j),g.attributes.position.getComponent(i,j));
     assert.equal(normal.getComponent(i,j),g.attributes.normal.getComponent(i,j));
    }
   }
  }
  assert.ok(swept.every(n=>n>100)&&moved.every(n=>n>240));
  for(const [i,side] of [[0,-1],[109,1],[132,0],[192,1],[0,-1]]){
   rig.restore();head.quaternion.copy(rest);
   clip.time=i?Math.sin(i*Math.PI/60)**2:0;
   mixer.update(0);scene.rotation.y=!i?0:i<=180?Math.sin((i-60)*Math.PI/60)*2.4:Math.sin((i-180)*Math.PI/30)*1.5;
   scene.updateMatrixWorld(true);
   const q=head.parent.getWorldQuaternion(new T.Quaternion());
   if(i)head.quaternion.premultiply(new T.Quaternion().setFromEuler(new T.Euler(.158+.159*Math.sin((i-30)*.085),.28*Math.sin(i*.08),0)).multiply(q).premultiply(q.invert()));
   rig.step(1/60);
   if(!reduced){
    const clearance=weave.morphTargetInfluences.slice(4);
    assert.equal(clearance.length,2);
    for(const [k,v] of clearance.entries())assert.ok(k===side?v>.5&&v<=1:v===0);
   }else assert.equal(weave.geometry.morphAttributes.position,undefined);
  }
  rig.dispose();rig.dispose();
  assert.equal(g.attributes.position,position);
  assert.equal(g.attributes.normal,normal);
  assert.equal(weave.geometry.attributes.position,base);
  assert.equal(fore.material.onBeforeCompile,prev);
  assert.equal(g.morphAttributes.position,undefined);
 }
});
