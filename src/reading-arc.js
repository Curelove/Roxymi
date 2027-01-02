"use strict";
const T=require('three');
const {RoundedBoxGeometry}=require('three/addons/geometries/RoundedBoxGeometry.js');
const mix=(a,b,t)=>a+(b-a)*t,clip=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const smooth=x=>{x=clip(x);return x*x*(3-2*x)};

// Title cards are also used permanently when a cover is unavailable.
// Keep words intact where possible, measuring in the actual canvas font.
function coverLines(title,measure){
 const lines=[];
 let line="";
 const push=()=>{if(line.trim())lines.push(line.trim());line=""};
 for(const token of title.trim().match(/[a-zA-Z0-9]+|\s+|./gu)||[]){
  if(measure(line+token)>408)push();
  if(lines.length===6)break;
  for(const ch of token){
   if(!line&&!ch.trim())continue;
   if(measure(line+ch)>408)push();
   if(lines.length===6)break;
   line+=ch
  }
 }
 push();
 if(lines.length===6&&lines.join("").replace(/\s/g,"")!==title.replace(/\s/g,"")){
  const end=Array.from(lines[5]);
  while(end.length&&measure(end.join("")+"…")>408)end.pop();
  lines[5]=end.join("")+"…"
 }
 return lines
}

// A bounded window on a circular shelf. Every visible copy has a distinct
// identity. Only an offstage copy may receive a different cover on scroll.
function slotsFor(n,at){
 const ids=new Map();
 if(!n)return ids;
 for(const d of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6]){
  const i=(at+d+n*7)%n;if(!ids.has(i))ids.set(i,d)
 }
 return ids
}
function place(delta,far){
 const d=Math.abs(delta),sign=Math.sign(delta);
 const recess=Math.sqrt(d*d+.22)-.46904;
 return {
  x:delta*mix(1.39,1.37,far),
  y:mix(-smooth(d)*(.373+.161*sign)-Math.max(0,d-1)*.32,-.012*d,far),
  z:-recess*mix(1.53,.117,far)-.052*d*d,
  yaw:sign*Math.min(1,d)*mix(-.44,-.11,far)+.14*(1-far),
  scale:mix(1-.16*smooth(d),1,far)
 }
}
function createArc(art,dispose,wake,reduced){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(27,1,.1,50),ray=new T.Raycaster();
 const box=new T.BoxGeometry(),plane=new T.PlaneGeometry();
 const gold=new T.MeshBasicMaterial({color:0xb78a4f}),edge=new T.MeshBasicMaterial({color:0xfff9dc});
 const glass=new T.MeshBasicMaterial({color:0xf3fbff,transparent:true,opacity:.42,depthWrite:false});
 const rim=new T.LineBasicMaterial({color:0x7488a1,transparent:true,opacity:.50});
 const base=new RoundedBoxGeometry(1.158,.058,.678,2,.024),caseShape=new RoundedBoxGeometry(1.015,1.488,.077,2,.022);
 const trace=new T.EdgesGeometry(new T.BoxGeometry(1.156,.056,.676)),outline=new T.EdgesGeometry(new T.BoxGeometry(1.01,1.476,.073));
 const shade=art(256,96,(c,w,h)=>{
  c.scale(w/2,h/2);
  const g=c.createRadialGradient(1,1,.01,1,1,1);g.addColorStop(0,'#25344c9e');g.addColorStop(.44,'#35465d61');g.addColorStop(1,'#465b8200');
  c.fillStyle=g;c.fillRect(0,0,2,2)
 });
 const shadow=new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false});
 const cd=art(384,600,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,w,h*.62);
  for(const [k,t] of [[0,.45],[.27,.06],[.28,.17],[.426,.025],[.427,0],[.8,0],[.98,.15],[1,.66]])g.addColorStop(k,'rgba(246,252,255,'+t+')');
  c.fillStyle=g;c.fillRect(0,0,w,h);c.strokeStyle='#ffffffef';c.lineWidth=3;c.strokeRect(3,3,w-6,h-6);
 });
 const shine=new T.MeshBasicMaterial({map:cd,transparent:true,opacity:.23,depthWrite:false});
 const cut=new T.MeshBasicMaterial({color:0xa7bdd0});
 const foot=art(512,212,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,w,h);for(const [t,x] of [[0,"#c4dae5"],[.44,"#f1f6fa"],[.448,"#c0d6e3"],[.71,"#cad9ea"],[1,"#ffffff"]])g.addColorStop(t,x);
  c.fillStyle=g;c.fillRect(0,0,w,h);c.strokeStyle='#7e8ca3';c.lineWidth=3;c.strokeRect(2,2,w-4,h-4);c.fillStyle="#ad8956";
  for(let i=0;i<29;i++)c.fillRect(w*.08+i*w*.03,h-23,2,i%7===0?18:7);
 });
 const facet=new T.MeshBasicMaterial({map:foot,transparent:true,opacity:.61,depthWrite:false});
 const blue=new T.MeshBasicMaterial({color:0x7494a9,transparent:true,opacity:.48,depthWrite:false});
 function add(g,geo,mat,x=0,y=0,z=0,w=1,h=1,d=1){
  const m=geo.isEdgesGeometry||geo.type==='EdgesGeometry'?new T.LineSegments(geo,mat):new T.Mesh(geo,mat);
  g.add(m);m.position.set(x,y,z);m.scale.set(w,h,d);return m
 }
 const slots=[];
 for(let j=0;j<13;j++){
  const root=new T.Group(),hero=new T.Group();scene.add(root);root.add(hero);root.visible=false;
  const map=art(512,758,()=>{});map.anisotropy=8;
  const face=new T.MeshBasicMaterial({map,side:T.DoubleSide});
  const slab=add(root,base,glass,0,-.791,-.025);
  add(root,trace,rim,0,-.791,-.025);
  add(root,plane,facet,0,-.761,-.025,1.156,.67).rotation.x=-Math.PI/2;
  add(root,box,blue,0,-.796,.308,1.148,.034,.008);
  add(root,plane,shadow,0,-.896,-.09,1.46,.91).rotation.x=-Math.PI/2;
  add(root,box,edge,0,-.768,.302,1.112,.009,.003);
  add(root,box,gold,0,-.804,.316,.86,.005,.005);
  add(root,plane,shadow,0,-.756,0,1.306,.507).rotation.x=-Math.PI/2;
  const underline=add(root,box,gold,0,-.785,.32,.35,.019,.004);
  const bevel=add(hero,caseShape,glass);
  add(hero,outline,rim);
  add(hero,box,cut,0,0,-.009,.985,1.445,.04);
  const surface=add(hero,plane,face,0,0,.040,.963,1.423);
  add(hero,plane,shine,0,0,.044,1.005,1.47);
  add(hero,box,edge,-.496,0,.031,.006,1.415,.008);
  for(const a of [-1,1])add(hero,box,gold,-.497,.556*a,.004,.024,.048,.08);
  const subtitle=art(512,132,()=>{});
  const stat=add(root,plane,new T.MeshBasicMaterial({map:subtitle,transparent:true,depthWrite:false}),0,-1.057,.074,1.12,.289);
  const slot={root,hero,map,face,surface,underline,subtitle,stat,item:null,dx:0,float:0};
  stat.userData.slot=surface.userData.slot=slot;slots.push(slot)
 }
 const target=new T.Vector3(),sight={x:0,y:1.38,z:.73,away:0,active:true,soft:1};
 let closed=false,items=[],pos=0,slide=0,pull=0,twist=0,hold=false,hover=null,clock=0,linger=0,anim=0,delay=0,queued=null,heading=0,oldHeading=0,impulse=0;
 // The fingertip and the trays are rendered from two different cameras.
 // Reproject before constructing the threads so they stay attached at all aspect ratios.
 const source=new T.Vector3(),end=new T.Vector3(),v=new T.Vector3();
 const threads=new T.Group();scene.add(threads);threads.visible=false;
 const spark=art(96,96,(g,w,h)=>{
  const glow=g.createRadialGradient(48,48,0,48,48,48);
  for(const [u,c] of [[0,"#fffffe"],[.12,"#d6ffff"],[.25,"#78dcffbe"],[.65,"#449cfe51"],[1,"#348fea00"]])glow.addColorStop(u,c);
  g.fillStyle=glow;g.fillRect(0,0,w,h)
 });
 const paths=[0,-1,1].map(idx=>{
  const mat=new T.LineBasicMaterial({color:0x4ba6de,transparent:true,depthWrite:false});
  const geometry=new T.BufferGeometry(),a=new T.BufferAttribute(new Float32Array(43*3),3);
  geometry.setAttribute('position',a);
  const line=new T.Line(geometry,mat);line.frustumCulled=false;threads.add(line);
  const cloud=new T.Points(geometry,new T.PointsMaterial({transparent:true,depthWrite:false,map:spark,size:.078}));
  cloud.frustumCulled=false;threads.add(cloud);
  const star=new T.Sprite(new T.SpriteMaterial({map:spark,transparent:true,depthWrite:false}));
  threads.add(star);return {idx,mat,line,cloud,star,a}
 });
 function guide(tip,cam,t){
  threads.visible=!!tip&&t>.29&&t<.79&&scene.visible;
  if(!threads.visible)return;
  cam.updateMatrixWorld();
  source.copy(tip).project(cam);source.z=v.set(0,0,.22).project(camera).z;source.unproject(camera);
  for(const {idx,line,cloud,star,mat,a} of paths){
   const slot=slots.find(s=>s.item&&s.dx===idx);
   const u=clip((t-.29-.033*Math.abs(idx))/.416);
   const alpha=smooth(u*6)*smooth((1-u)*4);
   star.visible=line.visible=cloud.visible=!!slot&&alpha>.004;
   if(!line.visible)continue;
   end.copy(slot.root.position);end.y-=slot.root.scale.y*.71;end.z+=.16;
   for(let i=0;i<a.count;i++){
    const h=i/(a.count-1),s=smooth(u)*h+smooth((u-.29)/.71)*(1-h),rise=Math.sin(Math.PI*s);
    v.lerpVectors(source,end,s);v.x+=rise*(.36-.23*idx);v.y+=rise*(.311+.27*idx);v.z+=.39*rise;
    a.setXYZ(i,v.x,v.y,v.z)
   }
   a.needsUpdate=true;mat.opacity=.72*alpha;cloud.material.opacity=.6*alpha;
   star.position.copy(v);star.scale.setScalar(.29*alpha)
  }
 }
 const pad=i=>String(i).padStart(2,'0');
 function paint(slot,i,img){
  const c=slot.map.image.getContext('2d'),a=slot.item;
  c.fillStyle='#fffcf4';c.fillRect(0,0,512,758);
  const f=img?Math.max(498/img.width,638/img.height):0;
  c.save();c.beginPath();c.rect(7,7,498,638);c.clip();
  if(img)c.drawImage(img,256-img.width*f/2,326-img.height*f/2,img.width*f,img.height*f);
  else{
   const g=c.createLinearGradient(0,0,512,645);g.addColorStop(0,'#839abd');g.addColorStop(1,'#303f63');c.fillStyle=g;c.fillRect(0,0,512,645);
   c.fillStyle='#fff6df';c.textAlign='center';c.font='bold 53px SimSun';
   const lines=coverLines(a.title,text=>c.measureText(text).width);
   lines.forEach((line,index)=>c.fillText(line,256,343+(index-(lines.length-1)*.5)*65,408))
  }
  c.restore();
  c.fillStyle='#24304a';c.font='bold 36px "Microsoft YaHei"';c.textAlign='left';
  const title=Array.from(a.title);
  while(title.length&&c.measureText(title.join('')+'…').width>475)title.pop();
  c.fillText(title.join('')+(title.length<Array.from(a.title).length?'…':''),18,690,473);
  c.fillStyle='#726250';c.font='600 30px "Microsoft YaHei"';
  c.fillText('我  '+(a.score?a.score.toFixed(1):'—')+'    大众  '+(a.publicScore?a.publicScore.toFixed(1):'—'),18,735,350);
  c.fillStyle='#667d9a';c.font='bold 34px Georgia';c.textAlign='right';c.fillText(pad(i+1),489,736,91);
  c.fillStyle='#dedaca';c.fillRect(15,748,482,4);c.fillStyle='#bb8744';c.fillRect(15,748,482*clip(a.progress/(a.total||Infinity)),4);
  const g=slot.subtitle.image.getContext("2d");
  const both=a.score&&a.publicScore,diff=both?Math.round((a.score-a.publicScore)*10)/10:null;
  g.clearRect(0,0,512,132);g.fillStyle="#fffef7ed";g.fillRect(0,0,512,132);g.textAlign="center";
  g.fillStyle="#293b57";g.font='bold 50px "Microsoft YaHei"';
  g.fillText(both?(diff===0?"与大众同分":"我评"+(diff>0?"高 ":"低 ")+Math.abs(diff).toFixed(1)+" 分"):(a.score?"我评 "+a.score.toFixed(1):a.publicScore?"大众 "+a.publicScore.toFixed(1):"暂无评分"),256,66,485);
  for(let j=0;j<2;j++){
   const v=j?a.publicScore:a.score;
   g.fillStyle="#d8dce2";g.fillRect(30,85+19*j,452,10);
   g.fillStyle=j?"#5478a8":"#bc803d";if(v)g.fillRect(30,85+19*j,45.2*v,10)
  }
  slot.subtitle.needsUpdate=true;
  slot.map.needsUpdate=true;wake()
 }
 async function fill(s,i){
  const a=items[i];s.item=a;s.index=i;s.float=0;const id=s.token={};paint(s,i);
  if(!a.cover)return;
  let image;
  try{
   if(a.coverBytes){const bytes=await a.coverBytes();if(closed||s.token!==id)return;image=await createImageBitmap(new Blob([bytes]))}
   else{image=new Image();image.crossOrigin='anonymous';image.src=a.cover;await image.decode()}
   if(!closed&&s.token===id)paint(s,i,image)
  }catch(_){if(!closed&&s.token===id)paint(s,i)}
  finally{image?.close?.()}
 }
 function layout(list,at,d){
  items=list;pos=at;hover=null;linger=0;
  const desired=slotsFor(list.length,pos);
  slide=d?clip(slide+d,-4.9,4.9):0;
  impulse=clip(impulse+d,-1.4,1.4);
  heading=Math.sin((pos+1)*1.093)*.097;
  for(const s of slots){
   if(s.item&&desired.has(s.index)&&items[s.index]===s.item&&(!d||Math.abs(s.dx-desired.get(s.index)-d)<.01)){
    // Jumping directly to a different title has no staged slide. Keep
    // matching artwork and pending reads even if its slot changes sides.
    if(!d&&s.dx!==desired.get(s.index)){s.arrive=1;s.float=0}
    s.dx=desired.get(s.index);desired.delete(s.index)
   }else{s.item=null;s.token=null;s.root.visible=false}
  }
  for(const [i,dx] of desired){const s=slots.find(x=>!x.item);s.dx=dx;s.art=fill(s,i);s.arrive=d&&!reduced?.001:1}
 }
 // The closest local covers are already decoding alongside the model.
 // Never gate a room on remote art or an unresponsive vault.
 async function openingArt(){
  const local=slots.filter(s=>s.item?.coverBytes&&Math.abs(s.dx)<=1).map(s=>s.art);
  if(!local.length)return;
  let timer;
  try{
   await Promise.race([Promise.allSettled(local),new Promise(resolve=>{timer=setTimeout(resolve,96)})])
  }finally{clearTimeout(timer)}
 }
 function set(list,at,d=0,order=false){
  if(!reduced&&order&&items.length){
   queued=[list,at,0];delay=.62;anim=.0001;return
  }
  queued=null;delay=0;layout(list,at,d)
 }
 function frame(dt,desk,aspect,far,orbit,vertical,focus){
  const k=reduced?1:1-Math.exp(-dt*7.2);
  clock+=dt;linger+=dt;
  if(queued&&(delay-=dt)<=0){layout(...queued);queued=null}
  if(anim>0){anim+=dt;if(anim>1.47)anim=0}
  const enter=smooth((desk-.065)/.935);
  scene.visible=desk>.001;
  const slim=aspect<1.12;
  oldHeading=mix(oldHeading,heading+(reduced?0:impulse*.106),reduced?1:k*.83);
  const angle=mix(-.074+oldHeading,-.095,far)+orbit*mix(.23,.097,far);
  const tilt=mix(.081,.162,far)+vertical*.09;
  const span=(slim?Math.max(3.79,2.52/aspect):3.27)+far*(slim?2.52:3.016);
  const distance=span/(2*Math.tan(Math.PI*camera.fov/360))+(1-enter)*3+focus*.53;
  const aim= .119+far*.033+1.13*focus+(1-enter)*1.93;
  camera.aspect=aspect;
  camera.position.set(distance*Math.sin(angle)*Math.cos(tilt),aim+distance*Math.sin(tilt),distance*Math.cos(angle)*Math.cos(tilt));
  // The unpaired neighbour in a short, even-sized collection is on the right.
  const extra=items.length>1&&items.length<=10&&items.length%2===0;
  const anchor=mix(slim?.5:.354,slim?.5:extra?.447:.493,far);
  camera.lookAt(0,aim,0);
  camera.setViewOffset(1000*aspect,1000,1000*aspect*(.5-anchor),0,1000*aspect,1000);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const collapse=anim?1-smooth((anim-.16)/.443)+smooth((anim-.66)/.776):1;
  const travel=clip(enter*collapse);
  slide=mix(slide,0,k);twist=mix(twist,pull,k);impulse=mix(impulse,0,reduced?1:k*.68);
  for(const s of slots){
   if(!s.item)continue;
   const u=s.dx+slide+twist,dist=Math.abs(u),p=place(u,far);
   const f=1-smooth(dist);
   const stagger=.045*Math.min(dist,5);
   s.arrive=clip(s.arrive+dt*2.91);
   const arrival=smooth((enter-stagger)/.8)*smooth(s.arrive);
   const emerge=smooth((travel-stagger)/.8);
   s.hero.visible=emerge>.002;
   s.hero.scale.setScalar(emerge);
   // Retract each tray into its own footprint. No mesh crosses a neighbour.
   const S=p.scale*arrival*(1-smooth((dist-mix(1.47,4.16,far))/.98));
   const root=s.root;root.visible=S>.002;if(!root.visible)continue;
   root.position.set(p.x,p.y-(1-arrival)*1.09-.18*focus-.28*(1-collapse),p.z);
   root.scale.setScalar(S);
   root.rotation.y=p.yaw+angle*.52;
   s.float=mix(s.float,hover===s||hold&&s.dx===0?1:0,k);
   s.hero.position.y=-.74*(1-emerge)+.035+.108*f*(1-far*.7)+.098*s.float+(reduced?0:.009*Math.sin(clock*1.37+s.dx*.75));
   s.hero.position.z=s.float*.075+f*.075;
   s.hero.rotation.set(-.07-.053*f,.051*twist*f,-.018*f+(1-arrival)*.06);
   s.stat.material.opacity=smooth((far-.54)/.34)*emerge;
   s.stat.visible=s.stat.material.opacity>.006;
   s.stat.quaternion.copy(root.quaternion).invert().multiply(camera.quaternion);
   s.underline.visible=f>.5;
   s.face.color.setScalar(.84+.16*Math.max(f,far,s.float));
  }
  const watched=hover?.item&&hover.root.visible?hover:slots.find(s=>s.item&&s.dx===0);
  if(watched?.root.visible){
   watched.hero.getWorldPosition(target);target.project(camera);
   sight.x=clip((target.x-(slim?.11:.455))*aspect*.121,-.35,.23);
   sight.y=clip(1.396+target.y*.103+(hold?.019:0),1.31,1.428)
  }
  sight.z=.71+far*.055;
  sight.away=hold||hover?0:smooth((linger%19-13)/1.6)*(1-smooth((linger%19-16.4)/1.54));
  sight.active=sight.away<.03;
  return angle
 }
 function spacing(w){
  const center=new T.Vector3().project(camera);
  const neighbour=new T.Vector3(1.37,0,0).project(camera);
  return Math.max(30,Math.abs(center.x-neighbour.x)*w/2)
 }
 function hit(x,y,unused,canvas){
  if(queued||!scene.visible)return null;
  const r=canvas.getBoundingClientRect();ray.setFromCamera(new T.Vector2((x-r.left)*2/r.width-1,1-(y-r.top)*2/r.height),camera);
  const surfaces=slots.filter(s=>s.item&&s.root.visible&&s.hero.visible).flatMap(s=>s.stat.visible?[s.surface,s.stat]:[s.surface]);
  return ray.intersectObjects(surfaces,false)[0]?.object.userData.slot??null
 }
 return {scene,camera,sight,hit,set,frame,guide,spacing,openingArt,
  reduceMotion(v){
   reduced=v;
   if(!v)return;
   if(queued){layout(...queued);queued=null}
   delay=anim=slide=impulse=0;
   for(const s of slots)s.arrive=1
  },
  hover(s){if(s!==hover){hover=s;linger=0;wake()}},drag(v,direct=false){hold=true;pull=clip(v,-1,1);if(direct){twist=pull;slide=0}linger=0},release(){hold=false;pull=0},close(){closed=true;dispose(scene)}}
}
module.exports={createArc,place,slotsFor,coverLines};
