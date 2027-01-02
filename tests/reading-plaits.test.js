"use strict";
const assert=require("node:assert/strict"),test=require("node:test");
const fs=require("node:fs"),path=require("node:path"),T=require("three");
const {refineLocks,isGatheredHair}=require("../src/reading-locks");
const {refinePlaits,hairRows}=require("../src/reading-plaits");
const {createDynamics}=require("../src/reading-dynamics");
const {installHair}=require("../src/reading-hair");
const file=path.join(__dirname,"../assets/reading08/Roxy_F08.glb");

test("F08 has two shaped plaits, continuous skin and light guides, intact shared atlas",{
 skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"
},async()=>{
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"noTextures",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(file)).buffer,"");
 const {insetMantleEdge}=require("../src/reading-mantle");
 const body=scene.getObjectByName("Atlas_Body").geometry;
 const source=body.clone(),coat=body.attributes.uv,ids=body.index.array;
 assert.ok(insetMantleEdge(scene));
 assert.equal(insetMantleEdge(scene),false);
 for(const [name,attr] of Object.entries(body.attributes))
  if(name!=="uv")assert.deepEqual(attr.array,source.attributes[name].array);
 const changed=new Set();
 for(let i=0;i<coat.count;i++){
  assert.equal(coat.getY(i),source.attributes.uv.getY(i));
  if(coat.getX(i)===source.attributes.uv.getX(i))continue;
  changed.add(i);
  assert.ok(Math.abs(coat.getX(i)*4096-1735)<1);
  assert.ok(coat.getY(i)*4096>382&&coat.getY(i)*4096<454)
 }
 assert.equal(changed.size,12);
 function area(attr,i,j,k){
  return (attr.getX(j)-attr.getX(i))*(attr.getY(k)-attr.getY(i))-
    (attr.getY(j)-attr.getY(i))*(attr.getX(k)-attr.getX(i))
 }
 for(let n=0;n<ids.length;n+=3){
  const i=ids[n],j=ids[n+1],k=ids[n+2];
  if(changed.has(i)||changed.has(j)||changed.has(k))
   assert.ok(area(coat,i,j,k)*area(source.attributes.uv,i,j,k)>0,"reversed or degenerate mantle UV")
 }
 const mesh=scene.getObjectByName("Atlas_Weave"),g=mesh.geometry;
 assert.equal(refinePlaits(scene),false);
 assert.ok(refineLocks(scene));
 const orig=g.clone(),old=orig.attributes;
 assert.ok(refinePlaits(scene));assert.ok(!refinePlaits(scene));
 const {position,uv,normal,skinIndex,skinWeight}=g.attributes;
 const paths=hairRows(g);
 assert.equal(position.count,old.position.count+(6*57+10*12)*9);
 for(let i=0;i<position.count;i++){
  const n=Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i));
  assert.ok(Math.abs(n-1)<.0001);
  const weights=Array.from({length:4},(_,k)=>skinWeight.getComponent(i,k));
  assert.ok(weights.every((w,k)=>w>=0&&w<=1&&skinIndex.getComponent(i,k)<mesh.skeleton.bones.length));
  assert.ok(Math.abs(weights.reduce((sum,v)=>sum+v,0)-1)<1e-5);
  if(i>=old.position.count)continue;
  const same=isGatheredHair(uv.getX(i),uv.getY(i))?["uv","skinIndex","skinWeight"]:Object.keys(old);
  for(const name of same)for(let j=0;j<old[name].itemSize;j++)
   assert.equal(g.attributes[name].getComponent(i,j),old[name].getComponent(i,j))
 }
 const p=new T.Vector3(),q=new T.Vector3();
 for(const [id,rows] of paths.entries()){
  assert.equal(rows.length,id<6?115:id<18?27:25);
  if(id<6||id===22||id===27){
   const i=rows[id<6?52:16][3];
   assert.ok(p.fromBufferAttribute(position,i).distanceTo(q.fromBufferAttribute(old.position,i))>.001);
   for(const row of [rows[0],rows[rows.length-1]])for(const j of row)
    assert.ok(p.fromBufferAttribute(position,j).equals(q.fromBufferAttribute(old.position,j)))
  }
 }
 // Only the nape gets a second normal fit after the shoulder adjustment.
 // Existing plait highlights, shared leather and collars keep their normals.
 const nape=new Set(paths.slice(6,18).flat(2)),sourceNormals=normal.array.slice();
 for(const reduced of [false,true]){
  const rig=createDynamics(scene,null,reduced);
  const fitted=g.attributes.normal,fitPos=g.attributes.position;
  assert.notEqual(fitted,normal);
  assert.notEqual(fitPos,position);
  const reference=g.clone();reference.computeVertexNormals();
  // A wrapped UV strip splits each seam into two independent edges.
  // Compare against both incident sides, not a one-sided triangle fan.
  const errors=[],l=new T.Vector3(),r=new T.Vector3();
  const face=reference.attributes.normal;
  for(const rows of paths.slice(6,18))for(const row of rows){
   l.fromBufferAttribute(face,row[0]).add(r.fromBufferAttribute(face,row.at(-1))).normalize();
   for(const i of [row[0],row.at(-1)])face.setXYZ(i,l.x,l.y,l.z)
  }
  for(let i=0;i<position.count;i++){
   p.fromBufferAttribute(fitted,i);
   assert.ok(Math.abs(p.length()-1)<.0001);
   if(!nape.has(i))assert.ok(p.equals(q.fromBufferAttribute(normal,i)));
   else errors.push(p.angleTo(q.fromBufferAttribute(face,i)));
  }
  errors.sort((a,b)=>a-b);
  assert.ok(errors[Math.floor(errors.length*.9)]<.11,"nape lighting no longer follows the fitted surface");
  assert.deepEqual(normal.array,sourceNormals);
  rig.dispose();rig.dispose();
  assert.equal(g.attributes.normal,normal);
  assert.equal(g.attributes.position,position);
  assert.deepEqual(normal.array,sourceNormals)
 }
 // Exercise shader setup without requiring WebGL or DOM in node.
 const prior=global.document,compile=mesh.material.onBeforeCompile;
 const noop=()=>{};
 global.document={createElement:()=>({getContext:()=>new Proxy({},{get:()=>noop})})};
 try{
  mesh.material.map=new T.Texture();
  const release=installHair(scene),shader={vertexShader:"#include <project_vertex>",fragmentShader:"#include <opaque_fragment>",uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes("strandPath")&&shader.fragmentShader.includes("vFlow"));
  assert.ok(shader.vertexShader.includes("braidContact")&&shader.fragmentShader.includes("vLockPlane"));
  const contact=g.attributes.braidContact;
  assert.equal(contact.itemSize,4);
  let buried=0,clear=0;
  for(const rows of paths.slice(0,6))for(const row of rows){
   for(const i of row){
    const occlusion=contact.getW(i);
    assert.ok(occlusion>=0&&occlusion<=1);
    assert.ok(Math.abs(p.fromBufferAttribute(contact,i).length()-1)<1e-5);
    if(occlusion>.75)buried++;
    if(occlusion<.1)clear++
   }
   for(let k=0;k<4;k++)
    assert.ok(Math.abs(contact.getComponent(row[0],k)-contact.getComponent(row.at(-1),k))<1e-5)
  }
  assert.ok(buried&&clear);
  for(const rows of paths)for(const row of rows){
   for(const name of ["strandPath","normal"]){
    const a=g.attributes[name];
    p.fromBufferAttribute(a,row[0]);q.fromBufferAttribute(a,row[row.length-1]);
    assert.ok(Math.abs(p.length()-1)<1e-5&&p.distanceTo(q)<1e-5);
   }
  }
  release();release();
  assert.equal(mesh.material.onBeforeCompile,compile);
  assert.ok(!g.attributes.strandPath&&!g.attributes.braidContact)
 }finally{
  if(prior===undefined)delete global.document;else global.document=prior
 }
});
