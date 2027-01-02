"use strict";
const T=require("three");
const {smoothstep,clamp,lerp}=T.MathUtils;

// The F08 standing collar has two front panels with separate square-section
// trims. Run the front lapels around the neck, with a single inset seam
// at the nape. All measurements are in F08 bind-space millimetres.
const top=[
 [70,1422,133],[96,1415,127],[122,1416,114],[142,1422,94],
 [148,1430,73],[144,1433,54],[135,1427,31],[129,1419,8],
 [126,1415,-10],[124,1413,-33]
];
const base=[
 [48.3,1298.5,116.4],[62,1298.5,115.8],[82,1308,98],[104,1319,77],
 [122,1326,52],[126,1330,24],[124,1331,-9],[114,1332,-42]
];
// Both courses continue the side sweep, below the original nape locks.
// The standing pattern and the rear binding used to double up at the ear.
const napeTop=[
 top[top.length-1],[120,1411,-46],[110,1407,-60],[95,1403,-73],
 [78,1399,-84],[60,1395,-94],[39,1392,-101],[19,1390,-105],[0,1389,-106]
];
const napeBase=[
 base[base.length-1],[112,1330,-56],[104,1327,-70],[91,1322,-83],
 [75,1318,-94],[55,1314,-101],[31,1310,-105],[0,1308,-106]
];
const curve=points=>new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));

// Resolve the white facing and its dark piping from the same two edges.
// Extra rows along both borders keep the mitred corner sharp at close range.
const across=[0,.008,.023,.054,.077,.08,.097,.10,.13,.17,.21,.25,.29,.33,
 .37,.41,.45,.49,.53,.57,.61,.65,.69,.73,.77,.81,.85,.89,.93,.97,1,
 1.08,1.16,1.24,1.32,1.4,1.48,1.56,1.64,1.72,1.8,1.88,1.97,2];
const up=[0,.12,.23,.35,.46,.56,.65,.72,.78,.813,.820,.853,.86,.892,.945,.988,1];
function makePanel(chest,facing,head){
 const rim=curve(top),seam=curve(base),neck=curve(napeTop),heel=curve(napeBase);
 const pts=[],rgb=[],faces=[],turn=[],flare=[],bend=[],press=[],skin=[],weight=[];
 const p=new T.Vector3(),shade=new T.Color(),xLast=across.length-1,yLast=up.length-1;
 const stride=up.length,layer=stride*across.length;
 const cloth=new T.Color(0xbd9572);
 const stitch=i=>new T.Vector3().fromBufferAttribute(facing,i).multiplyScalar(1000);
 for(const sign of [1,-1]){
  function quad(a,b,c,d){
   if(sign===1)faces.push(a,b,c,c,b,d);
   else faces.push(a,c,b,c,d,b)
  }
  // The cloth under the lower clasp stays on the two original end rings.
  const tabs=sign>0?[[237,228],[234,231]]:[[396,405],[399,402]];
  for(const inner of [false,true])for(let i=0;i<=xLast;i++){
   const t=across[i],u=Math.max(0,t-1),a=u?heel.getPointAt(u):seam.getPointAt(t);
   const b=u?neck.getPointAt(u):rim.getPointAt(t),wrap=smoothstep(u,0,.7);
   const front=1-smoothstep(t,.04,.50),rear=smoothstep(t,.77,1);
   const tabRun=1-smoothstep(t,.125,.27);
   const pinch=smoothstep(t,.08,.15)*(1-smoothstep(t,.26,.53));
   const dir=u?neck.getTangentAt(u):rim.getTangentAt(t),normal=new T.Vector3(-dir.z,0,dir.x).normalize();
   for(let j=0;j<=yLast;j++){
    // Bring the second course down with the clasp to distribute
    // stretch across two rows as the piping turns toward the chest.
    const row=up[j]-tabRun*(j===1 ? up[1] : j===2 ? .014 : 0);
    const v=row<=.65?row:1-(1-row)*lerp(1,(96-5*rear)/(b.y-a.y),smoothstep(row,.65,.82));
    const waist=4*v*(1-v);
    p.lerpVectors(a,b,v);
    p.x+=waist*(-4.9+10.5*rear)*(1-wrap);
    p.z-=waist*(11*front+3*(1-front));
    p.addScaledVector(normal,1.15*wrap*waist);
    // Turn the foot toward the inner shell, leaving the raised back band
    // to meet the sloped mantle just below it.
    p.z+=16*wrap*(1-smoothstep(v,.12,.67));
    // Leave enough facing under the upper button centre for a stitch.
    p.x-=4.7*smoothstep(v,0,.36)*(1-smoothstep(v,.39,.72))*(1-smoothstep(t,.015,.13));
    // A shallow diagonal pull from each upper stud dies out before the shoulder.
    const delta=pinch?(p.y-1332-.52*(p.x-62))/(3.2+.065*(p.x-62)):0;
    const lip=delta-1.27;
    const crease=pinch*(.329*Math.exp(-delta*delta)-.076*Math.exp(-lip*lip));
    p.z-=3.4*crease;
    // The light rear rim rides with the nape. The lower seam stays on
    // the chest while the upper lining gives way as the head lowers.
    const neckFit=smoothstep(t,.81,1.20)*smoothstep(row,.27,.84);
    const headShare=.42*smoothstep(t,.74,1.32)*smoothstep(row,.15,.98);
    p.y-=6.2*neckFit*smoothstep(t,.84,1.42);
    const thickness=1-.62*neckFit;
    const gap=3.4+rear*8+8*front*(1-smoothstep(v,0,.48));
    if(inner){
     p.addScaledVector(normal,-gap*thickness);
     p.y+=rear*2*smoothstep(v,.83,1)*thickness
    }
    // The two bevels face each other across the diagonal back seam.
    if(i===xLast){
     p.x=.016+sign*(.65-(inner?1.3*thickness:0));
     p.z+=.55-(inner?1.05*thickness:0)
    }
    if(j<2&&t<.13){
     const [start,end]=tabs[inner?1:0];
     const tab=stitch(start).lerp(stitch(end),t/.08);
     tab.x*=sign;
     p.lerp(tab,1-smoothstep(t,.08,.13))
    }
    // Continue the facing behind the lower band and tuck it into the
    // matching pale border on the cape. Row 1 retains the clasp anchors.
    if(!j){
     p.x-=(6.3+2.4*smoothstep(t,0,.08))*tabRun;
     p.y-=24.5*tabRun;
     p.z+=9.1*tabRun
    }
    const border=Math.min(t/.08,(1-row)/.145);
    const fold=smoothstep(t,.012,.12)*(1-smoothstep(t,.12,.46));
    if(inner){
     shade.setHex(border<.11?0xa88c72:0x533827);
     shade.multiplyScalar(.59+.44*v-.21*rear).lerp(cloth,.58*(1-smoothstep(p.y,1314,1351)))
    }else if(border<1){
     shade.setHex(0xf8eedb).multiplyScalar(.98-.064*rear+.03*v-.16*(1-smoothstep(border,0,.068)));
    }else if(border<1.26){
     shade.setHex(0x3a2a22);
    }else{
     const side=smoothstep(t,.37,.55)*(1-smoothstep(t,.55,.715));
     const shadow=.173*fold*waist+.138*rear+.136*smoothstep(v,.64,.82)
      +.085*(1-smoothstep(v,.12,.42))*front+.088*side*waist;
     shade.copy(cloth).multiplyScalar(1.01-shadow-crease)
    }
    if(i===xLast)shade.multiplyScalar(.943);
    const k=smoothstep(v,.27,1)*(1-smoothstep(t,.44,.82));
    const x=sign*p.x,z=p.z;
    pts.push(x*.001,p.y*.001,z*.001);
    rgb.push(shade.r,shade.g,shade.b);
    skin.push(chest,head,0,0);weight.push(1-headShare,headShare,0,0);
    turn.push(-k*z*.000046,-sign*k*.0008,k*x*.000042);
    flare.push(sign*k*.0039,k*(.0026+.0018*front),k*.004*front);
    bend.push(0,z*.000023*k,-.0036*k);
    const hand=sign>0?smoothstep(v,.28,.94)*(1-smoothstep(t,.12,.44)):0;
    press.push(0,-.008*hand,-.017*hand);
    const q=pts.length/3-1,r=q+stride;
    if(i<xLast&&j<yLast){
     if(!inner)quad(q,r,q+1,r+1);
     else quad(q,q+1,r,r+1)
    }
    if(!inner){
     if(i===0&&j<yLast)quad(q,q+1,q+layer,q+layer+1);
     if(i===xLast&&j<yLast)quad(q,q+layer,q+1,q+layer+1);
     if(j===0&&i<xLast)quad(q,q+layer,r,r+layer);
     if(j===yLast&&i<xLast)quad(q,r,q+layer,r+layer)
    }
   }
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute(pts,3));
 g.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
 g.setAttribute("skinIndex",new T.Uint16BufferAttribute(skin,4));
 g.setAttribute("skinWeight",new T.Float32BufferAttribute(weight,4));
 g.setIndex(faces);g.computeVertexNormals();
 g.morphTargetsRelative=true;
 g.morphAttributes.position=[turn,flare,bend,press].map(values=>new T.Float32BufferAttribute(values,3));
 return g
}

// Verify that each pattern is still a separate island. A different outfit
// must keep its own placket, even if it has the same vertex count.
function isolated(mesh,islands){
 const ids=mesh.geometry.index.array;
 for(let i=0;i<ids.length;i++){
  for(const [start,end,first,last] of islands){
   if((i>=start*3&&i<end*3)!==(ids[i]>=first&&ids[i]<=last))return false
  }
 }
 return true
}

// Keep all original buffers available for an exact unbind.
function without(mesh,islands){
 const original=mesh.geometry,copy=original.clone(),ids=original.index.array;
 copy.setIndex(Array.from(ids).filter((_,i)=>!islands.some(([lo,hi])=>i>=lo*3&&i<hi*3)));
 mesh.geometry=copy;
 return ()=>{
  if(mesh.geometry===copy)mesh.geometry=original;
  copy.dispose()
 }
}

// Only the 624 faces of the original nape roll are replaced. Its atlas is
// shared with the hair. Keep the geometry identity so subsequent strand
// refinements, their normals and morph targets survive a collar unbind.
function napeIsland(weave){
 const g=weave.geometry,p=g.attributes.position,uv=g.attributes.uv;
 if(!g.index||g.groups.length||!uv||p.count!==uv.count||
    Math.abs(p.getX(3050)+.121298)>.00001||Math.abs(p.getZ(4297)+.034392)>.00001)return;
 const ids=g.index.array,size=624*3,first=ids.findIndex(i=>i>=3050&&i<4298);
 if(first<3||first%3||first+size>ids.length||!isolated(weave,[[first/3,(first+size)/3,3050,4297]]))return;
 for(let i=3050;i<4298;i++)if(uv.getX(i)<=.86||uv.getY(i)<.78)return;
 return ()=>{
  const original=g.index,kept=new ids.constructor(ids.length-size);
  kept.set(ids.subarray(0,first));kept.set(ids.subarray(first+size),first);
  const reduced=new T.BufferAttribute(kept,1);
  g.setIndex(reduced);
  return ()=>{
   if(g.index===reduced){g.setIndex(original);return}
   // Hair subdivision rewrites the index after this bind. Insert the
   // nape immediately after the unchanged last triangle of the strap.
   const active=g.index.array;
   if(active.some(i=>i>=3050&&i<4298))return;
   const prev=active.findIndex((v,k)=>k%3===0&&v===ids[first-3]&&
    active[k+1]===ids[first-2]&&active[k+2]===ids[first-1]);
   const at=prev<0?active.length:prev+3;
   const restored=new active.constructor(active.length+size);
   restored.set(active.subarray(0,at));
   restored.set(ids.subarray(first,first+size),at);
   restored.set(active.subarray(at),at+size);
   g.setIndex(new T.BufferAttribute(restored,1))
  }
 }
}

function bindCollar(root,reduced=false){
 if(!root?.getObjectByName||root.getObjectByName("F08_StandingCollar"))return null;
 const find=name=>root.getObjectByName(name);
 const body=find("Atlas_Body"),detail=find("Atlas_Detail"),facing=find("Atlas_Facings");
 const d=detail?.geometry?.attributes.position,f=facing?.geometry?.attributes.position;
 const roll=find("F08_ShoulderCollar");
 if(!body?.isSkinnedMesh||!body.parent||!body.skeleton||!body.material||
    !roll?.isSkinnedMesh||roll.skeleton!==body.skeleton||
    body.geometry.attributes.position?.count!==19156||body.geometry.index?.count!==78882||
    ![8888,17234].includes(find("Atlas_Weave")?.geometry?.attributes.position?.count)||
    !detail?.isSkinnedMesh||d?.count!==1810||detail.geometry.index?.count!==8640||
    !facing?.isSkinnedMesh||f?.count!==564||facing.geometry.index?.count!==1080||
    Math.abs(d.getY(1058)-1.417)>.00001||Math.abs(d.getY(1445)-1.417)>.00001||
    Math.abs(d.getZ(1036)-.09992)>.0001||Math.abs(d.getZ(1423)-.09992)>.0001||
    Math.abs(f.getX(384)-.1195)>.0001||Math.abs(f.getX(552)+.1195)>.0001||
    Math.abs(f.getY(228)-1.2985)>.0001||Math.abs(f.getY(396)-1.2985)>.0001)return null;
 const bone=find("upperChest"),chest=body.skeleton.bones.indexOf(bone);
 const panels=[[1632,1744,1036,1116],[2256,2368,1423,1503]];
 const trims=[[192,276,228,395],[276,360,396,563]];
 if(chest<0||!isolated(detail,panels)||!isolated(facing,trims))return null;
 const head=body.skeleton.bones.indexOf(find("head"));if(head<0)return null;
 const removeNape=napeIsland(find("Atlas_Weave"));if(!removeNape)return null;
 const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false});
 mat.onBeforeCompile=body.material.onBeforeCompile;
 mat.customProgramCacheKey=()=>"fabric-standing-v1";
 const piece=new T.SkinnedMesh(makePanel(chest,f,head),mat);
 piece.name="F08_StandingCollar";piece.frustumCulled=false;
 piece.position.copy(body.position);piece.quaternion.copy(body.quaternion);piece.scale.copy(body.scale);
 piece.bindMode=body.bindMode;piece.bind(body.skeleton,body.bindMatrix);
 const undoNape=removeNape();
 const undoDetail=without(detail,panels);
 const undoFacing=without(facing,trims);
 body.parent.add(piece);piece.updateMatrixWorld(true);

 const previous=new T.Quaternion(),now=new T.Quaternion(),delta=new T.Quaternion();
 const inverse=new T.Quaternion(),omega=new T.Vector3(),v=[0,0,0],drive=[0,0,0];
 const channels=piece.morphTargetInfluences;
 const hand=find("handL"),contact=new T.Vector3(.14,1.39,.178),worldToChest=new T.Matrix4(),grip=new T.Vector3();
 let first=true,disposed=false;
 function step(dt,wind=0){
  if(reduced||disposed)return;
  bone.getWorldQuaternion(now);
  const reset=first||!Number.isFinite(dt)||dt<=0||dt>.15;
  // Press only the near lapel as the hand comes up to the cheek.
  // Work in chest bind space so the contact follows changes in pose.
  if(hand){
   worldToChest.multiplyMatrices(bone.matrixWorld,body.skeleton.boneInverses[chest]).invert();
   hand.getWorldPosition(grip).applyMatrix4(worldToChest);
   const force=1-smoothstep(grip.distanceTo(contact),.042,.092);
   channels[3]=reset?force:Math.max(force,channels[3]*Math.exp(-7*dt))
  }
  if(reset){
   first=false;previous.copy(now);v.fill(0);channels.fill(0,0,3);return
  }
  // Signed angular velocity drives the lag. Faster spins also lift the
  // rim. Wind is a separate, optional pressure in [0,1], off at rest.
  delta.copy(now).multiply(previous.invert());previous.copy(now);
  root.getWorldQuaternion(inverse).invert();
  omega.set(delta.x,delta.y,delta.z).multiplyScalar((delta.w<0?-2:2)/dt).applyQuaternion(inverse);
  const rate=omega.y-.42*omega.z;
  drive[0]=clamp(rate*.13,-1,1);
  drive[1]=clamp(.006*rate*rate+(Number.isFinite(wind)?wind:0),0,1);
  drive[2]=clamp(omega.x*.14,-1,1);
  const n=Math.ceil(dt*120),h=dt/n,drag=Math.exp(-21*h);
  for(let i=0;i<3;i++){
   let x=channels[i];
   for(let j=0;j<n;j++){
    v[i]=(v[i]+(drive[i]-x)*470*h)*drag;
    x+=v[i]*h
   }
   channels[i]=clamp(x,-1,1)
  }
 }
 function dispose(){
  if(disposed)return;
  disposed=true;piece.removeFromParent();piece.geometry.dispose();mat.dispose();
  undoFacing();undoDetail();undoNape()
 }
 return {step,dispose,reduceMotion(value){
  reduced=value;first=true;
  if(value)channels.fill(0,0,4)
 }}
}
module.exports={bindCollar};
