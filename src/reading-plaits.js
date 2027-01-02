"use strict";
const T=require("three");
const {isRefined}=require("./reading-locks");
const V=()=>new T.Vector3(),step=T.MathUtils.smoothstep;
const prepared=new WeakMap();

// F08 shares a single atlas with the collar. Keep disk UVs and every non-hair
// surface out of the strip grids. Each row starts and ends at the same seam.
function hairRows(g){
 if(prepared.has(g))return prepared.get(g);
 const {uv}=g.attributes,paths=Array.from({length:28},()=>new Map());
 for(let i=0;i<uv.count;i++){
  const u=uv.getX(i),v=uv.getY(i);
  const id=v>.0105&&v<.5075?Math.floor(u/.165):
   v>.5445&&v<.7435?6+Math.floor(u/.0825):
   v>.7855&&v<.9655&&u>.45&&u<.85?18+Math.floor((u-.45)/.04):-1;
  const path=paths[id];
  if(!path)continue;
  if(!path.has(v))path.set(v,[]);
  path.get(v).push(i)
 }
 return paths.map(path=>[...path].sort((a,b)=>a[0]-b[0])
  .map(([,row])=>row.sort((a,b)=>uv.getX(a)-uv.getX(b))))
}

function centre(position,row){
 const p=V(),tmp=V();
 for(let x=1;x<row.length;x++)p.add(tmp.fromBufferAttribute(position,row[x]));
 return p.divideScalar(row.length-1)
}

// Local F08 control points (millimetres). Nape offsets cover the last
// rings before the joint. Wisp offsets start at ring 5 and move the cap
// with its rim. Mirror X only, with slightly different left/right landings.
const napeGuides=[
 [[-.11,.26,-.23],[.5,-.17,-.16],[.63,.12,1.4],[-.42,.67,1.85],[-1.01,.16,.83],[-.72,-.17,.43]],
 [[-.6,-.08,-1.21],[-1.34,.41,-1.75],[.32,-.12,-.3],[1.78,.25,2.2],[.54,.59,2.37],[-.73,-.26,-.79],[.12,-.89,-2.06]],
 [[.51,.15,1.07],[-.01,1.12,1.81],[-.28,1.64,3.57],[-.01,.83,9.13],[-.15,.14,13.56],[-.45,-.25,12.38],[-.49,-.38,6.34],[-.49,-.01,.67]],
 [[1.36,.28,.28],[2.69,-.06,-.41],[-1.18,.96,.54],[-3.68,.75,1.18],[-1.62,-.34,.06],[1.64,-.88,-1],[2.16,-.79,-1.18]]
];
const wispGuides=[
 [[1.54,.91,.6],[.16,1.09,2.92],[-5.36,-1.3,8.81],[-14.45,1.43,15.39],[-17.37,-.62,16.77],[-18.36,-1.41,17.57],[-19.75,-1.76,15.52],[-22,-1,11]],
 [[1.52,.91,.6],[.11,1.08,2.92],[-5.44,-1.3,8.81],[-15.04,1.12,15.39],[-19.68,-1.68,16.77],[-22.64,-3.35,17.57],[-25.25,-4.45,15.52],[-27,-4,11]]
];
function offsetMm(point,delta,side){
 if(!delta)return;
 point.x+=side*.001*delta[0];point.y+=.001*delta[1];point.z+=.001*delta[2]
}

// Shape cross sections in their own frames. Spread the exposed face, roll
// one lip down into the next crossing and draw the bundle in before the tie.
function dress(rows,centres,position,side,k,spine){
 const braid=!!spine,back=new T.Vector3(0,0,-1);
 for(let j=1;j<rows.length-1;j++){
  const p=centres[j],t=j/(rows.length-1);
  const gain=braid?step(t,.035,.236)*(1-step(t,.834,.983)):
   step(t,.054,.33)*(1-step(t,.785,.994))*(k>=4?1-step(t,.20,.46):1);
  if(!gain)continue;
  const axis=V().subVectors(centres[j+1],centres[j-1]).normalize();
  const wide=V().crossVectors(axis,back).normalize(),flat=V().crossVectors(wide,axis).normalize();
  const wave=Math.sin(11*t+.52*k+.23*side),bulge=Math.cos(22*t+1.91*k+.14*side);
  let width,depth,roll=0,slope=0;
  const target=p.clone();
  if(braid){
   const spread=V().subVectors(p,spine[j]);
   const outward=Math.min(1,Math.abs(spread.dot(wide))/.019);
   const pinch=step(outward,.46,.96);
   const exposed=step(-spread.z,-.012,.012);
   target.addScaledVector(wide,spread.dot(wide)*(.136+.067*wave+.044*bulge));
   const swell=step(t,.28,.39)*(1-step(t,.80,.91));
   target.z+=spread.z*.075;
   // Tilt the cross-section with the weave. A cut parallel to the
   // shoulder makes the emerging edge look square from behind.
   const down=V().subVectors(spine[j+1],spine[j-1]).normalize();
   const across=V().crossVectors(down,back).normalize();
   const behind=V().crossVectors(across,down).normalize();
   const advance=V().subVectors(centres[j+1],spine[j+1]).sub(V().subVectors(centres[j-1],spine[j-1]));
   target.addScaledVector(behind,swell*(.152*spread.dot(behind)-.14*advance.dot(behind)));
   target.addScaledVector(across,-swell*.020*spread.dot(across));
   const direction=axis.dot(across);
   slope=-swell*direction*.98;
   // Cover the ends of the two surface arcs at the nape and mid-plait.
   if(k===0){
    target.z-=.006*step(j,6,11)*(1-step(j,11,16));
    target.z-=.0078*step(j,20,25)*(1-step(j,25,31))
   }
   target.addScaledVector(axis,.0036*Math.sin(t*14)+.0018*bulge);
   width=1.00+.33*exposed+.116*outward+.106*wave+.063*bulge;
   width+=.097*pinch-.058*(1-pinch);
   width*=1.-swell*(.12-.058*pinch);
   width+=swell*.038*wave;
   depth=.86-.18*exposed+.047*wave;
   roll=side*(.138+.166*exposed)*Math.sin(t*19.5+2.09*k);
   roll+=swell*(.36*spread.dot(across)/.019-.65*roll);
  }else{
   // Fan the nape over the upper bend. The two collar-facing locks
   // retain their original lower curves for shoulder clearance.
   const trail=step(t,.31,.71)*(1-step(t,.83,.995));
   target.x+=side*[-.004,-.0006,.003,.009,.003,.005][k]*trail;
   target.y-=[.005,.002,.004,.008,.005,.014][k]*trail;
   target.z-=[.003,.006,.005,.009,.001,.006][k]*trail;
   width=[1.10,1.03,1.13,1.15,1.015,1.11][k]+.027*bulge;
   depth=.945+.025*wave;
  }
  const guide=braid?null:napeGuides[k];
  const delta=guide&&guide[j-(rows.length-1-guide.length)];
  for(const i of rows[j]){
   const a=V().fromBufferAttribute(position,i),r=V().subVectors(a,p);
   const d=r.dot(wide),z=r.dot(flat);
   const ridge=.00135*(1-Math.min(1,d*d/.000325))*Math.sin(13*t+k);
   // Flatten the lit face into a softly bevelled ribbon, keeping a round
   // outer lip and a thinner folded edge on the underside.
   const lip=braid?roll*Math.min(1,Math.abs(d)/.015):0;
   const b=target.clone().add(r).addScaledVector(axis,d*slope).addScaledVector(wide,d*(width-1)+lip*z*.59)
    .addScaledVector(flat,z*(depth-1)+ridge+d*roll+(braid?.0018*Math.tanh(z*166):0));
   a.lerp(b,gain);
   offsetMm(a,delta,side);
   position.setXYZ(i,a.x,a.y,a.z)
  }
 }
}

function dressWisps(rows,centres,position,side,k,cap,landing){
 for(let j=1;j<rows.length;j++){
  const p=centres[j],move=V();
  let scale=1,shear=0;
  if(k===1){
   // The large overlap above the braid ends in a separate, closed disk.
   // Round the elbow and bury the tip along the first descending strand.
   offsetMm(move,wispGuides[side>0?0:1][j-5],side);
   const tuck=step(j,7,12);
   scale+=.035*step(j,2,7)*(1-tuck)-.62*tuck*(1-step(j,11,12));
   shear=step(j,6,9)*(1-step(j,10,12))
  }else if(k===2){
   // A short flyaway under the brim, fading before the collar.
   const arc=step(j,1,side>0?5.5:6.3)*(1-step(j,7,11));
   move.set(side>0?.0105:-.009,.0015,-.004).multiplyScalar(arc);
   // Follow the nearest low-motion nape lock. The little end disk is
   // fully inside the receiving surface even when the head tilts.
   move.addScaledVector(landing,step(j,8,12));
   scale-=.60*arc
  }else if(k===3){
   const tuck=step(j,5,10)*(1-step(j,10,12));
   const arc=step(j,2,6)*(1-step(j,6,10));
   move.x+=side*(.007*arc-.008*tuck);move.z+=.012*tuck;
   scale-=.38*arc+.29*tuck
  }else if(k===4){
   // Use the original fine arcs and skin, with slightly different lift on
   // each side. The first three rings and the last stay embedded.
   const bow=step(j,2,side>0?8.35:8)*(1-step(j,8,12));
   move.set(side>0?.018:-.021,side>0?.011:.009,.002).multiplyScalar(bow);
   move.z+=.009*step(j,1,4)*(1-step(j,5,8));
   scale-=(.548*step(j,1,5)+.078*bow-.13*step(j,6,9))*(1-step(j,10,12))
  }else continue;
  const indices=j===12&&cap?rows[j].concat(cap):rows[j];
  for(const i of indices){
   const a=V().fromBufferAttribute(position,i).lerp(p,1-scale);
   if(shear){
    a.z+=side*(a.x-p.x)*.6*shear;
    a.x-=(a.x-p.x)*.48*shear;
    a.y-=(a.y-p.y)*.48*shear
   }
   if(k===1&&j>=7&&j<12){
    const lip=step(j,7,10)*(1-step(j,11,12));
    const x=(a.x-p.x)*side;
    a.x-=side*.73*x*lip;
    a.y+=x*.59*lip
   }
   a.add(move);
   position.setXYZ(i,a.x,a.y,a.z)
  }
 }
}

// Insert a longitudinal ring, without modifying either end or any cap.
// Skin influences are combined by joint, never by their slot in a vertex.
function subdivide(g,paths){
 const {position,uv,skinIndex,skinWeight}=g.attributes,attr={};
 for(const [name,a] of Object.entries(g.attributes))attr[name]=Array.from(a.array);
 function midpoint(a,b,c,d){
  const i=attr.position.length/3;
  for(let k=0;k<3;k++){
   const at=j=>position.getComponent(j,k);
   attr.position.push((9*(at(b)+at(c))-at(a)-at(d))/16)
  }
  attr.normal.push(0,0,0);
  attr.uv.push(uv.getX(b),(uv.getY(b)+uv.getY(c))/2);
  const weights=new Map();
  for(const v of [b,c])for(let k=0;k<4;k++){
   const joint=skinIndex.getComponent(v,k),w=skinWeight.getComponent(v,k);
   if(w)weights.set(joint,(weights.get(joint)||0)+w/2)
  }
  const joints=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4);
  const sum=joints.reduce((s,e)=>s+e[1],0);
  for(let k=0;k<4;k++){
   attr.skinIndex.push(joints[k]?.[0]||0);
   attr.skinWeight.push((joints[k]?.[1]||0)/sum)
  }
  return i
 }
 const strip=new Uint8Array(position.count),idx=[],faces=g.index.array;
 for(const [id,rows] of paths.entries()){
  if(id>=6&&id<18)continue;
  for(const row of rows)for(const i of row)strip[i]=1;
  const dense=[rows[0]],left=id<6?id<3:id<23;
  for(let j=1;j<rows.length;j++){
   const mid=rows[j].map((i,x)=>midpoint(rows[Math.max(0,j-2)][x],rows[j-1][x],i,rows[Math.min(rows.length-1,j+1)][x]));
   for(const row of [mid,rows[j]]){
    const prev=dense[dense.length-1];
    for(let x=0;x<row.length-1;x++){
     const a=prev[x],b=row[x],c=row[x+1],d=prev[x+1];
     if(left)idx.push(a,b,c,a,c,d);
     else idx.push(a,d,c,a,c,b)
    }
    dense.push(row)
   }
  }
  paths[id]=dense
 }
 for(let i=0;i<faces.length;i+=3)if(!strip[faces[i]])idx.push(faces[i],faces[i+1],faces[i+2]);
 for(const [name,a] of Object.entries(g.attributes)){
  g.setAttribute(name,new T.BufferAttribute(new a.array.constructor(attr[name]),a.itemSize,a.normalized))
 }
 g.setIndex(idx)
}

function smoothNormals(g,paths){
 const normal=g.attributes.normal,a=V(),b=V();
 // Build a temporary face-weighted field. Leave the rest of the atlas
 // bit-identical, including the collar that uses the same draw call.
 let surface;
 g.deleteAttribute("normal");
 try{g.computeVertexNormals();surface=g.attributes.normal}
 finally{g.setAttribute("normal",normal)}
 for(const rows of paths)for(let j=0;j<rows.length;j++){
  const row=rows[j];
  for(const [x,i] of row.entries()){
   a.fromBufferAttribute(surface,i).multiplyScalar(2);
   for(const r of [rows[j-1],rows[j+1]])if(r)a.add(b.fromBufferAttribute(surface,r[x]));
   a.normalize();normal.setXYZ(i,a.x,a.y,a.z)
  }
  const l=row[0],r=row[row.length-1];
  a.fromBufferAttribute(normal,l).add(b.fromBufferAttribute(normal,r)).normalize();
  for(const i of [l,r])normal.setXYZ(i,a.x,a.y,a.z)
 }
 normal.needsUpdate=true
}

function refinePlaits(root){
 const g=root.getObjectByName("Atlas_Weave")?.geometry;
 if(!isRefined(g)||prepared.has(g)||Object.keys(g.morphAttributes).length)return false;
 const {position,uv}=g.attributes,paths=hairRows(g);
 if(Object.keys(g.attributes).length!==5||paths.some((rows,id)=>{
  const nape=id>=6&&id<18;
  return rows.length!==(id<6?58:nape?27:13)||rows.some(r=>r.length!==(nape?17:9))
 }))return false;
 const centres=paths.map(rows=>rows.map(row=>centre(position,row)));
 const ends=[19,20,24,25].map(id=>{
  const p=centres[id][12],cap=[],tmp=V();
  for(let i=0;i<uv.count;i++)if(uv.getY(i)>.97&&uv.getX(i)>.45&&uv.getX(i)<.85&&
    tmp.fromBufferAttribute(position,i).distanceToSquared(p)<.003**2)cap.push(i);
  return cap
 });
 if(ends.some(cap=>cap.length!==9))return false;
 for(let s=0;s<2;s++){
  const first=s*3,side=s?-1:1;
  const spine=centres[first].map((p,j)=>p.clone().add(centres[first+1][j]).add(centres[first+2][j]).divideScalar(3));
  for(let k=0;k<3;k++)dress(paths[first+k],centres[first+k],position,side,k,spine);
  for(let k=0;k<6;k++){
   const id=6+s*6+k;
   dress(paths[id],centres[id],position,side,k)
  }
  const landing=centre(position,paths[11+s*6][22]).sub(centres[20+s*5][12]);
  for(let k=1;k<5;k++){
   const id=18+s*5+k;
   dressWisps(paths[id],centres[id],position,side,k,k<=2?ends[s*2+k-1]:null,landing)
  }
 }
 subdivide(g,paths);smoothNormals(g,paths);
 g.computeBoundingBox();g.computeBoundingSphere();
 prepared.set(g,paths);
 return true
}
// The shoulder and neck fit runs after the strip remesh. Relight that
// shape, and return the original attribute along with the bind positions.
function fitGatheredNormals(g){
 const rows=prepared.get(g);
 if(!rows)return;
 const normals=g.attributes.normal;
 g.setAttribute("normal",normals.clone());
 smoothNormals(g,rows.slice(6,18));
 return ()=>g.setAttribute("normal",normals)
}
module.exports={refinePlaits,hairRows,fitGatheredNormals};
