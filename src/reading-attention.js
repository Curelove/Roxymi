"use strict";
const {sheetPoint}=require("./reading-sheet.js");
const clamp=(v,low=0,high=1)=>Math.max(low,Math.min(high,v));
const mix=(a,b,t)=>a+(b-a)*t;
function ease(v,a,b){
 const u=clamp((v-a)/(b-a));
 return u*u*(3-2*u)
}
const hold=(v,a,b,c,d)=>ease(v,a,b)*(1-ease(v,c,d));

// Fixations along a few lines of print. Each entry is a place to stop,
// not a keyframe to interpolate through. A short return within a line
// gives the reader time to check a word before continuing.
const lines=[
 [[-.88,.36],[-.19,.27],[.47,.32],[.86,.43]],
 [[-.70,.29],[-.16,.34],[.58,.26],[.27,.22],[.81,.37]],
 [[-.84,.43],[.05,.26],[.72,.36]],
 [[-.82,.32],[-.37,.26],[.23,.42],[.74,.29]]
];
function createAttention(reduced){
 // This clock is independent of the random choices for the hands and
 // quiz reactions. A dropped frame must not consume a different gesture.
 let line=0,word=0,remain=0,scene="",clock=0,readingTime=0;
 let nextBlink=3.82,age=10,blinkId=0,close=.071,open=.13;
 let cueAge=10,noticed=false,idleAge=0,orbAge=0;
 let deskX=0,deskY=0,coverTime=0;
 const page={x:0,y:0,z:0},corner={x:0,y:0,z:0};
 const sample={x:0,y:0,near:0,blink:0,brow:0,lift:0,shine:0,point:page,orb:null,weight:0};
 function step(dt,{x,y,near,rest,desk,target,reading,quiz,tracking,nod,mood,moment,chant,phase,kind,orb}){
  const s=sample;
  s.x=x;s.y=y;s.near=near;s.weight=0;s.orb=null;
  if(reduced)return s;
  clock+=dt;age+=dt;
  const study=rest.read||0,sleep=rest.sleep||0,stretch=rest.stretch||0;
  const u=rest.stroke??-2,dir=rest.direction<0?-1:1;
  // Deliberate turns have an anticipation. A loose sheet is a surprise:
  // let it move first, then catch it with the eyes, without an extra hand.
  const wind=rest.wind===true;
  const turning=study>0&&u>(wind?.065:-.94)&&u<.88;
  const pageTurn=turning?(wind?ease(u,.065,.175):ease(u,-.94,-.76)):0;
  const ball=orb&&Number.isFinite(orb.x)&&Number.isFinite(orb.y)&&Number.isFinite(orb.z)?
   clamp(Number.isFinite(orb.weight)?orb.weight:1):0;
  const atDesk=desk>.2&&target&&!quiz&&!chant&&(target.away||0)<.03;
  const mode=ball?"orb":turning?"turn":study?"book":reading?"notes":
   !atDesk?"":!target.active?"desk":target.soft?"cover":"";
  if(tracking&&!noticed)cueAge=0;
  noticed=tracking;cueAge+=dt;
  const response=quiz&&mood?hold(moment,0,.126,.69,1.27):0;
  const change=scene!==mode;
  if(change){
   if(mode==="book"||mode==="notes"||mode==="desk"){
    // After a return, check the last word before going to the next line.
    // This keeps the landing and first fixation on the same side.
    if(scene==="turn")line=0;
    word=scene==="turn"&&dir<0?lines[0].length-1:0;
    remain=0;readingTime=0
   }
   scene=mode
  }
  let newLine=false;
  if(mode==="book"||mode==="notes"||mode==="desk"){
   readingTime+=dt;
   remain-=dt;
   if(remain<=0){
    if(readingTime>dt){
     word++;
     if(word===lines[line].length){
      line=(line+1)%lines.length;word=0;newLine=true
     }
    }
    remain+=lines[line][word][1];
    if(mode==="desk"){deskX=x;deskY=y}
   }
  }
  const stop=lines[line][word][0],row=line/3;
  const available=!desk&&!study&&!sleep&&!stretch&&!reading&&!quiz&&!phase&&!chant&&!tracking&&!ball;
  idleAge=available?idleAge+dt:0;
  orbAge=ball?orbAge+dt:0;
  const cue=tracking?hold(cueAge,0,.117,.24,.59):0;
  const glance=hold(idleAge,2.41,2.58,3.18,3.46);
  // In the open book's own frame +X is the character's right. This
  // becomes -X in front view after the book turns to face the reader.
  if(study||glance){
   const unfold=ease(rest.turn||0,.53,.96)*(1-(rest.fold||0));
   page.x=.108*stop*unfold;
   page.y=(.056-.094*row)*unfold;
   page.z=.013+.18*Math.abs(page.x);
   if(pageTurn){
    // Look at the corner before the fingers arrive. Follow the lifted
    // edge a fraction ahead, then settle on the newly exposed text.
    corner.y=dir>0?-.075:-.082;
    const lead=wind?-.025:dir>0?.055:.025;
    sheetPoint(ease(u+lead,0,1),dir,23/28,corner);
    const land=dir>0?ease(u,.36,.63):ease(u,.43,.66);
    page.x=mix(page.x,mix(corner.x,-dir*.092,land),pageTurn);
    page.y=mix(page.y,mix(corner.y,.051,land),pageTurn);
    page.z=mix(page.z,mix(corner.z,.029,land),pageTurn)
   }
   const enter=!rest.exit&&rest.time<1;
   const weight=enter?ease(study,.002,.115):ease(study,.22,.99);
   s.weight=study?weight:glance;
   if(study){
    // Fallback for hosts without the optional mesh. The 3D pass replaces
    // this estimate after the torso, paper and head have all been posed.
    s.x=mix(x,mix(.89,-page.x*5.1,unfold),weight);
    s.y=mix(y,clamp(.79-page.y*3.2,.42,1.06),weight);
    s.near=mix(near,.94,weight)
   }
  }else if(mode==="notes"){
   s.x=x-.258*stop;
   s.y=y+.16*(row-.5)
  }else if(mode==="desk"){
   // The table already sweeps a point along each line. Sample that
   // motion, otherwise two independent scans compete with one another.
   s.x=deskX;s.y=deskY
  }else if(mode==="cover"){
   // A new selection starts on the illustration. Once the cover stops,
   // glance along the line below it and then return to the artwork.
   if(change||cueAge<=dt||Math.abs(x-deskX)+Math.abs(y-deskY)>.111){
    deskX=x;deskY=y;coverTime=0
   }
   coverTime+=dt;
   const caption=hold(coverTime,.55,.64,1.38,1.51);
   s.y=y-.155*(1-caption);
   s.x=x*(1-.13*caption)+caption*(.086-.19*ease(coverTime,.93,1.02))
  }else if(quiz&&response){
   // Acknowledge the viewer before the head nods, then check the answer.
   s.x=mix(x,mood>0?.055:-.17,response);
   s.y=mix(y,mood>0?-.17:.12,response);
   s.near=mix(near,.29,response)
  }else if(!quiz&&!desk&&!chant&&phase&&(kind===0||kind===2)){
   const collect=hold(phase,0,.078,.31,.59);
   s.x=mix(x,-.75,collect);s.y=mix(y,-.34,collect)
  }
  if(ball){
   s.orb=orb;s.weight=ball
  }
  s.x=clamp(s.x,-1,1);s.y=clamp(s.y,-.54,1.07);
  // Prefer a line break or a completed glance. Keep contact and the
  // first sight of a result clear. A chant or a nap resets the interval.
  if(sleep||chant)nextBlink=clock+3.36;
  const avoid=turning||wind&&u<.88||rest.reach>.12||rest.pat>.01||study&&rest.time<.68||cueAge<.32||
   ball&&orbAge<.5||quiz&&mood&&moment<.73||phase>.13&&phase<.64;
  const boundary=newLine||idleAge>=3.25&&idleAge<3.57||change&&mode==="book";
  if(!sleep&&!chant&&!avoid&&(clock>=nextBlink||boundary&&clock>nextBlink-.65)){
   age=0;
   blinkId=(blinkId+1)%5;
   nextBlink=clock+[4.75,5.68,4.12,5.28,4.38][blinkId];
   close=.061+.005*blinkId;
   open=.115+.012*(blinkId%3)
  }
  s.blink=hold(age,0,close,close+.034,close+.034+open);
  const wake=ball?hold(orbAge,0,.136,.35,.92):0;
  const check=wind?0:pageTurn*hold(u,-.77,-.52,.12,.42);
  const surprise=wind?hold(u,.09,.196,.35,.68):0;
  const warm=nod?hold(1-nod,0,.16,.39,.94):0;
  s.brow=clamp(.57*cue+.61*warm+.68*wake+.68*response+.79*surprise-.37*check-.18*study-.39*sleep,-.65,1);
  s.lift=clamp(.21*cue+.23*wake+.25*warm+.35*surprise-.14*check-.22*sleep,-.5,.48);
  s.shine=clamp(.3*cue+.52*warm+.57*wake+.45*response+.44*surprise);
  return s
 }
 return {step,sample,reduceMotion(v){
  reduced=v;
  if(v){sample.blink=sample.brow=sample.shine=sample.lift=0;scene="";age=10;nextBlink=clock+2.36}
 }}
}
module.exports={createAttention};
