"use strict";
const {releaseAt}=require("./reading-sheet.js");
const {pagePhase}=require("./reading-page-gesture.js");
const clamp=n=>Math.min(1,Math.max(0,n));
const ease=t=>(t=clamp(t),t*t*(3-2*t));
// Keep the hand, the animated paper and the reader's attention on one
// clock. "stroke" runs from 0 at lift-off to 1 when the paper settles.
// Negative values are the approach. A wake cancels unstarted turns.
function createLeisure(random=Math.random){
 let rest=0,wait=8+random()*4,action="",time=0,prev="",cycle=0,elapsed=0;
 let turns=[],index=0,lastCount=-1,closeAt=0,sleepCool=0,windCool=0,stop=null;
 const sample={read:0,sleep:0,stretch:0,turn:0,fold:0,sigh:0,lid:0,reach:0,press:0,pat:0,time:0,
  direction:1,stroke:-2,scan:0,exit:0,wind:false};
 function wake(){
  rest=0;wait=8+4*random();
  if(action&&!stop)stop={at:elapsed,weight:sample[action],hand:sample.reach}
 }
 function begin(night){
  const v=random();
  action=night&&!sleepCool&&v<.22?"sleep":prev!=="stretch"&&v>.76?"stretch":"read";
  if(sleepCool)sleepCool--;
  if(action==="sleep")sleepCool=3;
  time=elapsed=0;index=0;turns=[];closeAt=0;stop=null;
  if(action==="read"){
   const style=random();
   let count=style<.19?0:style<.59?1:style<.91?2:3;
   if(count===lastCount)count=count===1?(random()<.52?2:0):1;
   let at=2.38+random()*1.04;
   for(let i=0;i<count;i++){
    const dir=random()<(i ? .42 : .24)?-1:1,duration=1.24+random()*.32;
    turns.push({at,dir,duration,started:false});
    at+=duration+2.56+random()*1.64
   }
   // A loose leaf may spring back when she lets it go. No phantom hand,
   // no extra turn while a second stroke or a wake is already in flight.
   if(windCool)windCool--;
   else if(count===1&&lastCount!==2&&turns[0].dir>0&&random()<.045){
    const start=turns[0].at+turns[0].duration;
    turns.push({at:start+1.16,dir:-1,duration:1.02+random()*.16,wind:true,started:false});
    windCool=4
   }
   lastCount=turns.length;
   const last=turns.at(-1);
   const finish=last?last.at+last.duration+1.17+random()*1.9:3.77+random()*2.4;
   if(random()<.56)closeAt=finish;
   cycle=finish+(closeAt?1.43:0)+1.18
  }else cycle=action==="sleep"?5.6+random()*1.1:3.5+random()*1.2
 }
 function step(dt,allowed,night,leaf){
  if(!allowed){if(rest>0)wake()}else rest+=dt;
  if(!action&&rest>=wait)begin(night);
  elapsed+=dt;
  if(action&&!stop)time=elapsed;
  const h=(b,e)=>ease((time-b)/(e-b)),withdraw=stop?elapsed-stop.at:0;
  const a=stop?stop.weight*(1-ease((withdraw-(stop.hand ? .22 : 0))/(stop.hand ? .43 : .56))):
   h(0,1.04)*(1-h(cycle-1.13,cycle));
  if(action&&a===0){
   prev=action;action="";stop=null;turns=[];wake()
  }
  const s=sample;
  s.exit=stop?withdraw:0;
  s.time=time;s.read=action==="read"?a:0;s.stretch=action==="stretch"?a:0;s.sleep=action==="sleep"?a:0;
  s.turn=s.read*h(.22,1.43);
  s.press=s.pat=s.reach=s.scan=0;s.stroke=-2;s.direction=1;s.wind=false;
  if(s.read){
   let next=turns[index];
   if(next&&time>=next.at+next.duration+1.14)next=turns[++index];
   if(next){
    const {at,duration,dir,wind}=next,t=(time-at)/duration,end=at+duration;
    const u=wind?t:pagePhase(t,dir);
    s.direction=dir;s.stroke=u;
    if(wind){
     s.wind=true;
     s.scan=dir*h(at,at+.19)*(1-2*ease((u-.28)/.46))*(1-ease((u-.88)/.45))
    }else{
     // First lift the page from one side. The fingers slip past the
     // lower edge before pressing on the other side, then ease away.
     s.reach=h(at-1.14,at-.13)*(1-h(end+.165,end+1.13));
     if(stop)s.reach*=1-ease((withdraw-.047)/.50);
     const grip=s.reach*(stop?1-ease(withdraw/.128):1);
     s.press=grip*h(at-.32,at-.13)*(1-ease((u-releaseAt(dir))/.15));
     s.pat=grip*ease((u-(dir>0 ? .73 : .67))/.17)*(1-h(end+(dir>0 ? .085 : .11),end+.25));
     s.scan=dir*h(at-1.18,at-.63)*(1-2*ease((u-.21)/.52))*(1-ease((u-.94)/.45))
    }
    if(!stop&&u>=0&&!next.started){
     next.started=true;
     if(wind)leaf(dir,duration,"wind");
     else leaf(dir,duration)
    }
   }
  }
  s.fold=closeAt?s.read*h(closeAt,closeAt+.84):0;
  s.sigh=s.sleep*h(1.64,2.45)*(1-h(2.48,3.6));
  s.lid=s.sleep*(.36+.64*h(.72,1.54)*(1-h(3.03,4.24)));
  return s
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
