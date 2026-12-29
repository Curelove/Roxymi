"use strict";
// Freeze the spacing measured at pointer-down. Replacing the selection changes
// the projection. Re-measuring during a stroke would make the row accelerate.
function startStroke(x, spacing, time, limit) {
 const pitch=Math.max(26, spacing), span=Math.max(0,limit-1);
 let index=0,last=x,velocity=0,now=time;
 function sample(x,t,finish=false) {
  const ms=t-now,dx=x-last;
  if(ms>0)velocity=ms>105?0:dx===0?velocity*Math.exp(-ms/52):.4*velocity+.6*(-dx/(pitch*ms));
  now=t;last=x;
  const u=(x0-x)/pitch, absolute=Math.round(u),delta=absolute-index;
  index=absolute;
  const coast=finish&&Math.abs(u)>.32?Math.sign(velocity)*Math.min(1.65,Math.abs(velocity)*84):0;
  const to=finish?Math.round(u+coast):index;
  return {delta:span?delta:0,offset:span?index-u:0,coast:span?Math.max(-span,Math.min(span,to-index)):0}
 }
 const x0=x;
 return sample
}
module.exports={startStroke};
