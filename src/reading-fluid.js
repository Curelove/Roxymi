"use strict";
// All distances use the main drop's rest radius. The zero set is shared by
// the large body and its satellites, including when two of them separate.
const {createSurface}=require("./reading-fluid-surface.js");
const {cos,sin,hypot,max,min,sqrt,abs,PI}=Math;
const radius=.523, bands={light:[32,4],standard:[44,6],high:[58,8]};
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const approach=(v,time)=>1/(1+Math.exp(-v*time));

function satellite(i,t,pulse=0){
 const seed=1.534+i*5.182,pace=.69+.09*(i%5)+.135*cos(seed);
 const phase=t*pace+seed*2.91;
 // Two different accelerations on the way out and on the way back.
 const wave=sin(phase+.24*sin(t*.69+seed)+.19*cos(.82*phase));
 const out=wave>=0?approach(4,wave-.29):approach(2.7,wave-.29);
 const a=2.4*i+1.8+.20*sin(phase*.71+seed)+.108*cos(t*.42+seed)+t*(i%2?-.042:.053);
 const slant=sin(phase*.57+seed)*.285;
 const size=(.070+.073*(.5+.5*cos(seed*1.3)))*(.95+.14*sin(phase*2.69));
 const d=.817+out*(.56+.076*sin(phase*.6))+.07*pulse*cos(seed+t);
 const x=cos(a),y=sin(a);
 return {x:d*x*cos(slant),y:d*y*cos(slant),z:d*sin(slant),nx:x,ny:y,
  r:size,stretch:1+.56*smooth(1-abs(d-1.125)/.26)+.11*sin(phase*3+seed)}
}

function createBody(material,level){
 const [n,count]=bands[level]||bands.standard;
 const lobes=[];
 // The vertex shader converts field units to the common fluid radius.
 const scale=2/n/radius,base=new Float32Array(n*n*n);
 for(let z=0,q=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  base[q++]=1-scale*hypot(x-n/2,y-n/2,z-n/2)
 }
 const bounds=v=>max(1,min(n-2,Math.floor(v/scale+n/2)));
 const {mesh,field,reset,extend,update}=createSurface(n,material,base);
 mesh.name="Water · continuous surface";
 function join(b){
  const {x,y,z,nx,ny,r,stretch}=b;
  // Smooth union only close to the moving drop. A radially stretched
  // ellipsoid pinches down to a soft neck which can close and open again.
  const k=.183+r*.48,box=(r+k)*max(1,stretch)+scale*2;
  const loX=bounds(x-box),hiX=bounds(x+box),loY=bounds(y-box),hiY=bounds(y+box);
  const loZ=bounds(z-box),hiZ=bounds(z+box),f=1/(stretch*stretch)-1;
  for(let iz=loZ;iz<=hiZ;iz++){
   const dz=(iz-n/2)*scale-z;
   for(let iy=loY;iy<=hiY;iy++){
    const dy=(iy-n/2)*scale-y,yz=dy*dy+dz*dz;
    const row=iz*n+iy;
    let q=row*n+loX;
    for(let ix=loX;ix<=hiX;ix++,q++){
     const dx=(ix-n/2)*scale-x,p=dx*nx+dy*ny;
     const cap=r-sqrt(dx*dx+yz+f*p*p),val=field[q];
     const a=max(0,k-abs(val-cap));
     field[q]=max(val,cap)+a*a/(4*k);
     if(val<0&&field[q]>=0)extend(row,ix)
    }
   }
  }
 }
 function sample(t,pulse=0){
  reset();
  for(let i=0;i<count;i++){
   const b=satellite(i,t,pulse);
   lobes[i]=b;
   const d=hypot(b.x,b.y,b.z);
   // Once clear, its smooth daughter mesh carries the detached mass.
   // Retract the coarse core inside that skin before it leaves the neck.
   const leave=smooth((d-1.048-b.r*.48)/.246);
   if(leave<1)join({...b,r:b.r*(1-.77*leave)})
  }
  update()
 }
 return {mesh,lobes,sample,dispose:()=>mesh.geometry.dispose()}
}
module.exports={createBody,satellite,radius};
