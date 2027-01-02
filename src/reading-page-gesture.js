"use strict";
const {sheetPoint,releaseAt}=require("./reading-sheet.js");
const ease=(u,a=0,b=1)=>{
 const s=Math.max(0,Math.min(1,(u-a)/(b-a)));
 return s*s*(3-2*s)
};
const mix=(a,b,u)=>a+(b-a)*u;

// A broad sweep gets moving early. Picking up the lower left corner
// takes longer, then catches up. Keep both endpoints and their slopes.
function pagePhase(t,dir){
 if(t<=0||t>=1)return t;
 const arc=t*(1-t);
 return t+(dir>0 ? .66 : -.74)*arc*arc
}

// The same left hand works both directions. Start from a material point
// on the paper. While the index slides off the lower edge, guide the edge
// past the middle and ring fingers. Re-engage the other face as it lands.
function pageGesture(idle,point){
 const {stroke:u,direction:dir}=idle,back=dir<0,release=releaseAt(dir);
 const lift=ease(u,0,release);
 const slip=ease(u,release,back ? .505 : .475);
 const place=ease(u,back ? .545 : .64,back ? .795 : .842);
 const guide=ease(u,back ? .41 : .405,back ? .765 : .8);
 const pull=ease(u,.78,1.075);
 const clear=ease(idle.exit||0,0,.17);
 const across=mix(23/28,back ? .68 : .46,guide)+(back ? .154 : .176)*pull;
 point.y=mix(back ? -.082 : -.075,-.091,lift)-(back ? .0555 : .059)*slip+(back ? .0565 : .069)*place;
 const angle=sheetPoint(ease(u),dir,across,point);

 // Roll across the changing material normal without flipping the wrist.
 // These offsets are in book space. On the return the close pair first
 // yields to the edge, then spreads to push the corner across the gutter.
 const transfer=ease(u,release,back ? .84 : .769);
 const tilt=angle-dir*Math.PI*transfer;
 if(back){
  point.x+=-.004*ease(u,.402,.441)+.012*ease(u,.466,.624)
   +.005*ease(u,.603,.657)-.013*ease(u,.651,.712)
 }else{
  const sweep=ease(u,.373,.43)*(1-ease(u,.675,.748));
  point.x+=(.014+.0045*ease(u,.455,.51))*sweep
 }
 point.y-=.045*clear;
 // Hand-space clearance in metres, independent of the book scale.
 const cushion=mix(.002,.029,Math.max(1-ease(u,-.035,.275),ease(u,.88,1)));
 const ringLift=back ? 0 : .0038*ease(u,.625,.679)*(1-ease(u,.681,.823));
 const peel=ease(idle.exit||0,0,.128);
 const offset=.00018+Math.max(.029*peel,cushion*(1-idle.press-(idle.pat||0)))+ringLift;
 const swivel=back ? .56-.18*lift-.116*guide-.156*pull : .065+.122*lift+.265*guide;
 const pinch=back ? 1-ease(u,.28,.6) : 0;
 const fan=back ? ease(u,.375,.65) : ease(u,.12,.393)*(1-ease(u,.58,.81));
 const curls=[.57+.08*lift-.13*fan,.19+.018*lift-.014*guide,
  .03+.019*lift-.012*guide,.112-.048*fan+.03*pinch,.152-.092*fan+.054*pinch];
 return {tilt,swivel,offset,curls,spread:.097*fan-.108*pinch,clear,
  elbow:back ? .33+.15*lift-.13*guide : .33+.145*guide}
}
module.exports={pageGesture,pagePhase};
