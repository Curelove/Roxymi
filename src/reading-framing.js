"use strict";

// Keep the floating catalogue within reach when the reader turns the
// character. The camera never follows an individual swinging strand.
const unit=value=>Math.max(0,Math.min(1,value));
function smooth(value){
 const t=unit(value);
 return t*t*(3-2*t)
}
function follow(value,target,speed,dt){
 const next=target+(value-target)*Math.exp(-dt*speed);
 return Math.abs(next-target)<.0001?target:next
}

function createFolioFraming(reduced){
 let turn=0,bias=0;
 return {
  // Vertical scene span (metres), horizontal centre (viewport fraction)
  // and vertical shift of the book (metres). Reuse these values each frame.
  extraSpan:0,centreShift:0,lift:0,opening:0,
  reduceMotion(v){reduced=v},
  step(dt,aspect,angle,spin,wide,weight){
   // Use the requested and displayed headings so a quick reversal through
   // the front does not send the book back across the face. Positive turns
   // put most of the braid to the left, next to the title. Leave it room.
   const target=weight*smooth((.972-Math.min(Math.cos(angle),Math.cos(spin)))/.59);
   const right=target*smooth(1-.96*Math.min(Math.sin(angle),Math.sin(spin)));
   turn=reduced?target:follow(turn,target,target>turn?14:6.8,dt);
   bias=reduced?right:follow(bias,right,9.5,dt);
   const close=1-wide;
   const pressure=unit((2.065-aspect)/.85);
   this.opening=close*turn;
   this.extraSpan=.27*close*(.48*turn+.52*bias)*pressure*Math.sqrt(pressure);
   this.centreShift=close*(.17*turn+.83*bias)*Math.min(.098,.165*pressure);
   this.lift=.032*bias*close
  },
  pageX(home,scale,aspect,span,viewX,camX,camZ,pageZ){
   if(this.opening===0)return home;
   // Project the right margin onto the page plane. Allow for the angled
   // cover and the lateral camera offset. Preserve the original book size.
   const depth=pageZ/camZ;
   const edge=(.982-viewX)*span*aspect*(1-depth)-.202*scale+camX*depth;
   return home+this.opening*Math.max(0,Math.min(.492,edge)-home)
  }
 }
}

module.exports={createFolioFraming};
