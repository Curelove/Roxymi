"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const T=require("three");
const {fitCollars}=require("../src/reading-shoulder");
const {fitCapeEdges}=require("../src/reading-cape-fit");
const file=path.join(__dirname,"../assets/reading08/Roxy_F08.glb");
const optional={skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"};

async function outfit(){
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene,animations}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(file)).buffer,"");
 const body=scene.getObjectByName("Atlas_Body"),facing=scene.getObjectByName("Atlas_Facings");
 return {scene,body,facing,clip:animations[0]}
}

test("A public book-only stage or a different outfit keeps its own trim",()=>{
 assert.equal(fitCapeEdges(null),false);
 const root=new T.Group(),body=new T.SkinnedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial());
 body.name="Atlas_Body";root.add(body);
 assert.equal(fitCapeEdges(root),false);
 assert.deepEqual(root.children,[body])
});

test("A mismatched front seam leaves both the shoulder weights and the tabs alone",optional,async()=>{
 const {scene,body,facing}=await outfit();
 assert.equal(fitCapeEdges(scene),false);
 assert.ok(fitCollars(scene));
 const {position:p,skinWeight:w}=body.geometry.attributes,edge=facing.geometry.attributes.position;
 edge.setX(407,-.08);
 const before=[p,w,edge].map(attr=>attr.array.slice());
 assert.equal(fitCapeEdges(scene),false);
 [p,w,edge].forEach((attr,i)=>assert.deepEqual(attr.array,before[i]))
});

test("A weighted replacement mantle is not silently rebound",optional,async()=>{
 const {scene,body,facing}=await outfit();
 assert.ok(fitCollars(scene));
 const {position:p,skinWeight:w,skinIndex:j}=body.geometry.attributes;
 w.setZ(6356,.05);
 const attrs=[p,w,j,facing.geometry.attributes.position],copy=attrs.map(a=>a.array.slice());
 assert.equal(fitCapeEdges(scene),false);
 attrs.forEach((a,i)=>assert.deepEqual(a.array,copy[i]));
 assert.equal(body.geometry.getAttribute("capeLining"),undefined)
});

test("Only the coat lining gets the warm underside and the archive lighting survives",optional,async()=>{
 const {scene,body}=await outfit(),mat=body.material;
 mat.customProgramCacheKey=()=>"fabric";
 mat.onBeforeCompile=s=>{s.fragmentShader+=" dusk";};
 assert.ok(fitCollars(scene)&&fitCapeEdges(scene));
 const compile=material=>{
  const s={vertexShader:"#include <project_vertex>",fragmentShader:"#include <color_fragment>"};
  mat.onBeforeCompile.call(material,s);return s
 };
 const shader=compile(mat);
 assert.match(shader.vertexShader,/attribute float capeLining/);
 assert.match(shader.fragmentShader,/mix\(diffuseColor\.rgb/);
 assert.match(shader.fragmentShader,/dusk/);
 assert.notEqual(mat.customProgramCacheKey(),"fabric");
 assert.equal(compile(new T.MeshBasicMaterial()).fragmentShader,"#include <color_fragment> dusk")
});

test("A replacement shirt keeps its own collar and both fastening tabs",optional,async()=>{
 const {scene,body,facing}=await outfit();
 assert.ok(fitCollars(scene));
 const {position:p}=body.geometry.attributes,edge=facing.geometry.attributes.position;
 p.setY(17326,1.25);
 const weave=scene.getObjectByName("Atlas_Weave").geometry.attributes.position;
 const attrs=[p,edge,weave],before=attrs.map(a=>a.array.slice());
 assert.equal(fitCapeEdges(scene),false);
 attrs.forEach((a,i)=>assert.deepEqual(a.array,before[i]));
 assert.equal(body.geometry.getAttribute("capePiece"),undefined)
});

test("Only the strap tips move on the woven atlas, and the dark lining stays off the hair",optional,async()=>{
 const {scene}=await outfit();
 assert.ok(fitCollars(scene));
 const {geometry:g,material:m}=scene.getObjectByName("Atlas_Weave");
 const {position:p,uv}=g.attributes,prior=g.clone();
 m.map=new T.Texture();
 m.onBeforeCompile=s=>{s.fragmentShader+=" dusk";};
 m.customProgramCacheKey=()=>"woven";
 assert.ok(fitCapeEdges(scene));
 let shifted=0;
 for(let i=0;i<p.count;i++){
  const nape=uv.getX(i)>.86&&uv.getY(i)>.77;
  assert.equal(nape,i>=3050&&i<4298,"lining spills out at "+i);
  const a=new T.Vector3().fromBufferAttribute(prior.attributes.position,i);
  const b=new T.Vector3().fromBufferAttribute(p,i);
  if(a.equals(b))continue;
  assert.ok(i>=2128&&i<3050&&a.y>1.229&&Math.abs(a.x)>.009);
  assert.equal(a.y,b.y);
  assert.ok(Math.abs(b.x)>Math.abs(a.x)&&Math.abs(b.x-a.x)<.01001);
  assert.ok(b.z<a.z&&a.z-b.z<.01091);shifted++
 }
 assert.ok(shifted>80);
 for(const key of ["normal","uv","skinIndex","skinWeight"])assert.deepEqual(g.attributes[key].array,prior.attributes[key].array);
 assert.deepEqual(g.index.array,prior.index.array);
 const s={fragmentShader:"#include <color_fragment>"};
 m.onBeforeCompile(s);
 assert.match(s.fragmentShader,/vMapUv/);
 assert.match(s.fragmentShader,/dusk/);
 assert.notEqual(m.customProgramCacheKey(),"woven");
 m.map.dispose();prior.dispose()
});

test("Cream binding returns at the back, plackets reach the lower tab and the cape stays sewn",optional,async()=>{
 const {scene,body,facing}=await outfit();
 const roll=fitCollars(scene);
 const {position:p,color:tint}=roll.geometry.attributes;
 const rim=[0,0];
 for(let i=0;i<p.count;i++){
  if(tint.getY(i)<.53)continue;
  assert.ok(p.getZ(i)<-.102,"cream piping crosses the side turn");
  const side=Number(p.getX(i)<0);
  rim[side]=Math.max(rim[side],Math.abs(p.getX(i)))
 }
 // Test visible width in metres. A long pale tail over the shoulder
 // used to inflate the vertex count while leaving a cut end in profile.
 assert.ok(rim.every(span=>span>.035&&span<.056));
 const meshes=[body.geometry,facing.geometry],before=meshes.map(g=>g.clone());
 assert.equal(fitCapeEdges(scene),true);
 assert.equal(fitCapeEdges(scene),false);
 const vec=()=>new T.Vector3(),a=vec(),b=vec();
 let tabs=0,front=0,arms=0,tips=0,drape=0,lining=0,freePanel=0,tuck=0,inside=0,shirt=0;
 for(const [n,g] of meshes.entries()){
  const old=before[n],{position:base,skinWeight:weights}=old.attributes;
  const {position:now,skinWeight:w,skinIndex:j}=g.attributes;
  for(const key of ["normal","uv"])assert.deepEqual(g.attributes[key].array,old.attributes[key].array);
  assert.deepEqual(g.index.array,old.index.array);
  const joins=new Map();
  for(let i=0;i<now.count;i++){
   a.fromBufferAttribute(base,i);b.fromBufferAttribute(now,i);
   const key=a.toArray().join(","),point=b.toArray().join(",");
   if(joins.has(key))assert.equal(joins.get(key),point,"UV seam "+i);
   else joins.set(key,point);
   const mantle=!n&&i>=4799&&i<=8380&&a.x<-.060&&a.y>.876;
   const rear=!n&&i>=8381&&i<=10595&&a.x<-.045&&a.z<-.039&&a.y<1.312;
   if(!n&&g.attributes.capeLining.getX(i)){
    assert.ok(i>=8381&&i<=12983&&Math.abs(a.x)>.054&&a.z<-.036&&a.y<1.27);
    assert.ok(g.attributes.normal.getY(i)<-.045);
    lining++
   }
   if(!n){
    const piece=(i>=8381&&i<=12983)?1:(i>=16668&&i<=17325)?2:
      (i>=13322&&i<=13838||i>=17326&&i<=17709)?3:0;
    assert.equal(g.attributes.capePiece.getX(i),piece)
   }
   if(!a.equals(b)){
    if(n){
     assert.ok((i>=228&&i<240)||(i>=396&&i<408));
     assert.ok(b.y>1.295&&b.y<1.299&&b.z>.103&&b.z<.117);
     tips++
    }else if(i>=4103&&i<4799){
     const upper=i>=4451,insideTab=(upper?i<4571:i<4223)&&old.attributes.normal.getZ(i)<0;
     assert.equal(b.x,a.x);
     const dy=b.y-a.y;
     assert.ok(dy>-.00221&&dy<.00161);
     if(Math.abs(a.x)<.016)assert.ok(dy<-.0017);
     if(Math.abs(a.x)>.051)assert.ok(dy>.0009);
     const backing=b.z-a.z-(upper ? .0095 : 0);
     if(insideTab)assert.ok(backing>0&&backing<.00921);
     else assert.ok(Math.abs(backing)<1e-7);
     tabs++
    }else if(i>=8381&&i<=12983&&Math.abs(a.x)<.165){
     assert.equal(b.x,a.x);assert.equal(b.z,a.z);
     assert.ok(a.z>-.082&&a.y>1.318&&b.y>1.318&&b.y<a.y&&a.y-b.y<.063);tuck++
    }else if(i>=16668&&i<=17325){
     assert.equal(b.x,a.x);assert.equal(b.z,a.z);
     assert.ok(a.y-b.y>.036&&a.y-b.y<.065);inside++
    }else if(i>=17326&&i<=17709){
     assert.equal(b.x,a.x);assert.equal(b.y,a.y);
     assert.ok(a.y<1.302&&b.z<a.z&&a.z-b.z<.00651);shirt++
    }else if(mantle){
     assert.equal(b.x,a.x);assert.equal(b.y,a.y);
     assert.ok(b.z<a.z&&a.z-b.z<.013);drape++
    }else if(i>=4799&&i<=8380&&a.x>.084&&a.y>.825){
     assert.equal(b.y,a.y);
     assert.ok(b.x<=a.x&&a.x-b.x<=.019001&&b.z-a.z>=-.026001&&b.z-a.z<=.012001);
     if(a.y<1.136)assert.equal(b.x,a.x);
     if(a.y>1.204)assert.ok(b.z>=a.z);
     freePanel++
    }else{
     assert.ok(i>=8381&&i<=12983&&Math.abs(a.x)>.165&&a.z>.027&&a.distanceTo(b)<.008);
     assert.equal(a.x,b.x);assert.ok(b.y<=a.y&&b.z<=a.z);front++
    }
   }
   for(let k=0;k<4;k++){
    const id=old.attributes.skinIndex.getComponent(i,k);
    if(id===j.getComponent(i,k))continue;
    assert.ok((mantle||rear)&&k===2&&weights.getZ(i)===0&&w.getZ(i)>0);
    assert.equal(body.skeleton.bones[j.getZ(i)].name,"hips")
   }
   if([0,1,2,3].every(k=>weights.getComponent(i,k)===w.getComponent(i,k)))continue;
   assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)-1)<1e-6&&w.getW(i)===0);
   assert.ok(w.getX(i)>=0&&w.getY(i)>=0&&w.getZ(i)>=0);
   if(mantle||rear){
    if(w.getZ(i))assert.equal(body.skeleton.bones[j.getZ(i)].name,"hips");
    assert.ok(w.getZ(i)<=(mantle ? .801 : .601));
    if(mantle||Math.abs(a.x)<=.221)continue
   }
   assert.ok(!n&&i>=8381&&i<=12983&&Math.abs(a.x)>.221);
   const arm=body.skeleton.bones[j.getX(i)].name==="upperChest"?1:0;
   assert.equal(body.skeleton.bones[j.getComponent(i,arm)].name,a.x>0?"upper_armL":"upper_armR");
   const release=weights.getComponent(i,arm)-w.getComponent(i,arm)/(1-w.getZ(i));
   if(a.x>0&&a.z>.024&&b.y<1.338){
    // The front lining may gain a small share to move with the outside.
    assert.ok(release>=-.006&&release<.066)
   }else{
    const max=a.z>=0 ? .052 : a.x<0 ? .15 : .191;
    assert.ok(release>=-1e-6&&release<max)
   }
   arms++
  }
 }
 assert.equal(tips,24);assert.equal(tabs,696);
 assert.ok(tuck>1100&&inside===658&&shirt>220);
 assert.ok(front>400&&arms>700&&drape>300&&lining>50&&freePanel>300)
});

// Narrow-phase check on posed skin triangles. Shared edge endpoints
// and the intentional sewn overlap under the back collar are excluded.
function surface(mesh,select){
 const {index,attributes}=mesh.geometry,vertices=new Map(),faces=[];
 for(let i=0;i<index.count;i+=3){
  const ids=[0,1,2].map(k=>index.getX(i+k));
  const layer=select(ids,attributes);
  if(!layer)continue;
  const points=ids.map(j=>{
   if(!vertices.has(j))vertices.set(j,new T.Vector3());
   return vertices.get(j)
  });
  faces.push({points,box:new T.Box3(),layer,id:i/3})
 }
 assert.ok(faces.length>500);
 return ()=>{
  for(const [i,v] of vertices)mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
  for(const f of faces)f.box.setFromPoints(f.points);
  return faces
 }
}
function checkLayers(faces,label,betweenOnly=false){
 const ray=new T.Ray(),hit=new T.Vector3();
 function crosses(a,b){
  for(let i=0;i<3;i++){
   ray.origin.copy(a[i]);
   const span=ray.direction.subVectors(a[(i+1)%3],a[i]).length();
   ray.direction.normalize();
   if(ray.intersectTriangle(...b,false,hit)){
    const d=ray.origin.distanceTo(hit);
    if(d>1e-6&&d<span-1e-6)return true
   }
  }
  return false
 }
 faces.sort((a,b)=>a.box.min.x-b.box.min.x);
 for(let i=0;i<faces.length;i++){
  const a=faces[i];
  for(let j=i+1;j<faces.length;j++){
   const b=faces[j];
   if(b.box.min.x>a.box.max.x)break;
   if(!b.box.intersectsBox(a.box))continue;
   if(a.layer===b.layer&&(betweenOnly||a.layer==="sleeve"))continue;
   if((a.layer==="lining"&&b.layer==="mantle")||(a.layer==="mantle"&&b.layer==="lining"))continue;
   assert.ok(!crosses(a.points,b.points)&&!crosses(b.points,a.points),
    label+" "+a.layer+" "+a.id+" / "+b.layer+" "+b.id)
  }
 }
}
test("Short cape corners stay outside each other as the arms rise and lower",optional,async()=>{
 const {scene,body,clip}=await outfit();
 assert.ok(fitCollars(scene)&&fitCapeEdges(scene));
 const cape=surface(body,(ids,{position:p})=>ids.some(j=>j>=8381&&j<=12983&&Math.abs(p.getX(j))>.165&&p.getY(j)<1.35));
 const mixer=new T.AnimationMixer(scene),act=mixer.clipAction(clip);
 act.play();act.paused=true;
 for(const t of [0,.12,.24,.28,.35,.55,.8,1,.45,.18,0]){
  act.time=t;mixer.update(0);scene.updateMatrixWorld(true);
  checkLayers(cape(),"folded hem at "+t)
 }
});

test("The staff sleeve clears both layers and the long mantle stays under the outer hem",optional,async()=>{
 const {scene,body,clip}=await outfit(),shirt=scene.getObjectByName("Atlas_Cloth");
 const mixer=new T.AnimationMixer(scene),act=mixer.clipAction(clip);
 act.play();act.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 assert.ok(fitCollars(scene)&&fitCapeEdges(scene));
 const {createWaterPose}=require("../src/reading-water-pose");
 const rig=createWaterPose(scene);
 const cape=surface(body,([a,b,c],{position:p,normal:n})=>{
  if(p.getX(a)>=-.115)return;
  if(a>=4799&&a<=8380&&p.getY(a)>.85)return "mantle";
  // Inner seam allowance can overlap under the outer, backward-facing cloth.
  if(a>=8381&&a<=12983)return (n.getZ(a)+n.getZ(b)+n.getZ(c))/3<-.13?"outer":"lining"
 });
 const sleeve=surface(shirt,([a],{skinIndex:j})=>shirt.skeleton.bones[j.getX(a)].name.endsWith("_armR")&&"sleeve");
 for(const kind of ["read","sleep","stretch"])for(const t of [.4,.8,1]){
  const pose={read:0,sleep:0,stretch:0,reach:0,sigh:0,[kind]:t};
  rig.restore();rig.pose(0,0,pose);scene.updateMatrixWorld(true);
  checkLayers(cape().concat(sleeve()),kind+" "+t)
 }
 for(const t of [.082,.16,.31,.46,.58,.75,.86]){
  for(const params of [[0,t,null],[t,0,null],[0,0,null,t]]){
   rig.restore();rig.pose(...params);scene.updateMatrixWorld(true);
   checkLayers(cape().concat(sleeve()),"staff change "+params)
  }
 }
 rig.restore();rig.dispose()
});

test("A bent reading arm lifts the left shoulder, the cuff stays clear and the hem comes back down",optional,async()=>{
 const {scene,body,clip}=await outfit(),shirt=scene.getObjectByName("Atlas_Cloth");
 const mixer=new T.AnimationMixer(scene),act=mixer.clipAction(clip);
 act.play();act.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 assert.ok(fitCollars(scene)&&fitCapeEdges(scene));
 const {releaseAt}=require("../src/reading-sheet");
 const standing=require("../src/reading-collar").bindCollar(scene,false);
 const motion=require("../src/reading-dynamics").createDynamics(scene,null);
 const rig=require("../src/reading-water-pose").createWaterPose(scene);
 const cape=surface(body,([a,b,c],{position:p,normal:n})=>{
  if(p.getX(a)<=.117)return;
  if(a>=4799&&a<=8380&&p.getY(a)>.71)return "mantle";
  if(a>=8381&&a<=12983)return (n.getZ(a)+n.getZ(b)+n.getZ(c))/3<-.13?"outer":"lining"
 });
 const sleeve=surface(shirt,([a],{skinIndex:j})=>shirt.skeleton.bones[j.getX(a)].name.endsWith("_armL")&&"sleeve");
 const cuff=scene.getObjectByName("Atlas_Detail");
 const band=surface(cuff,([a],{skinIndex:j})=>cuff.skeleton.bones[j.getX(a)].name==="lower_armL"&&"sleeve");
 const paper=new T.Group();paper.scale.setScalar(.6578);
 function check(pose){
  rig.restore();motion.restore();
  rig.pose(0,0,{sigh:0,stretch:0,sleep:0,...pose},0,paper);
  motion.step(1/60);standing.step(1/60);
  checkLayers(cape().concat(sleeve(),band()),JSON.stringify(pose))
 }
 try{
  for(const direction of [1,-1]){
   if(direction===1){
    paper.position.set(.339414,1.337,.296806);paper.quaternion.set(-.084907,-.877470,-.200891,.427178).normalize()
   }else {
    paper.position.set(.363889,1.337,.343817);paper.quaternion.set(.065598,.901709,.183123,-.386115).normalize()
   }
   for(const stroke of [-.06,.18,.254,.347,releaseAt(direction),.367,.422,.447,.552,.63,.79,1]){
    const reach=1-T.MathUtils.smoothstep(stroke,.46,1.25);
    const u=T.MathUtils.smoothstep(stroke-releaseAt(direction),0,.15);
    check({read:1,reach,press:reach*(1-u),stroke,direction})
   }
  }
  for(const sleep of [.5,.82,1])check({read:0,sleep});
  check({read:0,sleep:1,sigh:1});
  check({read:0,sleep:0});
  assert.equal(body.morphTargetInfluences[3],0)
 }finally{
  rig.restore();rig.dispose();motion.dispose();standing.dispose();
  mixer.stopAllAction();mixer.uncacheRoot(scene)
 }
 assert.equal(body.geometry.morphAttributes.position,undefined);
 assert.equal(shirt.geometry.morphAttributes.position,undefined)
});

test("Both hems keep the lining inside through the strongest part of a spell",optional,async()=>{
 const {scene,body,clip}=await outfit();
 const mixer=new T.AnimationMixer(scene),act=mixer.clipAction(clip);
 act.play();act.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 assert.ok(fitCollars(scene)&&fitCapeEdges(scene));
 const rig=require("../src/reading-water-pose").createWaterPose(scene);
 const motion=require("../src/reading-dynamics").createDynamics(scene,null);
 const acting=require("../src/reading-performance").createPerformance(false,()=>.5);
 acting.bind(scene);
 const cape=surface(body,([i],{position:p})=>i>=8381&&i<=12983&&p.getX(i)>.165&&"cape");
 const idle={read:0,sleep:0,sigh:0,turn:0,stretch:0,reach:0};
 let samples=0;
 try{
  acting.request(2);
  for(let i=1;i<60;i++){
   const time=acting.advance(1/30);
   motion.restore();rig.restore();acting.restore();act.time=time;mixer.update(0);scene.updateMatrixWorld(true);
   acting.tick(1/30,0,0,0,false,null,idle,false);
   rig.pose(0,acting.phase,idle);
   scene.updateMatrixWorld(true);motion.step(1/30);
   if(i>=39&&i<=54){checkLayers(cape(),"lining at frame "+i);samples++}
  }
  assert.equal(samples,16)
 }finally{
  rig.restore();motion.dispose();acting.dispose();rig.dispose();mixer.stopAllAction();mixer.uncacheRoot(scene)
 }
});

test("A rapid drag while reading carries the left braid outside the turning mantle",optional,async()=>{
 const {scene,body,clip}=await outfit();
 const mixer=new T.AnimationMixer(scene),act=mixer.clipAction(clip);
 act.play();act.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 assert.ok(fitCollars(scene)&&fitCapeEdges(scene));
 assert.ok(require("../src/reading-locks").refineLocks(scene));
 assert.ok(require("../src/reading-plaits").refinePlaits(scene));
 const cloth=surface(body,([i],{position:p})=>
  i>=4799&&i<8381&&p.getX(i)>.04&&p.getY(i)>.61&&"mantle");
 const hair=scene.getObjectByName("Atlas_Weave");
 const braid=surface(hair,([i],{skinIndex:j})=>
  hair.skeleton.bones[j.getX(i)].name.startsWith("braid")&&"braid");
 const rig=require("../src/reading-water-pose").createWaterPose(scene);
 const motion=require("../src/reading-dynamics").createDynamics(scene,null);
 const idle={read:1,reach:0,sigh:0,sleep:0,stretch:0};
 const dt=1/60;
 let angle=0,samples=0;
 try{
  for(let i=-30;i<=36;i++){
   motion.restore();rig.restore();
   const time=i*dt;
   angle+=(3.64*T.MathUtils.clamp(time/.35,0,1)-angle)*(1-Math.exp(-dt*6));
   idle.read=1-T.MathUtils.smoothstep(time,.22,.65);
   scene.rotation.y=angle-.115+idle.read*(.31-.72*Math.sin(angle));
   rig.pose(0,0,idle);
   scene.updateMatrixWorld(true);motion.step(dt);
   if(i<0)continue;
   checkLayers(cloth().concat(braid()),"braid against long cape at "+time,true);
   samples++
  }
  assert.equal(samples,37)
 }finally{
  motion.dispose();rig.restore();rig.dispose();mixer.stopAllAction();mixer.uncacheRoot(scene)
 }
});

test("The lowered hand clears the long drape through the entry and exit of a reading pose",optional,async()=>{
 const {scene,body,clip}=await outfit(),hands=scene.getObjectByName("Atlas_Hands");
 const mixer=new T.AnimationMixer(scene),act=mixer.clipAction(clip);
 act.play();act.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 assert.ok(fitCollars(scene)&&fitCapeEdges(scene));
 const rig=require("../src/reading-water-pose").createWaterPose(scene);
 const drape=surface(body,([i],{position:p})=>i>=4799&&i<8381&&p.getX(i)>.12&&p.getY(i)>.7&&p.getY(i)<1.09&&"mantle");
 const hand=surface(hands,([i],{skinIndex:j})=>{
  const joint=hands.skeleton.bones[j.getX(i)].name;
  return joint.endsWith("L")&&!joint.startsWith("lower_arm")&&"sleeve"
 });
 try{
  for(let i=3;i<=19;i++){
   const read=i/20;
   rig.restore();rig.pose(0,0,{read,reach:0,sleep:0,sigh:0,stretch:0});
   scene.updateMatrixWorld(true);
   checkLayers(drape().concat(hand()),"hand against back panel at "+read)
  }
 }finally{
  rig.restore();rig.dispose();mixer.stopAllAction();mixer.uncacheRoot(scene)
 }
});
