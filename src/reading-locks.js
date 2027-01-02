"use strict";
const T=require('three');
const refined=new WeakSet();

// F08 has a separate UV island for each end disk. Include all 56 disks in
// the same rest-pose deformation as their shells, including loose wisps.
function isGatheredHair(u,v){
 return (v>.0105&&v<.5315)||(v>.5445&&v<.7675)||(v>.7855&&v<.9895&&u>.45&&u<.85)
}

// F08 has twelve individual nape locks. Subdivide these UV islands once, before
// the dynamics pass creates its morph attributes. Leave the rest of the atlas alone.
function refineLocks(root){
 const g=root.getObjectByName("Atlas_Weave")?.geometry;
 if(!g?.index||g.groups.length||Object.keys(g.morphAttributes).length)return false;
 const {uv,position,skinIndex,skinWeight,normal}=g.attributes;
 if(!uv||!position||!normal||!skinIndex||!skinWeight||position.count!==8888)return false;
 const rings=Array.from({length:12},()=>new Map()),owner=new Uint8Array(uv.count);
 for(let i=0;i<uv.count;i++){
  const y=uv.getY(i);if(y<.5445||y>.7435)continue;
  const id=Math.floor(uv.getX(i)/.0825),r=rings[id];
  if(!r||skinIndex.getX(i)!==6||skinWeight.getX(i)!==1)return false;
  owner[i]=id+1;if(!r.has(y))r.set(y,[]);r.get(y).push(i)
 }
 // Each pair of locks feeds a different strand of the first plait.
 // Read the original ring centres and skinning rather than pinning the
 // six tips to a single point in head space.
 const roots=Array.from({length:6},()=>new Map());
 for(let i=0;i<uv.count;i++){
  const v=uv.getY(i),id=Math.floor(uv.getX(i)/.165);
  if(v<.0105||v>.15||!roots[id])continue;
  const r=roots[id];
  if(!r.has(v))r.set(v,[]);
  r.get(v).push(i)
 }
 const plaits=roots.map(r=>[...r].sort((a,b)=>a[0]-b[0]).map(([,indices])=>{
  const p=new T.Vector3(),w=new T.Vector3();
  // U wraps around each ring. Skip its repeated seam vertex.
  indices.sort((a,b)=>uv.getX(a)-uv.getX(b));
  for(const i of indices.slice(1))p.add(w.fromBufferAttribute(position,i));
  p.divideScalar(indices.length-1);
  return {p,indices}
 }));
 if(plaits.some(r=>r.length<14))return false;
 const idx=[],old=g.index.array,caps=new Map();
 const cap=v=>v>.7485&&v<.7675;
 for(let i=0;i<old.length;i+=3){
  const a=old[i],b=old[i+1],c=old[i+2];
  if(owner[a]!==owner[b]||owner[b]!==owner[c])return false;
  if(cap(uv.getY(a))){
   if(!cap(uv.getY(b))||!cap(uv.getY(c)))return false;
   if(!caps.has(a))caps.set(a,[]);
   caps.get(a).push([b,c])
  }else if(!owner[a])idx.push(a,b,c)
 }
 if(caps.size!==24||old.length-idx.length!==12*13*8*6+24*8*3)return false;
 // Join by original position, never by UV or a fixed vertex number. Each
 // old cap edge maps to two new rim edges. Preserve both UV islands.
 const originalKey=i=>[position.getX(i),position.getY(i),position.getZ(i)].join(',');
 const rim=new Map();
 const arrays={};
 for(const [key,attr] of Object.entries(g.attributes))arrays[key]=Array.from(attr.array);
 const seam=[];
 const midway=(a,b,c,d)=>(9*(b+c)-a-d)/16;
 for(const [id,map] of rings.entries()){
  const grid=[...map].sort((a,b)=>a[0]-b[0]).map(([,r])=>r.sort((i,j)=>uv.getX(i)-uv.getX(j)));
  if(grid.length!==14||grid.some(r=>r.length!==9))return false;
  const side=id<6?1:-1,k=id%6,phase=1.83*k+side*.36;
  // Stagger crossings, spread the inner sweep over the nape and tuck
  // the ends below the braid surface. Coordinates of the bows are in mm.
  const [strand,last,dx,dy,dz]=[
   [1,8,-4,0,-5],[2,9,3,1,-8],[2,13,0,-3,-12],
   [0,13,4,-1,-3],[0,8,1,-3,-4],[0,11,3,1,-3]
  ][k];
  const chain=plaits[strand+(id<6?0:3)];
  // Position and skin must use the same fractional sample on the plait.
  // Nearest-ring weights make the tip double back during a fast turn.
  const baseBone=side>0?7:10;
  const shares=chain.map(({indices})=>{
   let w=0;
   for(const i of indices)for(let c=0;c<4;c++)
    if(skinIndex.getComponent(i,c)===baseBone)w+=skinWeight.getComponent(i,c);
   return w/indices.length
  });
  const rows=[];
  for(let y=0;y<=26;y++){
   const iy=y>>1,t=y/26,weight=Math.sin(t*Math.PI),row=[];
   const along=(i,d)=>{
    const coord=j=>position.array[3*grid[Math.max(0,Math.min(13,j))][(i+8)%8]+d];
    return y%2?midway(coord(iy-1),coord(iy),coord(iy+1),coord(iy+2)):coord(iy)
   };
   const mid=[0,0,0];
   for(let i=0;i<8;i++)for(let d=0;d<3;d++)mid[d]+=along(i,d)/8;
   const bend=weight*(.004*Math.sin(t*6+phase)+.002);
   const u=T.MathUtils.smoothstep(t,k===4?.61:.53,1);
   const arc=4*u*(1-u),r=Math.max(0,last-(1-t)*17);
   const share=T.MathUtils.lerp(shares[Math.floor(r)],shares[Math.ceil(r)],r%1)*T.MathUtils.smoothstep(t,.64,.99);
   const gather=T.MathUtils.smoothstep(t,.74,.995);
   const reach=s=>s*(1-s)*(1-s)*3;
   const curl=reach(u)*.014;
   const end=new T.Vector3().lerpVectors(chain[Math.floor(r)].p,chain[Math.ceil(r)].p,r%1);
   // Let the prominent ridge roll around the first crossover.
   const ridge=[.008,.013,.014,.015,.006,.011][k]*4*gather*(1-gather);
   const across=side*(.001*arc*dx+(k===0?-.006*weight:0));
   const overlap=(k===0?-.011:k===1?-.004:0)*weight*weight;
   const pull=[across+side*bend*(1-u),.001*arc*dy+overlap,.001*arc*dz-(1-u)*weight*(.005+.0025*Math.cos(phase+5*t))];
   const centre=['x','y','z'].map((key,d)=>mid[d]*(1-u)+end[key]*u+pull[d]);
   centre[0]+=side*ridge*(k===3||k===5?.91:k===1?-.56:-.22);
   centre[2]-=curl*(k===2?1:.35)+ridge*(k===5?-.54:k===3?.22:1);
   centre[1]+=ridge*(k===3?.15:k===2?.48:-.21);
   for(let x=0;x<=16;x++){
    const ix=x>>1,src=grid[iy][ix],v=x%2||y%2?arrays.position.length/3:src;
    if(v!==src)for(const [key,a] of Object.entries(g.attributes)){
     for(let l=0;l<a.itemSize;l++)arrays[key].push(a.array[src*a.itemSize+l])
    }
    const angle=x*Math.PI/8;
    const relief=(1-gather*.65)*(1+weight*(.082*Math.cos(angle*3+t*4+phase)+.055*Math.sin(2*angle-t*5)+.08));
    for(let d=0;d<3;d++){
     const at=i=>along(i,d);
     const value=x%2?midway(at(ix-1),at(ix),at(ix+1),at(ix+2)):at(ix);
     arrays.position[3*v+d]=centre[d]+(value-mid[d])*relief
    }
    arrays.skinIndex[4*v+1]=share>0?baseBone:0;
    arrays.skinWeight[4*v]=1-share;
    arrays.skinWeight[4*v+1]=share;
    arrays.uv[2*v]=T.MathUtils.lerp(uv.getX(grid[iy][0]),uv.getX(grid[iy][8]),x/16);
    arrays.uv[2*v+1]=T.MathUtils.lerp(uv.getY(grid[0][ix]),uv.getY(grid[13][ix]),t);
    row.push(v)
   }
   seam.push([row[0],row[16]]);rows.push(row);
   if(y===0||y===26)for(let x=0;x<16;x+=2)rim.set(originalKey(row[x]),{row,x});
   if(y)for(let x=0;x<16;x++){
    const a=rows[y-1][x],b=row[x],c=row[x+1],d=rows[y-1][x+1];
    // The second half of the atlas is mirrored.
    if(side>0)idx.push(a,b,c,a,c,d);
    else idx.push(a,c,b,a,d,c)
   }
  }
 }
 // Reuse the disk centres and the original eight rim UVs. Match the
 // position and skin of each duplicate exactly before morphs are built.
 function attach(dst,src){
  for(const name of ['position','skinIndex','skinWeight']){
   const a=arrays[name],n=g.attributes[name].itemSize;
   for(let j=0;j<n;j++)a[n*dst+j]=a[n*src+j]
  }
 }
 for(const [centre,edges] of caps){
  if(edges.length!==8)return false;
  const mid=[0,0,0];
  for(const [b,c] of edges){
   const l=rim.get(originalKey(b)),r=rim.get(originalKey(c));
   if(!l||!r||l.row!==r.row)return false;
   const step=(r.x-l.x+16)%16;
   if(step!==2&&step!==14)return false;
   const half=l.row[(l.x+(step===2?1:15))%16],extra=arrays.position.length/3;
   for(const [name,attr] of Object.entries(g.attributes)){
    const n=attr.itemSize;
    for(let j=0;j<n;j++)arrays[name].push(name==='uv'?(attr.array[b*n+j]+attr.array[c*n+j])*.5:arrays[name][half*n+j])
   }
   attach(b,l.row[l.x]);attach(centre,l.row[l.x]);
   for(let j=0;j<3;j++)mid[j]+=(arrays.position[3*b+j]+arrays.position[3*half+j])/16;
   idx.push(centre,b,extra,centre,extra,c)
  }
  for(let j=0;j<3;j++)arrays.position[3*centre+j]=mid[j]
 }
 for(const [key,a] of Object.entries(g.attributes)){
  g.setAttribute(key,new T.BufferAttribute(new a.array.constructor(arrays[key]),a.itemSize,a.normalized))
 }
 g.setIndex(idx);g.computeVertexNormals();
 const n=g.attributes.normal,tmp=new T.Vector3(),alt=new T.Vector3();
 for(let i=0;i<owner.length;i++)if(!owner[i]&&!cap(uv.getY(i)))n.setXYZ(i,normal.getX(i),normal.getY(i),normal.getZ(i));
 for(const [a,b] of seam){
  tmp.fromBufferAttribute(n,a).add(alt.fromBufferAttribute(n,b)).normalize();
  n.setXYZ(a,tmp.x,tmp.y,tmp.z);n.setXYZ(b,tmp.x,tmp.y,tmp.z)
 }
 g.computeBoundingBox();g.computeBoundingSphere();refined.add(g);return true
}
module.exports={refineLocks,isRefined:g=>refined.has(g),isGatheredHair};
