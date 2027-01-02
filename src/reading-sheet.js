"use strict";
const width=.155,height=.215,open=.19,columns=28,rows=10;
// A developable surface with the apex beyond the top of the gutter.
// Lines from that point remain straight. Length is preserved and the
// bottom corner gets ahead of the top without stretching the spine.
const releaseAt=direction=>direction>0 ? .32 : .36;
function sheetPoint(phase,side,r,out){
 // A broad sweep lets the top follow later. The closer pinch in the
 // opposite direction rolls the paper early and flattens it on landing.
 const apex=side>0 ? .57 : .519;
 const bend=(side>0 ? .764 : .817)*Math.sin(Math.PI*phase)*
  (1+(side>0 ? -.19 : .165)*Math.cos(Math.PI*phase));
 const a=open+(Math.PI-2*open)*phase+bend;
 const k=2*apex*bend/width,omega=Math.sqrt(1+k*k);
 const d=apex-out.y,span=width*r,R=Math.hypot(d,span);
 const t=omega*Math.atan2(span,d),s=Math.sin(t)/omega,c=(1-Math.cos(t))/(omega*omega);
 const x=R*s,z=-k*R*c,co=Math.cos(a),si=Math.sin(a);
 out.x=side*(.00015+x*co-z*si);
 out.z=.01224+x*si+z*co;
 out.y=apex-R*(1-c);
 return side*(a+Math.atan2(-k*(span*c+d*s),span*s+d*Math.cos(t)))
}
function bendSheet(pos,phase,side,colors){
 const point={};
 const shade=Math.sin(Math.PI*phase);
 for(let j=0,i=0;j<=rows;j++)for(let col=0;col<=columns;col++,i++){
  point.y=height*(.5-j/rows);
  const angle=sheetPoint(phase,side,col/columns,point);
  pos.setXYZ(i,point.x,point.y,point.z);
  if(colors){
   const tint=shade*(.076+.125*(1-Math.abs(Math.cos(angle))));
   colors.setXYZ(i,1-tint*.79,1-tint,1-tint*1.16)
  }
 }
 pos.needsUpdate=true;
 if(colors)colors.needsUpdate=true
}
module.exports={sheetPoint,bendSheet,releaseAt,columns,rows};
