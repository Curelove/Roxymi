"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const T=require("three");
const {MarchingCubes}=require("three/examples/jsm/objects/MarchingCubes.js");
const {createSurface}=require("../src/reading-fluid-surface.js");

function sameGeometry(actual,reference){
 const count=reference.count;
 assert.equal(actual.count,count);
 assert.deepEqual(actual.geometry.drawRange,reference.geometry.drawRange);
 for(const k of ["position","normal"]){
  const a=actual.geometry.getAttribute(k),b=reference.geometry.getAttribute(k);
  assert.deepEqual(a.array.subarray(0,count*3),b.array.subarray(0,count*3),k);
  if(count)assert.deepEqual(a.updateRanges,[{start:0,count:count*3}])
 }
}
for(const n of [32,44,58]){
 test("water triangles match the full field as drops join and leave at "+n,()=>{
  const mat=new T.MeshBasicMaterial(),base=new Float32Array(n**3);
  const middle=n/2;
  for(let i=0;i<base.length;i++){
   const x=i%n,y=Math.floor(i/n)%n,z=Math.floor(i/n/n);
   base[i]=middle*.49-Math.hypot(x-middle,y-middle,z-middle)
  }
  const fast=createSurface(n,mat,base),full=new MarchingCubes(n,mat,false,false,n*n*7);
  full.isolation=0;
  function render(drops){
   fast.reset();
   for(const [x,y,z,r] of drops){
    const w=Math.ceil(r+1);
    for(let k=-w;k<=w;k++)for(let j=-w;j<=w;j++)for(let i=-w;i<=w;i++){
     const row=(k+z)*n+(j+y),q=row*n+(i+x);
     const old=fast.field[q];
     fast.field[q]=Math.max(old,r-Math.hypot(i,j,k));
     if(old<0&&fast.field[q]>=0)fast.extend(row,i+x)
    }
   }
   full.field.set(fast.field);
   full.normal_cache.fill(0);full.update();
   fast.update();
   sameGeometry(fast.mesh,full)
  }
  render([]);
  render([[5,5,5,2.2],[n-5,5,5,2.2],[n-5,n-5,n-5,2]]);
  render([[middle,middle,5,3],[middle,6,middle,2],[5,middle,middle,3]]);
  render([[2,middle,middle,.8],[n-3,2,n-3,.9]]);
  render([]);
  fast.mesh.geometry.dispose();full.geometry.dispose();mat.dispose()
 })
}
test("new and empty fluid rows do not inherit old vertices",()=>{
 const n=12,mat=new T.MeshBasicMaterial(),base=new Float32Array(n**3).fill(-1);
 const fast=createSurface(n,mat,base);
 fast.reset();
 const row=5*n+6;
 fast.field[row*n+6]=1;fast.extend(row,6);fast.update();
 assert.ok(fast.mesh.count>0);
 fast.reset();fast.update();
 assert.equal(fast.mesh.count,0);
 assert.equal(fast.mesh.geometry.drawRange.count,0);
 fast.mesh.geometry.dispose();mat.dispose()
});
