"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const T=require("three");
const {bendSheet,releaseAt,columns,rows}=require("../src/reading-sheet");
const {createLeisure}=require("../src/reading-leisure");
const {createWaterPose}=require("../src/reading-water-pose");
const V=(...a)=>new T.Vector3(...a),smooth=v=>v*v*(3-2*v);
const leaf=()=>new T.PlaneGeometry(.155,.215,columns,rows);
const vertex=(p,i)=>V().fromBufferAttribute(p,i);
test("a turn bends the sheet without stretching, lifting the gutter or accumulating drift",()=>{
 const geometry=leaf(),p=geometry.attributes.position,uv=geometry.attributes.uv.array.slice();
 for(const sign of [-1,1]){
  bendSheet(p,0,sign);
  const first=p.array.slice(),anchor=vertex(p,0);
  for(let frame=1;frame<=120;frame++){
   bendSheet(p,frame/120,sign);
   const n=columns+1;
   assert.ok(vertex(p,0).distanceTo(anchor)<1e-7);
   for(let j=0;j<=rows;j++){
    let width=0;
    for(let i=0;i<=columns;i++){
     const k=j*n+i,pt=vertex(p,k);
     if(i)width+=vertex(p,k-1).distanceTo(pt);
     if(j)assert.ok(Math.abs(pt.distanceTo(vertex(p,k-n))-.215/rows)<1e-6);
     // Neither printed stack may cut through the curved page.
     assert.ok(pt.z>.0122+(Math.abs(pt.x)-.00015)*Math.tan(.19))
    }
    assert.ok(Math.abs(width-.155)<.00004)
   }
   if(frame===60){
    assert.ok(vertex(p,columns).z>.14);
    assert.ok(sign*(p.getX(columns)-p.getX(p.count-1))>.03)
   }
  }
  assert.ok(p.getX(28)*sign<-.15);
  assert.deepEqual(geometry.attributes.uv.array,uv);
  bendSheet(p,0,sign);assert.deepEqual(p.array,first)
 }
 geometry.dispose()
});

test("the lifted face keeps its ink, the next spread stays put and a cancelled turn goes back",()=>{
 const {bindSpreads}=require("../src/reading-endpaper");
 const original={},art={},front={},back={},panels=[{map:original},{map:original}];
 let made=0;
 const book=bindSpreads(original,panels,front,back,()=>{made++;return art});
 assert.equal(made,0);
 for(const dir of [1,-1]){
  const from=dir>0?front:back,to=dir>0?back:front;
  book.lift(dir,true);
  assert.equal(from.map,original);
  assert.equal(to.map,art);
  assert.equal(panels[+(dir>0)].map,art);
  assert.equal(panels[+(dir<0)].map,original);
  book.land(false);
  assert.ok(panels.every(p=>p.map===original));
  book.lift(dir,true);book.land(true);
  assert.ok(panels.every(p=>p.map===art));
  book.lift(-dir,true);
  assert.equal(to.map,art);
  assert.equal(from.map,original);
  book.land(true);
  assert.ok(panels.every(p=>p.map===original));
  book.lift(dir,true);book.reset();book.land(true);
  assert.ok(panels.every(p=>p.map===original));
  book.lift(dir,false);
  assert.equal(front.map,art);assert.equal(back.map,art);
  assert.ok(panels.every(p=>p.map===original))
 }
 assert.equal(made,1)
});

const source=path.resolve(__dirname,"../assets/reading08/Roxy_F08.glb");
test("skin and palm follow a material strip of the actual bent leaf until release, in both directions",{
 skip:!fs.existsSync(source)&&"Optional private F08 model unavailable"
},async()=>{
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const loader=new GLTFLoader();
 loader.register(()=>({name:"plainMaterials",loadMaterial:async()=>new T.MeshBasicMaterial()}));
 const {scene,animations}=await loader.parseAsync(Uint8Array.from(fs.readFileSync(source)).buffer,"");
 const mixer=new T.AnimationMixer(scene),clip=mixer.clipAction(animations[0]);
 clip.play();clip.paused=true;mixer.update(0);scene.updateMatrixWorld(true);
 const rig=createWaterPose(scene),hand=scene.getObjectByName("Atlas_Hands"),geometry=leaf();
 const p=geometry.attributes.position;
 const world=name=>scene.getObjectByName(name+"L").getWorldPosition(V());
 const bone=hand.skeleton.bones[hand.geometry.attributes.skinIndex.getX(364)];
 assert.equal(bone.name,"index_distalL");
 try{
  // Recorded reachable page frames in actor space. Test against the
  // deformed mesh, without using the hand solver's sheetPoint helper.
  for(const [seed,sign,x,z,q] of [
   [.51,1,.339414,.296806,[-.084907,-.877470,-.200891,.427178]],
   [.21,-1,.363889,.343817,[.065598,.901709,.183123,-.386115]]
  ]){
   const paper=new T.Group();paper.scale.setScalar(.6578);
   paper.position.set(x,1.337,z);paper.quaternion.fromArray(q).normalize();
   const leisure=createLeisure(()=>seed);
   let first=null,startX=0,frames=0,travel=0,across=0,wrongTiming=0;
   for(let frame=0;frame<20*60;frame++){
    const idle=leisure.step(1/60,true,false,()=>{});
    if(idle.stroke>releaseAt(sign))break;
    if(idle.press!==1||idle.stroke<0)continue;
    assert.equal(idle.direction,sign);
    bendSheet(p,smooth(idle.stroke),sign);
    rig.restore();
    scene.getObjectByName("upperChest").scale.y=1+.0029*Math.sin(frame*.038);
    rig.pose(0,0,idle,0,paper);scene.updateMatrixWorld(true);
    const pad=hand.getVertexPosition(364,V()).applyMatrix4(hand.matrixWorld);
    const localPad=paper.worldToLocal(pad.clone());
    assert.ok(localPad.y>-.109&&localPad.y<-.065);
    const n=columns+1,center=V(),normal=V();
    let best=Infinity;
    for(let i=23;i<p.count-n;i+=n){
     const edge=new T.Line3(vertex(p,i),vertex(p,i+n));
     const here=edge.closestPointToPoint(localPad,true,V());
     if(here.distanceTo(localPad)>=best)continue;
     best=here.distanceTo(localPad);center.copy(here);
     normal.subVectors(vertex(p,i+1),vertex(p,i-1)).cross(edge.start.sub(edge.end)).multiplyScalar(sign).normalize()
    }
    const delta=localPad.clone().sub(center).multiplyScalar(.6578);
    assert.ok(delta.dot(normal)>.00008&&delta.length()<.00042);
    const palm=world("middle_proximal").sub(world("hand"))
     .cross(world("index_proximal").sub(world("little_proximal"))).normalize();
    assert.ok(palm.dot(normal.transformDirection(paper.matrixWorld))<-.95);
    // A frozen fingertip is a deliberately mistimed counterexample.
    if(!first){first=pad;startX=localPad.x}
    across=Math.max(across,sign*(startX-localPad.x)*paper.scale.x);
    travel=Math.max(travel,pad.distanceTo(first));
    wrongTiming=Math.max(wrongTiming,paper.localToWorld(center).distanceTo(first));
    frames++
   }
   assert.ok(frames>=18&&travel>.035&&wrongTiming>.035);
   // Lifting a stationary corner straight up cannot substitute for
   // carrying it toward the gutter, in either reading direction.
   assert.ok(across>(sign>0 ? .034 : .045),`insufficient horizontal travel: ${across}`);
   rig.restore()
  }
 }finally{
  rig.dispose();geometry.dispose();mixer.stopAllAction();mixer.uncacheRoot(scene)
 }
});
