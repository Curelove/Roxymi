"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const T=require("three");
const {fitShoulderCollar,fitCollars}=require("../src/reading-shoulder");
const file=path.join(__dirname,"../assets/reading08/Roxy_F08.glb");

async function loadF08(){
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 return loader.parseAsync(Uint8Array.from(fs.readFileSync(file)).buffer,"");
}

test("A book-only room or a different outfit never gets an F08 collar",()=>{
 assert.equal(fitShoulderCollar(null),null);
 assert.equal(fitCollars(null),null);
 const root=new T.Group(),body=new T.SkinnedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial());
 body.name="Atlas_Body";root.add(body);
 assert.equal(fitShoulderCollar(root),null);
 assert.deepEqual(root.children,[body]);
});

test("F08 shoulders share the rig, return under the hem and stay closed in motion",{
 skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"
}, async()=>{
 const {scene,animations}=await loadF08();
 const body=scene.getObjectByName("Atlas_Body"),base=body.geometry;
 const before=base.attributes.position.array.slice(),joints=base.attributes.skinWeight.array.slice();
 const collar=fitShoulderCollar(scene);
 assert.ok(collar?.isSkinnedMesh);
 assert.equal(collar.skeleton,body.skeleton);
 assert.ok(collar.bindMatrix.equals(body.bindMatrix));
 assert.equal(collar.material.onBeforeCompile,body.material.onBeforeCompile);
 assert.equal(fitShoulderCollar(scene),null);
 const g=collar.geometry,{position:p,skinIndex:b,skinWeight:w,color:c}=g.attributes;
 const edges=new Map(),idx=g.index.array;
 const bends=[0,0],vec=()=>new T.Vector3(),points=[];
 for(let i=0;i<p.count;i++){
  points.push(vec());
  assert.ok([p.getX(i),p.getY(i),p.getZ(i),c.getX(i),c.getY(i),c.getZ(i)].every(Number.isFinite));
  assert.ok(Math.abs(w.getX(i)+w.getY(i)-1)<1e-6);
  assert.ok(w.getY(i)>=0&&w.getY(i)<.25);
  assert.equal(collar.skeleton.bones[b.getX(i)].name,'upperChest');
  if(w.getY(i)>0){
   const side=Number(p.getX(i)<0);
   assert.equal(collar.skeleton.bones[b.getY(i)].name,side?'upper_armR':'upper_armL');
   bends[side]=Math.max(bends[side],w.getY(i))
  }
 }
 assert.ok(bends.every(k=>k>.1));
 assert.ok(idx.length/3<3500);
 for(let i=0;i<idx.length;i+=3){
  for(let j=0;j<3;j++){
   const u=idx[i+j],v=idx[i+(j+1)%3];
   assert.ok(v!==u&&v<p.count);
   const key=Math.min(u,v)*p.count+Math.max(u,v);
   const edge=edges.get(key)||{uses:0,sign:0};
   edge.uses++;edge.sign+=u<v?1:-1;
   edges.set(key,edge)
  }
 }
 for(const edge of edges.values())assert.ok(edge.uses===2&&edge.sign===0,"open or reversed binding");
 assert.equal(p.count-edges.size+idx.length/3,2);
 const mixer=new T.AnimationMixer(scene),act=mixer.clipAction(animations[0]);
 act.play();act.paused=true;
 const a=vec(),d=vec(),span=new T.Box3();
 for(const frame of [0,.125,.25,.5,.75,.875,1]){
  act.time=frame;mixer.update(0);scene.updateMatrixWorld(true);span.makeEmpty();
  points.forEach((q,i)=>span.expandByPoint(collar.getVertexPosition(i,q)));
  assert.ok(span.max.x>.15&&span.min.x<-.15);
  assert.ok(span.min.y>1.29&&span.max.y<1.43);
  for(let j=0;j<idx.length;j+=3){
   const start=points[idx[j]];
   a.subVectors(points[idx[j+1]],start);d.subVectors(points[idx[j+2]],start);
   assert.ok(a.cross(d).lengthSq()>1e-24,"collapsed seam at "+frame+" in triangle "+j/3)
  }
 }
 assert.deepEqual(base.attributes.position.array,before);
 assert.deepEqual(base.attributes.skinWeight.array,joints);
});

test("Standing collar meets at both temples without moving the front shirt or opening UV seams",{
 skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"
},async()=>{
 const {scene}=await loadF08();
 const meshes=["Atlas_Body","Atlas_Facings"].map(name=>scene.getObjectByName(name).geometry);
 const originals=meshes.map(g=>g.clone());
 const first=fitCollars(scene);
 assert.equal(first?.name,"F08_ShoulderCollar");
 assert.equal(fitCollars(scene),null);
 const p=meshes[0].attributes.position,r=meshes[1].attributes.position;
 assert.ok(p.getY(11586)<1.407&&p.getY(9380)<1.395);
 assert.ok(Math.abs(r.getY(384)-r.getY(552))<.0001);
 assert.ok(Math.abs(r.getY(387)-r.getY(561))<.0003);
 const v=()=>new T.Vector3(),a=v(),b=v(),c=v(),m=v(),n=v();
 function normal(dst,attr,i,j,k){
  a.fromBufferAttribute(attr,i);b.fromBufferAttribute(attr,j);c.fromBufferAttribute(attr,k);
  return dst.crossVectors(b.sub(a),c.sub(a))
 }
 meshes.forEach((g,k)=>{
  const initial=originals[k],now=g.attributes.position,base=initial.attributes.position;
  const idx=g.index.array,joins=new Map();
  assert.deepEqual(idx,initial.index.array);
  for(const key of ["skinIndex","skinWeight","uv","normal"]){
   assert.deepEqual(g.attributes[key].array,initial.attributes[key].array)
  }
  let changed=0;
  for(let i=0;i<now.count;i++){
   const key=a.fromBufferAttribute(base,i).toArray().join(",");
   const cur=b.fromBufferAttribute(now,i).toArray().join(",");
   if(joins.has(key))assert.equal(joins.get(key),cur,"split UV seam at vertex "+i);
   else joins.set(key,cur);
   if(key===cur)continue;
   changed++;
   if(!k){
    assert.equal(a.x,b.x);assert.equal(a.z,b.z);
    assert.ok(a.y>b.y&&a.y-b.y<.018&&a.z<.022&&Math.abs(a.x)>.041);
    assert.ok((i>=8381&&i<=12983)||(i>=16668&&i<=17325))
   }else{
    assert.ok(a.distanceTo(b)<.007&&a.y>1.394)
   }
  }
  assert.equal(changed,k?32:206);
  for(let t=0;t<idx.length;t+=3){
   const i=idx[t],j=idx[t+1],l=idx[t+2];
   normal(m,base,i,j,l);normal(n,now,i,j,l);
   assert.ok(n.length()>.3*m.length()&&n.length()<1.7*m.length(),"flattened or stretched face "+t/3);
   assert.ok(n.normalize().dot(m.normalize())>.75,"reversed or steep face "+t/3)
  }
 })
});

test("A similar outfit with a different facing keeps its own collar and lining",{
 skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"
},async()=>{
 const {scene}=await loadF08();
 const body=scene.getObjectByName("Atlas_Body").geometry.attributes.position;
 const facing=scene.getObjectByName("Atlas_Facings").geometry.attributes.position;
 facing.setZ(561,.013);
 const a=body.array.slice(),b=facing.array.slice();
 assert.ok(fitCollars(scene));
 assert.deepEqual(body.array,a);assert.deepEqual(facing.array,b)
});

// Check actual skinned triangles on the way into and out of a bowed turn.
// A static back view can hide an intersection behind the outer braid.
test("The nape stays outside the short collar as the head dips during a turn",{
 skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"
},async()=>{
 const {scene,animations}=await loadF08();
 const {refineLocks,isGatheredHair}=require("../src/reading-locks");
 const {refinePlaits}=require("../src/reading-plaits");
 const {createDynamics}=require("../src/reading-dynamics");
 const {insetMantleEdge}=require("../src/reading-mantle");
 const mixer=new T.AnimationMixer(scene),clip=mixer.clipAction(animations[0]);
 clip.play();clip.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 assert.ok(insetMantleEdge(scene));
 const collar=fitCollars(scene);
 assert.ok(collar&&refineLocks(scene)&&refinePlaits(scene));
 const hair=scene.getObjectByName("Atlas_Weave"),uv=hair.geometry.attributes.uv;
 const original=hair.geometry.attributes.position;
 const dynamics=createDynamics(scene,null),head=scene.getObjectByName("head");
 const rest=head.quaternion.clone(),turn=new T.Quaternion(),d=new T.Quaternion();
 const inverse=new T.Matrix4(),ray=new T.Ray(),hit=new T.Vector3();
 function triangles(mesh,accept){
  const {index}=mesh.geometry,out=[],points=new Map();
  const vertex=i=>{
   if(!points.has(i))points.set(i,new T.Vector3());
   return points.get(i)
  };
  for(let k=0;k<index.count;k+=3){
   if(accept(index.getX(k))){
    const pts=[0,1,2].map(i=>vertex(index.getX(k+i)));
    out.push({pts,box:new T.Box3()})
   }
  }
  return ()=>{
   for(const [i,p] of points)mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
   for(const t of out)t.box.setFromPoints(t.pts);
   return out
  }
 }
 const hem=triangles(collar,()=>true);
 const locks=triangles(hair,i=>isGatheredHair(uv.getX(i),uv.getY(i)));
 function crosses(a,b){
  for(let j=0;j<3;j++){
   ray.origin.copy(a[j]);
   const length=ray.direction.subVectors(a[(j+1)%3],a[j]).length();
   ray.direction.normalize();
   if(ray.intersectTriangle(...b,false,hit)&&ray.origin.distanceTo(hit)<length-1e-6)return true
  }
  return false
 }
 const check=new Set([0,16,30,58,61,66,73,90]);
 for(let i=0;i<=90;i++){
  dynamics.restore();head.quaternion.copy(rest);
  const t=i*Math.PI/90;
  clip.time=.5-.5*Math.cos(2*t);mixer.update(0);rest.copy(head.quaternion);
  scene.rotation.y=Math.PI*Math.sin(2*t);scene.updateMatrixWorld(true);
  head.parent.getWorldQuaternion(turn);
  d.setFromEuler(new T.Euler(.23*Math.sin(t),.30*Math.sin(4*t),0));
  head.quaternion.premultiply(d.multiply(turn).premultiply(turn.invert()));
  dynamics.step(1/60);
  if(!check.has(i))continue;
  inverse.copy(scene.matrixWorld).invert();
  const seam=hem(),region=new T.Box3();
  for(const f of seam)region.union(f.box);
  let nearby=0;
  for(const a of locks()){
   if(!region.intersectsBox(a.box))continue;
   nearby++;
   for(const b of seam){
    if(!b.box.intersectsBox(a.box))continue;
    assert.ok(!crosses(a.pts,b.pts)&&!crosses(b.pts,a.pts),"hair cuts through collar at sample "+i)
   }
  }
  assert.ok(region.max.y>1.34&&region.min.z<-.08&&nearby>0)
 }
 dynamics.dispose();
 assert.equal(hair.geometry.attributes.position,original)
});
