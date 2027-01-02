"use strict";
const T=require("three");
const {triTable}=require("three/examples/jsm/objects/MarchingCubes.js");

// The liquid is an implicit union. A cell that has no non-negative
// corner cannot generate a triangle. Keep just the occupied x span on
// each grid row; disconnected drops can widen a span, never shrink it.
function createSurface(n,material,base){
 const rows=n*n,mid=n/2,d=2/n,capacity=3*Math.ceil(rows*6.5);
 const pos=new Float32Array(3*capacity),norm=new Float32Array(pos.length);
 const geometry=new T.BufferGeometry();
 geometry.setAttribute("position",new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
 geometry.setAttribute("normal",new T.BufferAttribute(norm,3).setUsage(T.DynamicDrawUsage));
 geometry.boundingSphere=new T.Sphere(new T.Vector3(),1);
 const mesh=new T.Mesh(geometry,material);
 mesh.frustumCulled=false;
 const field=new Float32Array(base.length);
 const lo=new Uint16Array(rows),hi=new Uint16Array(rows);
 const baseLo=new Uint16Array(rows).fill(n),baseHi=new Uint16Array(rows);
 for(let row=0;row<rows;row++)for(let x=0;x<n;x++){
  if(base[row*n+x]>=0){
   baseLo[row]=Math.min(x,baseLo[row]);
   baseHi[row]=x
  }
 }
 function reset(){
  field.set(base);
  lo.set(baseLo);hi.set(baseHi)
 }
 function extend(row,x){
  if(x<lo[row])lo[row]=x;
  if(x>hi[row])hi[row]=x
 }
 // Three's cell numbering, with every edge traversed in its positive
 // direction. Two z slices suffice to reuse shared vertices in scan order.
 const axis=[0,1,0,1,0,1,0,1,2,2,2,2],step=[1,n,rows];
 const dx=[0,1,0,0,0,1,0,0,0,1,1,0];
 const dy=[0,0,1,0,0,0,1,0,0,0,1,1];
 const dz=[0,0,0,0,1,1,1,1,0,0,0,0];
 const baseOffset=dx.map((x,i)=>x+n*dy[i]+rows*dz[i]);
 const cache=new Int32Array(rows*6),coord=Float64Array.from({length:n},(_,i)=>(i-mid)/mid);
 function gradient(a,b,k,t){
  const u=Math.fround(field[a-k]-field[a+k]),v=Math.fround(field[b-k]-field[b+k]);
  return u+(v-u)*t
 }
 function update(){
  let out=0;
  cache.fill(-1);
  for(let z=1;z<n-2;z++){
   const dirty=(1-(z&1))*rows*3;
   cache.fill(-1,dirty,dirty+rows*3);
   for(let y=1;y<n-2;y++){
    const r=z*n+y,s=r+n;
    const first=Math.max(1,Math.min(lo[r],lo[r+1],lo[s],lo[s+1])-1);
    const last=Math.min(n-3,Math.max(hi[r],hi[r+1],hi[s],hi[s+1]));
    for(let x=first;x<=last;x++){
     const q=r*n+x,h=q+rows;
     const mask=(field[q]<0)|((field[q+1]<0)<<1)|((field[q+n+1]<0)<<2)|((field[q+n]<0)<<3)|
      ((field[h]<0)<<4)|((field[h+1]<0)<<5)|((field[h+n+1]<0)<<6)|((field[h+n]<0)<<7);
     if(mask===0||mask===255)continue;
     for(let i=mask*16;triTable[i]>=0;i++){
      const edge=triTable[i],dir=axis[edge],a=q+baseOffset[edge];
      const key=3*(a%(rows*2))+dir,src=cache[key];
      if(src<0){
       cache[key]=out;
       const b=a+step[dir],t=-field[a]/(field[b]-field[a]),u=t*d;
       pos[out]=coord[x+dx[edge]]+(dir===0?u:0);
       pos[out+1]=coord[y+dy[edge]]+(dir===1?u:0);
       pos[out+2]=coord[z+dz[edge]]+(dir===2?u:0);
       norm[out]=gradient(a,b,1,t);
       norm[out+1]=gradient(a,b,n,t);
       norm[out+2]=gradient(a,b,rows,t)
      }else{
       pos[out]=pos[src];pos[out+1]=pos[src+1];pos[out+2]=pos[src+2];
       norm[out]=norm[src];norm[out+1]=norm[src+1];norm[out+2]=norm[src+2]
      }
      out+=3
     }
    }
   }
  }
  if(out>pos.length)throw RangeError("Water surface exceeded its vertex budget");
  mesh.count=out/3;
  geometry.setDrawRange(0,mesh.count);
  for(const a of [geometry.attributes.position,geometry.attributes.normal]){
   a.clearUpdateRanges();a.addUpdateRange(0,out);a.needsUpdate=true
  }
 }
 return {mesh,field,reset,extend,update}
}
module.exports={createSurface};
