const test=require("node:test"),assert=require("node:assert/strict");
const path=require("node:path"),fs=require("node:fs"),T=require("three");
const {refineLocks}=require("../src/reading-locks");
const {createDynamics}=require("../src/reading-dynamics");
const file=path.join(__dirname,"../assets/reading08/Roxy_F08.glb");

// A geometric seam can have several UVs/normals. Compare actual skinned positions,
// not raw indices. Every edge must have two oppositely oriented incident faces.
function audit(mesh){
 const g=mesh.geometry,ids=new Map(),pairs=[],index=[],point=new T.Vector3();
 for(let i=0;i<g.attributes.position.count;i++){
  mesh.getVertexPosition(i,point);
  const k=point.toArray().map(v=>Math.round(v*1e6)).join(",");
  if(ids.has(k))pairs.push([ids.get(k),i]);
  else ids.set(k,i);
  index.push(ids.get(k))
 }
 const faces=g.index.array,edges=new Map();
 for(let i=0;i<faces.length;i+=3)for(let j=0;j<3;j++){
  const a=index[faces[i+j]],b=index[faces[i+(j+1)%3]];
  assert.notEqual(a,b,"collapsed edge");
  const id=Math.min(a,b)*index.length+Math.max(a,b);
  const edge=edges.get(id)||{count:0,net:0};
  edge.count++;edge.net+=a<b?1:-1;edges.set(id,edge)
 }
 let open=0,flipped=0;
 for(const {count,net} of edges.values())if(count!==2)open++;else if(net!==0)flipped++;
 assert.deepEqual({open,flipped},{open:0,flipped:0});
 return pairs
}
test("F08 hair end disks stay sealed through turns, bows and reduced motion",{
 skip:!fs.existsSync(file)&&"Optional private F08 model unavailable"
},async()=>{
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene,animations}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(file)).buffer,"");
 const mixer=new T.AnimationMixer(scene),clip=mixer.clipAction(animations[0]);
 clip.play();clip.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 const mesh=scene.getObjectByName("Atlas_Weave"),head=scene.getObjectByName("head");
 assert.ok(refineLocks(scene));assert.ok(!refineLocks(scene));
 const {refinePlaits}=require("../src/reading-plaits");
 assert.ok(refinePlaits(scene));assert.ok(!refinePlaits(scene));
 const {hairRows}=require("../src/reading-plaits");
 const paths=hairRows(mesh.geometry);
 // Include interpolated half rings and the ring just before each cap.
 // A watertight shell can still kink if its weights jump at the neck.
 const junctions=[8,14,19,24].map(id=>paths[id].slice(id<18?18:10));
 function maxBend(){
  const here=new T.Vector3(),point=here.clone(),last=here.clone(),dir=here.clone(),prev=here.clone();
  let peak=0;
  for(const rows of junctions)for(const [j,row] of rows.entries()){
   here.setScalar(0);
   for(let k=1;k<row.length;k++)here.add(mesh.getVertexPosition(row[k],point));
   here.divideScalar(row.length-1);
   if(j){
    dir.subVectors(here,last);
    assert.ok(dir.lengthSq()>1e-10,"collapsed pair of guide rings");
    if(j>1)peak=Math.max(peak,dir.angleTo(prev));
    prev.copy(dir)
   }
   last.copy(here)
  }
  return T.MathUtils.radToDeg(peak)
 }
 const pairs=audit(mesh),a=new T.Vector3(),b=new T.Vector3();
 const rest=head.quaternion.clone();
 for(const reduced of [false,true]){
  const rig=createDynamics(scene,null,reduced);
  let maxGap=0,worst=0;
  for(let i=0;i<=90;i++){
   rig.restore();head.quaternion.copy(rest);
   const t=i/90;clip.time=.5-.5*Math.cos(t*Math.PI*2);mixer.update(0);
   head.rotateX(.23*Math.sin(t*Math.PI));head.rotateY(.3*Math.sin(4*t*Math.PI));
   scene.rotation.y=Math.PI*Math.sin(t*2*Math.PI);
   rig.step(1/60);
   worst=Math.max(worst,maxBend());
   for(const [j,k] of pairs)maxGap=Math.max(maxGap,mesh.getVertexPosition(j,a).distanceTo(mesh.getVertexPosition(k,b)));
  }
  rig.dispose();
  assert.ok(maxGap<1e-6,"split seam (m): "+maxGap);
  assert.ok(worst<85,"nape folds back on itself at "+worst+" degrees");
  console.log({reduced,worstBendDegrees:+worst.toFixed(2)});
  console.log({reduced,pairs:pairs.length,frames:91,maxGap})
 }
});
