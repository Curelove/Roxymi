"use strict";

// Both spreads share the same gutter, margins and edge colour. Nothing in
// the illustrated spread changes the active title, its score or progress.
function paper(c){
 const g=c.createLinearGradient(0,0,1024,0);
 for(const [u,tone] of [[0,"#faf0d6"],[.44,"#fff5df"],[.5,"#c4a17b"],[.59,"#fff5df"],[1,"#f9ecc7"]])g.addColorStop(u,tone);
 c.fillStyle=g;c.fillRect(0,0,1024,640);
 for(const x of [0,512]){
  c.strokeStyle="#b7965e";c.lineWidth=4;c.strokeRect(x+29,27,454,586);
  c.strokeStyle="#d3b989";c.strokeRect(x+40,38,432,564)
 }
}

function plate(c){
 paper(c);
 const tau=Math.PI*2,ink="#455c72",gold="#a9763b";
 function circle(x,y,r,fill=false){
  c.beginPath();c.arc(x,y,r,0,tau);
  if(fill)c.fill();else c.stroke()
 }
 function star(x,y,r){
  c.beginPath();
  for(let i=0;i<8;i++){
   const a=tau*i/8,d=i%2?r*.25:r;
   c.lineTo(x+d*Math.cos(a),y+d*Math.sin(a))
  }
  c.closePath();c.fill()
 }
 c.save();c.lineJoin="round";
 // An astrolabe and its inclined ring, engraved in two inks.
 c.translate(256,316);c.strokeStyle=gold;c.fillStyle=gold;
 circle(0,0,178);circle(0,0,163);circle(0,0,131);
 for(let i=0;i<48;i++){
  c.rotate(tau/48);
  c.fillRect(-1.5,164,3,i%4?5:13);
  if(i%6===0)star(0,146,i%12?7:10)
 }
 c.strokeStyle=ink;c.lineWidth=4;
 c.rotate(-.54);
 for(const tilt of [-.44,.44]){
  c.beginPath();c.ellipse(0,0,113,49,tilt,0,tau);c.stroke()
 }
 c.fillStyle=ink;star(0,0,58);circle(90,37,8,true);circle(0,0,18);
 c.restore();
 // A suspended drop and the rings it leaves on the water.
 c.save();c.translate(768,327);
 c.strokeStyle=gold;c.fillStyle=gold;c.lineWidth=3;
 for(const r of [138,91,40]){
  c.beginPath();c.ellipse(0,92,r,r*.22,0,0,tau);c.stroke()
 }
 for(const side of [-1,1]){
  star(97*side,-52,16);star(125*side,-106,7);
  circle(68*side,4,4,true)
 }
 c.lineWidth=4;c.strokeStyle=ink;c.fillStyle=ink;
 c.beginPath();c.moveTo(0,-164);
 c.bezierCurveTo(14,-101,68,-70,68,-11);
 c.bezierCurveTo(68,80,-68,80,-68,-11);
 c.bezierCurveTo(-68,-70,-14,-101,0,-164);c.stroke();
 c.beginPath();c.arc(0,-9,51,.42,1.53);c.stroke();star(-7,-35,24);
 c.restore();
 for(const x of [256,768])for(const y of [90,550]){
  c.fillStyle=gold;star(x,y,15);star(x-31,y,6);star(x+31,y,6)
 }
}

// A lifted page keeps its old face and exposes a different page beneath
// it. The other side already belongs to the destination spread.
function bindSpreads(page,panels,front,back,makePlate){
 let art=null,current=page,destination=null;
 function show(map){
  current=map;destination=null;
  for(const panel of panels)panel.map=current
 }
 function lift(side,byHand,next){
  if(!next)art??=makePlate();
  if(!byHand&&!next){
   show(page);
   front.map=back.map=art;
   return
  }
  destination=next||(current===page?art:page);
  const right=side>0;
  panels[+right].map=destination;
  front.map=right?current:destination;
  back.map=right?destination:current
 }
 function land(commit){
  if(!destination)return;
  if(commit&&destination!==art)page=destination;
  show(commit?destination:current)
 }
 function reset(){
  if(destination||current!==page)show(page)
 }
 function dispose(){
  for(const surface of [...panels,front,back])surface.map=null;
  art?.dispose()
 }
 return {lift,land,reset,dispose}
}

// Snapshot just the printed fields. A catalogue refresh can mutate an item
// in place while its outside face is still visible on the moving sheet.
const fields=["id","title","year","status","progress","total","score"];
const same=(a,b)=>a&&b&&fields.every(key=>a[key]===b[key]);
const clamp=u=>Math.max(0,Math.min(1,u));
function createPageTurns({page,panels,front,back,makePage,makePlate,print}){
 const spreads=bindSpreads(page,panels,front,back,makePlate);
 let spare=null,current=null,motion=null,queued=null,closed=false;
 function update(item,d=0){
  if(closed||!item)return;
  const entry={};
  for(const key of fields)entry[key]=item[key];
  if(!current){print(page,entry);current=entry;return}
  if(same(queued?.entry,entry))return;
  // Only the last request waits. Neither texture on a moving leaf can be
  // reused until that leaf has actually reached one of the two stacks.
  const landing=motion?.commit===false?current:motion?.entry||current;
  queued=same(landing,entry)?null:{entry,sign:d<0?-1:1}
 }
 function turn(sign=1,duration=0,mode="hand"){
  // A background progress refresh waits for the reader to look away.
  // It must not leave a grasping hand without a sheet.
  if(closed||motion||duration<=0||queued&&queued.entry.id!==current.id)return;
  motion={sign,age:0,duration,mode};
  spreads.lift(sign,true)
 }
 function land(commit){
  spreads.land(commit);
  if(commit&&motion.entry){
   current=motion.entry;
   [page,spare]=[spare,page]
  }
  motion=null
 }
 function step(dt,idle,skip,folding=0){
  if(closed)return null;
  if(skip){
   if(motion)land(motion.commit!==false);
   spreads.reset();
   if(queued){
    if(!same(current,queued.entry))print(page,queued.entry);
    current=queued.entry;queued=null
   }
   return null
  }
  // Draw the sheet flat for one frame before handing its ink to the
  // covered panel. No timer runs independently of the stage's frame clock.
  if(motion?.commit!==undefined&&dt>0)land(motion.commit);
  if(!motion&&(idle.turn||0)<.94){
   spreads.reset();
   if(queued&&dt>0&&folding<.001){
    const next=queued;queued=null;
    if(current.id===next.entry.id){
     if(!same(current,next.entry))print(page,next.entry);
     current=next.entry
    }else{
     spare??=makePage();
     print(spare,next.entry);
     motion={...next,age:0,mode:"catalogue"};
     spreads.lift(next.sign,false,spare)
    }
   }
  }
  if(!motion||motion.commit!==undefined)return motion;
  const m=motion;
  if(m.entry){
   // A quick "back" can settle this very leaf where it started. For a
   // different destination, finish the current turn a little faster.
   const returning=queued?.entry.id===current.id;
   m.age=clamp(m.age+dt*(returning?-3.8:queued?3.8:1.39));
   if(m.age===1||returning&&m.age===0)m.commit=!returning
  }else if(idle.exit){
   const u=clamp(idle.stroke),v=clamp((idle.exit-.155)/.254);
   m.age=u+(Math.round(u)-u)*v*v*(3-2*v);
   if(v===1)m.commit=u>=.5
  }else{
   // Wind uses the same clock as the hand even though reach stays zero.
   m.age=clamp(idle.stroke>=0?idle.stroke:m.age+dt/m.duration);
   if(m.age===1)m.commit=true
  }
  return m
 }
 function dispose(){
  if(closed)return;
  closed=true;spreads.dispose();page.dispose();spare?.dispose();
  queued=motion=current=null
 }
 return {update,turn,step,dispose}
}
module.exports={paper,plate,bindSpreads,createPageTurns};
