"use strict";
const T=require("three");
const clamp=t=>Math.max(0,Math.min(1,t));
const ramp=t=>{t=clamp(t);return t*t*(3-2*t)};
const fade=(t,a,b)=>ramp((t-a)/(b-a));
const mix=(x,y,t)=>x+(y-x)*t;
function dominant(rgba){
 const bins=Array.from({length:18},()=>[0,0,0,0]);
 for(let i=0;i<rgba.length;i+=4){
  const r=rgba[i],g=rgba[i+1],b=rgba[i+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b);
  if(rgba[i+3]<128||hi<40||lo>232||hi-lo<16)continue;
  const h=Math.atan2(Math.sqrt(3)*(g-b),2*r-g-b);
  const bin=bins[(Math.round(h*9/Math.PI)+18)%18];
  const w=Math.pow((hi-lo)/255,1.25)*Math.min(1,hi/118);
  bin[0]+=r*w;bin[1]+=g*w;bin[2]+=b*w;bin[3]+=w
 }
 const best=bins.sort((a,b)=>b[3]-a[3])[0],max=Math.max(...best.slice(0,3));
 return max?best.slice(0,3).map(n=>Math.round(31+n/max*220)):[114,203,245]
}
async function palette(item){
 let img;
 try{
  if(item.coverBytes)img=await createImageBitmap(new Blob([await item.coverBytes()]));
  else if(item.cover){img=new Image();img.crossOrigin="anonymous";img.src=item.cover;await img.decode()}
  if(!img)return;
  const tile=document.createElement("canvas");tile.width=tile.height=40;
  const c=tile.getContext("2d",{willReadFrequently:true});
  c.drawImage(img,0,0,40,40);return dominant(c.getImageData(0,0,40,40).data)
 }catch(_){return null}finally{img?.close?.()}
}
function createReveal(host){
 const plane=document.createElement("canvas");plane.setAttribute("aria-hidden","true");
 plane.style.cssText="pointer-events:none;position:absolute;inset:0;z-index:9;display:none";
 const c=plane.getContext("2d"),pos=new T.Vector3(),aqua=[76,196,255],tint=new T.Color();
 let job,book,original,base,gem,shards=[];
 function reset(){
  if(gem)gem.color.copy(base);
  gem=null;if(book){book.style.removeProperty("opacity");book.style.removeProperty("filter")}
  plane.style.display="none";plane.remove();
  if(job)job.done?.();job=null
 }
 function start(item,apply,done){
  reset();book=host.querySelector(".orr-book");
  if(!book?.offsetWidth){apply();done();return false}
  let active=job={apply,done,rgb:[128,195,246],elapsed:0,ended:false};
  palette(item).then(color=>{if(job===active&&color)active.rgb=color});
  shards=Array.from({length:34},(_,i)=>[i*.618%1,(i*11%13)/13,(i*7%17)/17]);
  host.appendChild(plane);plane.style.display="block";return true
 }
 function frame(dt,phase,kind,crystal,cam,flare,w,h){
  if(!job)return;
  if(!crystal||!book?.isConnected||!book.offsetWidth){reset();return}
  if(!job.began&&kind!==3)return;
  if(phase&&kind===3){job.began=true;job.elapsed=phase}
  else if(job.began)job.elapsed+=dt/.98;
  const t=job.elapsed;
  if(job.cancel!=null){job.cancel+=dt/.23;if(job.cancel>=1){reset();return}}
  const active=job.cancel==null?1:1-ramp(job.cancel);
  const strength=fade(t,.04,.38)*(1-fade(t,.73,1))*active;
  const gather=fade(t,0,.34)*(1-fade(t,.73,1.1))*active;
  const paint=fade(t,.22,.51);
  const rgb=job.rgb.map((x,i)=>Math.round(mix(aqua[i],x,paint)));
  tint.setRGB(...rgb.map(x=>x/255),T.SRGBColorSpace);
  if(!gem&&crystal.material?.color){
   if(!original){original=crystal.material;crystal.material=original.clone()}
   gem=crystal.material;base=gem.color.clone()
  }
  if(gem)gem.color.copy(base).lerp(tint,strength);
  flare.material.color.setHex(0x53edff).lerp(tint,strength);
  cam.updateMatrixWorld();crystal.getWorldPosition(pos).project(cam);
  const sx=(.5+pos.x*.5)*w,sy=(.5-pos.y*.5)*h;
  const screen=host.getBoundingClientRect(),r=book.getBoundingClientRect();
  const x=r.left-screen.left+r.width*.5,y=r.top-screen.top+r.height*.5;
  if(t>=.808&&!job.ended&&job.cancel==null){
   job.ended=true;job.apply()
  }
  const opacity=1-active*(job.ended?1-fade(t,.808,1.075):fade(t,.02,.377));
  book.style.opacity=String(opacity);book.style.filter="saturate("+opacity+")";
  const dpr=Math.min(1.75,devicePixelRatio||1);
  if(plane.width!==Math.round(w*dpr)||plane.height!==Math.round(h*dpr)){
   plane.width=Math.round(w*dpr);plane.height=Math.round(h*dpr)
  }
  c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
  const col=(a,b=rgb)=>"rgba("+b.join(",")+","+clamp(a)+")";
  function glow(px,py,size,v,tone,stretch=1){
   if(v<.001||size<1)return;
   c.save();c.translate(px,py);c.scale(1,stretch);
   const g=c.createRadialGradient(0,0,0,0,0,size);
   g.addColorStop(0,col(v,tone));g.addColorStop(.26,col(.77*v,tone));g.addColorStop(.66,col(.19*v,tone));g.addColorStop(1,col(0,tone));
   c.fillStyle=g;c.fillRect(-size,-size,2*size,2*size);c.restore()
  }
  const ivory=[255,251,239],tone=rgb.map((b,i)=>mix(ivory[i],b,fade(t,.48,.75)*.8));
  const R=r.width*.74;
  glow(x,y,R*1.33,gather*.68,tone,1.34);
  for(let i=0;i<10;i++){
   const a=t*4+i*2.4,rr=R*(.19+.17*Math.sin(i*5.8+t*7));
   glow(x+rr*Math.cos(a),y+rr*Math.sin(a)*1.5,R*(.51+.1*Math.sin(a)),gather*.4,i%2?tone:ivory,1.26)
  }
  const head=fade(t,.206,.655),tail=fade(t,.5,.844);
  function path(u,off=0){
   const bend=Math.sin(Math.PI*u);
   return [mix(sx,x,u)+bend*off*.38,mix(sy,y,u)+bend*(Math.min(.146*h,125)+off+18*Math.sin(u*5+t*9))]
  }
  c.save();c.globalCompositeOperation="lighter";c.lineCap="round";
  if(head>tail){
   for(const [width,alpha,offset] of [[24,.075,0],[11,.19,0],[4,.66,0],[1.45,1,0],[1.1,.72,13],[.84,.55,-16]]){
    c.beginPath();for(let i=0;i<=48;i++)c.lineTo(...path(mix(tail,head,i/48),offset));
    c.strokeStyle=col(alpha*active*fade(t,.2,.29)*(1-fade(t,.69,.85)),width===1.45?ivory:rgb);c.lineWidth=width;c.stroke()
   }
   const [a,b]=path(head);glow(a,b,43,strength,rgb);glow(a,b,14,strength,ivory)
  }
  glow(sx,sy,55+18*strength,strength*.9,rgb);glow(sx,sy,14,strength*.78,ivory);
  for(const [u,v,b] of shards){
   const p=fade(t,.18+u*.21,.62+u*.3),m=Math.sin(p*Math.PI)*active;
   if(m<.02)continue;
   const [xx,yy]=path(p,(v-.5)*93);
   c.fillStyle=col(.91*m,v<.5?ivory:rgb);c.beginPath();c.arc(xx,yy,(.72+b*1.48)*m,0,Math.PI*2);c.fill()
  }
  c.restore();
  if(t>1.09){flare.material.color.setHex(0x53edff);reset()}
 }
 return {start,frame,get active(){return !!job},cancel(){if(job&&!job.ended){if(!job.began)reset();else job.cancel=0}},
  settle(){
   if(job&&!job.ended&&job.cancel==null){job.ended=true;job.apply()}
   reset()
  },
  dispose(){reset();original?.dispose()}}
}
module.exports={createReveal,dominant};
