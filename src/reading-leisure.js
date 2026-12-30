"use strict";
const clamp=n=>Math.min(1,Math.max(0,n));
const ease=t=>(t=clamp(t),t*t*(3-2*t));
function createLeisure(random=Math.random){
 let rest=0,start=0,wait=8+random()*4,action="",time=0,weight=0,prev="",turns=[],cycle=0;
 const sample={read:0,sleep:0,stretch:0,turn:0,fold:0,sigh:0,lid:0,reach:0,time:0};
 function wake(){rest=0;start=0;wait=8+4*random()}
 function step(dt,allowed,night,leaf){
  if(!allowed){if(rest>0)wake()}else rest+=dt;
  if(!action&&rest>=wait){
   const v=random();
   action=night&&prev!=="sleep"&&v<.29?"sleep":prev!=="stretch"&&v>.74?"stretch":"read";
   cycle=action==="read"?7.6+random()*2.4:action==="sleep"?5.6:3.7;
   turns=[[1.83,1,1],[3.14,random()<.38?-1:1,random()<.47?1:2],[4.93,random()<.55?-1:1,random()<.73?1:3]];
   if(random()<.36)turns.push([6.23,1,0]);
   time=0;start=1
  }
  if(action){
   time+=dt;
   if(time>=cycle-.99)start=0;
   weight=clamp(weight+dt*(start?.94:allowed&&rest>2?-1.04:-2.46));
   if(weight===0){prev=action;action="";wake()}
  }
  const a=ease(weight),h=(b,e)=>ease((time-b)/(e-b));
  sample.read=action==="read"?a:0;sample.stretch=action==="stretch"?a:0;sample.sleep=action==="sleep"?a:0;
  sample.time=time;sample.reach=sample.read*h(.08,.88)*(1-h(1.45,2.23)*.36);
  sample.turn=sample.read*h(.61,1.93);
  if(action==="read"&&start&&turns.length&&time>=turns[0][0]){
   const [,dir,n]=turns.shift();if(n)leaf(dir,n)
  }
  sample.fold=sample.read*(cycle>8.45?h(5.94,6.88):0);
  sample.sigh=sample.sleep*h(1.64,2.45)*(1-h(2.48,3.6))+sample.fold*h(6.77,7.26);
  sample.lid=sample.sleep*(.36+.64*h(.72,1.54)*(1-h(3.03,4.24)))+sample.fold*h(6.95,7.36);
  return sample
 }
 return {wake,step}
}
function reaction(last,random=Math.random){
 const r=random();
 // A nod may repeat. Larger movements get a one-turn cooldown.
 if(r<.57)return 1;
 const type=r<.78?3:r<.92?2:4;
 return last===type?1:type
}
module.exports={createLeisure,reaction};
