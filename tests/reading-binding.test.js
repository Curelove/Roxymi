"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const T=require("three");
const {createBinding}=require("../src/reading-binding.js");
const vec=(...a)=>new T.Vector3(...a);

function folio(){
 const book=new T.Group(), wings=[new T.Group(),new T.Group()];
 book.add(...wings);
 for(const wing of wings){
  // Board, gilding, paper block, cover graphics, inner-page graphics.
  for(let i=0;i<5;i++)wing.add(new T.Object3D())
 }
 const palette={};
 for(const key of ["blue","gold","vellum"])palette[key]=new T.MeshStandardMaterial();
 const update=createBinding(book,wings,palette);
 return {wings,spine:book.getObjectByName("FolioSpine"),mark:book.getObjectByName("FolioRibbon"),
  step(t){update(t);book.updateMatrixWorld(true)}}
}

test("Folio closes about the printed edges, without one block cutting through the other",()=>{
 const f=folio();
 for(let i=0;i<=256;i++){
  const t=1-Math.abs(128-i)/128;
  f.step(t);
  for(const [side,wing] of [[-1,f.wings[0]],[1,f.wings[1]]]){
   const hinge=vec(side*.001,0,.012).applyMatrix4(wing.matrixWorld);
   assert.ok(Math.abs(hinge.x-side*.00015)<1e-9&&Math.abs(hinge.z-.012)<1e-9);
   for(const x of [.001,.158,.171])for(const z of [-.0234,.0115,.012]){
    const point=vec(side*x,0,z).applyMatrix4(wing.matrixWorld);
    assert.ok(side*point.x>0);
    if(t===1&&z===.012)assert.ok(Math.abs(point.x-hinge.x)<1e-9)
   }
   assert.equal(wing.children[2].visible,true);
   assert.equal(wing.children[4].visible,t<.999)
  }
 }
 assert.equal(f.wings[0].rotation.y,.19)
});

test("Curved spine is capped, joins both boards and reuses its buffers on reversal",()=>{
 const f=folio(),g=f.spine.geometry,position=g.getAttribute("position"),normal=g.getAttribute("normal");
 for(const t of [0,.33,.77,1,.5,0]){
  f.step(t);
  assert.equal(g.getAttribute("position"),position);
  assert.equal(g.getAttribute("normal"),normal);
  const version=position.version;
  f.step(t);assert.equal(position.version,version);
  // Merge duplicated vertices at crease normals before checking paired,
  // oppositely wound edges. This catches missing head/tail and side caps.
  const vertices=Array.from({length:position.count},(_,i)=>vec().fromBufferAttribute(position,i));
  const keys=vertices.map(v=>v.toArray().join("/")),arcs=new Map();
  for(let i=0;i<g.index.count;i+=3){
   const [a,b,c]=g.index.array.subarray(i,i+3);
   assert.ok(new T.Triangle(vertices[a],vertices[b],vertices[c]).getArea()>0);
   for(const [start,end] of [[a,b],[b,c],[c,a]]){
    const key=keys[start]+">"+keys[end];
    assert.ok(!arcs.has(key));
    arcs.set(key,keys[end]+">"+keys[start])
   }
  }
  for(const reverse of arcs.values())assert.ok(arcs.has(reverse));
  assert.ok(vertices.every(v=>g.boundingSphere.containsPoint(v)));
  for(const [side,wing] of [[-1,f.wings[0]],[1,f.wings[1]]]){
   for(const [z,h] of [[.012,.109],[-.01,.1145],[-.015,.116],[-.0234,.1153]]){
    for(const y of [h,-h]){
     const edge=vec(side*.001,y,z).applyMatrix4(wing.matrixWorld);
     assert.ok(vertices.some(v=>edge.distanceToSquared(v)<1e-15))
    }
   }
  }
  for(const x of [-.003,0,.003])for(const y of [-.114,0,.114]){
   const ray=new T.Raycaster(vec(x,y,-1),vec(0,0,1));
   assert.ok(ray.intersectObject(f.spine).length)
  }
  for(const s of [-1,1]){
   const ray=new T.Raycaster(vec(0,s,0),vec(0,-s,0));
   assert.ok(ray.intersectObject(f.spine).length)
  }
 }
});

test("Ribbon stays stitched to the right paper edge and never protrudes through a cover",()=>{
 const f=folio(),p=f.mark.geometry.getAttribute("position");
 const triangles=f.mark.geometry.index;
 for(let i=0;i<triangles.count;i+=3){
  const [a,b,c]=Array.from(triangles.array.subarray(i,i+3),j=>vec().fromBufferAttribute(p,j));
  assert.ok(new T.Triangle(a,b,c).getNormal(vec()).z>0,"No triangle folds back over the notch")
 }
 for(let i=0;i<=256;i++){
  f.step(i/256);
  let stitches=0;
  const inverse=f.wings[1].matrixWorld.clone().invert();
  for(let k=0;k<p.count;k++){
   const point=vec().fromBufferAttribute(p,k).applyMatrix4(f.mark.matrixWorld);
   // The other board is entirely on the far side of the binding.
   assert.ok(point.x>0);
   point.applyMatrix4(inverse);
   assert.ok(point.x>.001&&point.x<.158&&Math.abs(point.z)<.0115);
   assert.ok(point.y<=-.109+1e-8);
   if(Math.abs(point.y+.109)<1e-8)stitches++
  }
  assert.ok(stitches>=2)
 }
});
