"use strict";
// The library is local to a single modal. No render loop or app-wide WebGL context survives closing it.
const T = require("three");
const {createPerformance}=require("./reading-performance.js");
const {createReader}=require("./reading-volume.js");
const {createDynamics}=require("./reading-dynamics.js");
const {createLens}=require("./reading-lens.js");
const {createArc}=require("./reading-arc.js");
const {installHair}=require("./reading-hair.js");
const {createTable}=require("./reading-table.js");
const {GLTFLoader} = require("three/addons/loaders/GLTFLoader.js");
const {mergeGeometries} = require("three/addons/utils/BufferGeometryUtils.js");
const tau=Math.PI*2, mix=(a,b,t)=>a+(b-a)*t;
const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>{t=clamp(t);return t*t*(3-2*t)};
const palettes=[
  {sky:["#6eaddb","#d3edf8","#fffce7","#ccdbc8"],haze:0xffebca,wood:0x734534,trim:0xe9ba72,floor:0x758890,stone:0xffe7bd,sun:0xfff2d6,bg:0xc9e6ed},
  {sky:["#161843","#424884","#9f89b9","#ffd1ae"],haze:0x6c639d,wood:0x251b36,trim:0xcfa666,floor:0x35344c,stone:0x8c849f,sun:0xb6dfff,bg:0x272550}
];
function art(w,h,paint){
  const c=document.createElement("canvas");c.width=w;c.height=h;paint(c.getContext("2d"),w,h);
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t
}
function rand(seed){return ()=>{seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296}}
function bookcase(dusk){
 return art(1024,1024,(c,w,h)=>{
  const r=rand(734);c.fillStyle="#211929";c.fillRect(0,0,w,h);
  const spines=["#536760","#355064","#835149","#976841","#945b45","#38485d","#796264","#b29a73","#513942"];
  for(let row=0;row<6;row++){
   const y=(row+1)*170-12;
   for(let x=3;x<w-15;){
    const b=13+r()*32,a=94+r()*53;
    c.save(); c.translate(x,y);if(r()<.06){c.rotate(.15);x+=18}
    c.fillStyle=spines[Math.floor(r()*spines.length)];c.fillRect(0,-a,b-2,a);
    const g=c.createLinearGradient(0,0,b,0);g.addColorStop(0,"#110e1e66");g.addColorStop(.28,"#fff9e127");g.addColorStop(1,"#10071c77");c.fillStyle=g;c.fillRect(0,-a,b,a);
    c.fillStyle="#f9d0879c";
    for(const k of [7,11,a-15,a-31])c.fillRect(2,-k,b-6,1.5);
    c.strokeStyle="#f5cf7e88";c.strokeRect(4,-a+23,b-10,31);c.restore();x+=b;
   }
   const sh=c.createLinearGradient(0,y-159,0,y);sh.addColorStop(0,"#0e0917e6");sh.addColorStop(.44,"#110e1600");sh.addColorStop(1,"#0a0b1540");
   c.fillStyle=sh;c.fillRect(0,y-159,w,160);c.fillStyle="#58362b";c.fillRect(0,y,w,12);c.fillStyle="#ddb371";c.fillRect(0,y+1,w,2)
  }
  if(dusk){c.fillStyle="#18132e77";c.fillRect(0,0,w,h)}
 })
}
function sky(p,dusk){
 return art(2048,1024,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,0,h);p.sky.forEach((s,i)=>g.addColorStop(i/3,s));c.fillStyle=g;c.fillRect(0,0,w,h);
  const r=rand(216);
  if(dusk)for(let i=0;i<540;i++){c.fillStyle="rgba(255,246,209,"+r()+")";c.beginPath();c.arc(r()*w,r()*710,.6+r()*1.8,0,tau);c.fill()}
  const x=1315,y=303;const glow=c.createRadialGradient(x,y,12,x,y,330);glow.addColorStop(0,"#fffbeaaa");glow.addColorStop(1,"#fffbd800");c.fillStyle=glow;c.fillRect(0,0,w,h);
  if(dusk){c.fillStyle="#fff4d3";c.beginPath();c.arc(x,y,52,0,tau);c.fill()}
  else for(let k=0;k<28;k++){
    const a=r()*w,b=200+r()*600;
    for(let j=0;j<30;j++){c.fillStyle="rgba(255,255,248,.12)";c.beginPath();c.ellipse(a+r()*172,b+r()*27,r()*94+18,r()*58,0,0,tau);c.fill()}
  }
  for(let j=0;j<3;j++){
   c.fillStyle=(dusk?["#625987","#45436b","#333457"]:["#b4cad3","#99b6c2","#779da7"])[j];
   c.beginPath();c.moveTo(0,h);
   for(let i=0;i<=w;i+=10)c.lineTo(i,765+60*j+44*Math.sin(i*.009+j)+26*Math.sin(i*.022)+r()*19);
   c.lineTo(w,h);c.fill();
   for(let k=0;k<80;k++){
     const u=r()*w,y=694+r()*177+j*44,b=9+32*r();c.fillRect(u,y,b,242);
     c.beginPath();c.moveTo(u-4,y);c.lineTo(u+b/2,y-b*(.7+r()*1.7));c.lineTo(u+b+4,y);c.fill()
   }
  }
 })
}
function hall(dusk){
 const p=palettes[+dusk],root=new T.Group(),batch=new Map(),r=rand(32);
 const brass=new T.MeshStandardMaterial({color:p.trim,metalness:.23,roughness:.46}),wood=new T.MeshStandardMaterial({color:p.wood}),stone=new T.MeshStandardMaterial({color:p.stone,roughness:.68});
 const light=new T.MeshBasicMaterial({color:dusk?0xffce86:0xfff7d8}),dark=new T.MeshStandardMaterial({color:p.floor}),books=new T.MeshBasicMaterial({map:bookcase(dusk)}),glass=new T.MeshBasicMaterial({map:sky(p,dusk),fog:false});
 function part(g,m,x,y,z,rz=0,ry=0,rx=0){
  const o=new T.Object3D();o.position.set(x,y,z);o.rotation.set(rx,ry,rz,"YXZ");o.updateMatrix();g.applyMatrix4(o.matrix);
  if(!batch.has(m))batch.set(m,[]);batch.get(m).push(g.index?g.toNonIndexed():g)
 }
 const box=(m,x,y,z,a,b,c)=>part(new T.BoxGeometry(a,b,c),m,x,y,z);
 const rod=(m,x,y,z,top,base,h)=>part(new T.CylinderGeometry(top,base,h,28),m,x,y,z);
 const ring=(m,x,y,z,R,w,arc=tau,rot=0)=>part(new T.TorusGeometry(R,w,7,78,arc),m,x,y,z,rot);
 part(new T.PlaneGeometry(22,10),glass,0,2.42,-6);
 // A brass orrery suspended in the tall central bay.
 const xx=.58,yy=1.55;
 for(const R of [1.06,1.13,1.54,1.6,1.96])ring(brass,xx,yy,-3.52,R,.012);
 for(let i=0;i<64;i++){
  const a=tau*i/64;part(new T.BoxGeometry(.017,i%4?.055:.14,.02),i%4?brass:light,xx+1.54*Math.cos(a),yy+1.54*Math.sin(a),-3.47,a-Math.PI/2);
  if(i%8===0)part(new T.OctahedronGeometry(.06),brass,xx+1.1*Math.cos(a),yy+1.1*Math.sin(a),-3.43,a);
 }
 for(let i=-3;i<=3;i++){
  const x=i*1.42+.52;
  box(brass,x,2,-3.75,.032,6,.045);box(stone,x+.026,2,-3.77,.038,6,.045);
  ring(stone,x+.71,2.29,-3.78,.71,.048,Math.PI);ring(brass,x+.71,2.29,-3.7,.62,.018,Math.PI)
 }
 for(let j=0;j<3;j++)box(j?brass:stone,0,.11+.22*j,-3.71,14,j?.032:.31,.12);
 for(const s of [-1,1]){
  for(let j=0;j<3;j++){
   const x=s*(2.23+j*1.43),z=-2.35+j*.56;
   part(new T.PlaneGeometry(1.65,2.85),books,x,1.34,z,0,-s*.35);
   for(let k=0;k<7;k++)part(new T.BoxGeometry(1.67,.032,.28),wood,x,k*.475-.09,z+.043,0,-s*.35);
   for(let k=0;k<2;k++)part(new T.BoxGeometry(1.71,k?.033:.2,.4),k?brass:wood,x,2.79+k*.075,z,0,-s*.35)
  }
  for(const [u,z] of [[1.54,-2.02],[2.77,-1.31],[3.86,.21]]){
   const x=s*u;rod(stone,x,1.59,z,.088,.128,3.6);
   for(let j=0;j<10;j++){let a=tau*j/10;rod(brass,x+Math.sin(a)*.105,1.58,z+Math.cos(a)*.105,.007,.01,3.26)}
   for(const [y,a,b,h] of [[.09,.2,.23,.2],[.215,.16,.19,.05],[.27,.14,.17,.07],[.38,.145,.145,.049],[2.58,.13,.13,.065],[2.67,.19,.115,.125],[2.79,.22,.22,.092]])rod(y===.27||y===2.67?stone:brass,x,y,z,a,b,h);
   if(u<3){
    const lx=x-s*.32;
    rod(brass,lx,2.67,z,.009,.009,1.64);
    rod(brass,lx,1.92,z,.025,.12,.13);rod(light,lx,1.73,z,.094,.067,.245);rod(brass,lx,1.56,z,.1,.012,.096);
    for(let i=0;i<6;i++)rod(brass,lx+.084*Math.sin(i*tau/6),1.74,z+.084*Math.cos(i*tau/6),.009,.006,.27)
   }
  }
 }
 ring(wood,0,1.93,-2.2,1.64,.136,Math.PI);ring(brass,0,1.93,-2.03,1.58,.028,Math.PI);
 box(dark,0,-.205,-1,19,.15,14);
 for(let i=-8;i<=8;i++)for(const a of [0,Math.PI/2])part(new T.BoxGeometry(15,.008,.007),brass,a?i*.69:0,-.126,a?0:i*.69,0,a);
 for(const [a,b,c] of [[1.04,-.072,wood],[1.06,-.041,brass],[1.02,-.02,dark]])rod(c,0,b,0,a,a,.04);
 for(const radius of [.66,.7,.961])part(new T.TorusGeometry(radius,.006,6,110),brass,0,.003,0,0,0,Math.PI/2);
 for(const [mat,geos] of batch){const g=mergeGeometries(geos,false);root.add(new T.Mesh(g,mat));for(const b of geos)b.dispose()}
 return root
}
function dispose(root){
 const seen=new Set();
 function free(x){if(!x||seen.has(x))return;seen.add(x);if(x.isTexture)x.source?.data?.close?.();x.dispose?.()}
 root.traverse(o=>{free(o.geometry);for(const m of [].concat(o.material||[])){for(const v of Object.values(m))if(v?.isTexture)free(v);free(m)}if(o.isSkinnedMesh)free(o.skeleton)})
}
async function asset(plugin,file,signal){
 const bridge=globalThis.__BANGUMI_STANDALONE_BRIDGE__;
 if(bridge?.getBundledAssetUrl){
  const res=await fetch(bridge.getBundledAssetUrl("reading08/"+file),{signal});
  if(!res.ok)throw Error(file+" "+res.status);return res.arrayBuffer()
 }
 const v=plugin.app.vault;const base=plugin.manifest.dir||v.configDir+"/plugins/bangumi-manager";
 return v.adapter.readBinary(base+"/assets/reading08/"+file)
}
// Floating catalog with real hinged pages. The cover data stays in the DOM to support private vault URLs.
function folio(){
 const pivot=new T.Group(),book=new T.Group();pivot.add(book);
 const gold=new T.MeshStandardMaterial({color:0xe4b962,roughness:.45,metalness:.34,polygonOffset:true,polygonOffsetFactor:.65});
 const blue=new T.MeshStandardMaterial({color:0x34435e,roughness:.54});
 const vellum=new T.MeshStandardMaterial({color:0xfce6ba,roughness:.74});
 const leather=art(384,528,(c,w,h)=>{
  const grad=c.createLinearGradient(0,0,w,h);
  grad.addColorStop(0,"#394f71");grad.addColorStop(1,"#15283e");
  c.fillStyle=grad;c.fillRect(0,0,w,h);
  c.strokeStyle="#d8b87c";
  for(const d of [13,22,29]){c.lineWidth=d===22?4:1.4;c.strokeRect(d,d,w-d*2,h-d*2)}
  for(const x of [30,w-30])for(const y of [30,h-30]){
   c.save();c.translate(x,y);c.scale(x>50?-1:1,y>50?-1:1);
   c.beginPath();c.moveTo(0,74);c.quadraticCurveTo(5,9,76,0);c.lineTo(21,22);c.closePath();c.stroke();c.restore()
  }
  c.translate(w/2,h/2);c.lineWidth=2;
  for(const r of [51,85,91]){c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke()}
  for(let i=0;i<8;i++){
   c.rotate(Math.PI/4);c.beginPath();c.moveTo(0,17);c.lineTo(-14,42);c.lineTo(0,i%2?73:115);c.lineTo(14,42);c.closePath();c.stroke()
  }
 });
 leather.anisotropy=4;
 const backing=new T.MeshBasicMaterial({map:leather});
 const wings=[],panels=[];
 function makePage(){
  const page=art(1024,640,()=>{});page.anisotropy=6;return page
 }
 const page=makePage();
 const {paper,plate,createPageTurns}=require("./reading-endpaper.js");
 for(const sign of [-1,1]){
  const wing=new T.Group();book.add(wing);wings.push(wing);wing.rotation.y=sign*-.19;
  for(const [mat,y,ww,hh,dd] of [[blue,-.019,.17,.232,.008],[gold,-.013,.166,.229,.006],[vellum,0,.157,.218,.023]]){
   const o=new T.Mesh(new T.BoxGeometry(ww,hh,dd),mat);o.position.set(sign*(ww/2+.001),0,y);wing.add(o)
  }
  const cover=new T.Mesh(new T.PlaneGeometry(.169,.231),backing);
  cover.rotation.y=Math.PI;cover.position.set(sign*.086,0,-.0234);wing.add(cover);
  const g=new T.PlaneGeometry(.157,.218,4,4);
  for(let i=0;i<g.attributes.uv.count;i++){const t=g.attributes.uv;t.setX(i,t.getX(i)*.5+(sign>0?.5:0))}
  const gloss=new T.MeshBasicMaterial({map:page,side:T.DoubleSide});panels.push(gloss);
  const panel=new T.Mesh(g,gloss);panel.position.set(sign*.0795,0,.012);wing.add(panel)
 }
 // Keep the spine on the fixed panels only. Each side of a loose
 // sheet samples its own page and the reverse side reads left to right.
 const {bendSheet,rows,columns}=require("./reading-sheet.js");
 const g=new T.PlaneGeometry(.155,.215,columns,rows);g.translate(.0775,0,0);
 const colors=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
 g.setAttribute("color",colors);
 const leaf=new T.Group();book.add(leaf);leaf.visible=false;
 const front=new T.MeshBasicMaterial({map:page,transparent:true,vertexColors:true});
 const verso=front.clone();verso.side=T.BackSide;
 const back=g.clone();
 for(let j=0;j<g.attributes.uv.count;j++){
  const uv=g.attributes.uv,u=uv.getX(j)*.5*.155/.157,v=.5+(uv.getY(j)-.5)*.215/.218;
  uv.setXY(j,.5+u,v);back.attributes.uv.setXY(j,.5-u,v)
 }
 back.setAttribute('position',g.attributes.position);back.setAttribute('color',colors);
 g.boundingSphere=new T.Sphere(new T.Vector3(),.19);back.boundingSphere=g.boundingSphere;
 leaf.add(new T.Mesh(g,front),new T.Mesh(back,verso));
 const pages=createPageTurns({page,panels,front,back:verso,makePage,makePlate:()=>art(1024,640,plate),print});
 const updateBinding=require("./reading-binding.js").createBinding(book,wings,{blue,gold,vellum});
 function print(page,a){
  const c=page.image.getContext("2d");
  paper(c);
  c.textAlign="center";c.fillStyle="#8b6038";c.font="bold 40px Georgia";c.fillText("✦",256,137);
  c.fillStyle="#383450";c.font="700 54px SimSun";
  let lines=[],row="";
  for(const word of a.title.match(/[a-zA-Z0-9]+|./gu)||[]){
   if(row&&c.measureText(row+word).width>370){lines.push(row.trim());row=""}
   row+=word;
  }
  if(row.trim())lines.push(row.trim());
  if(lines.length>4)lines=[...lines.slice(0,3),lines[3]+"…"];
  lines.forEach((s,i)=>c.fillText(s,256,326+(i-(lines.length-1)/2)*68,375));
  c.font="32px SimSun";c.fillText(a.year||"藏 书",256,540);
  c.font="bold 43px SimSun";c.fillText(a.status,768,159);
  c.fillStyle="#ae7336";c.font="bold 87px Georgia";c.fillText(a.progress+" / "+(a.total||"–"),768,322,350);
  c.lineWidth=7;c.strokeStyle="#d6c4a3";c.strokeRect(623,392,290,12);
  c.fillRect(623,392,a.total?Math.min(1,a.progress/a.total)*290:0,12);
  c.font="bold 34px SimSun";c.fillStyle="#55424a";c.fillText(a.score?"★ "+a.score+" / 10":"✧",768,527);
  page.needsUpdate=true
 }
 let heading=0,aimYaw=-2.75,aimPitch=-.45;
 function bearing(yaw,exit){
  // Keep an unwrapped bearing through the half-turn. Once the fingers
  // are clear the book is free to go home while the viewer keeps spinning.
  if(!exit)heading=Math.atan2(Math.sin(yaw),Math.cos(yaw));
  else heading+=Math.atan2(Math.sin(yaw-heading),Math.cos(yaw-heading))*(1-ease((exit-.15)/.12));
  return heading
 }
 function faceReader(eyes,amount,exit){
  if(!exit){
   const toward=pivot.worldToLocal(eyes).sub(book.position);
   aimYaw=Math.atan2(toward.x,toward.z);
   aimPitch=-Math.atan2(toward.y,Math.hypot(toward.x,toward.z))
  }
  // Preserve the direction of the half turn when the target crosses -Z.
  book.rotation.set(mix(book.rotation.x,aimPitch,amount),mix(book.rotation.y,aimYaw>0?aimYaw-Math.PI*2:aimYaw,amount),
   mix(book.rotation.z,-.025,amount),"YXZ")
 }
 const inks=new Set();book.traverse(o=>{if(o.isMesh)inks.add(o.material)});
 let fade=-1,folding=0;
 function step(dt,t,wide,pulse,quiet,weight,idle){
  // The entire assembly follows the same eased route even when the
  // character is facing away. Fade only for actual mode changes.
  const alpha=quiet?weight:mix(Math.max(0,fade),weight,1-Math.exp(-dt*8.6));
  fade=alpha;pivot.visible=fade>.002;
  folding=mix(folding,idle.fold,quiet?1:1-Math.exp(-dt*8));
  const motion=pages.step(dt,idle,!pivot.visible||quiet,folding);
  leaf.visible=!!motion;
  if(!pivot.visible)return;
  for(const ink of inks){
   if(!ink.transparent){ink.transparent=true;ink.needsUpdate=true}
   ink.opacity=fade
  }
  updateBinding(folding);
  if(motion){
   bendSheet(g.attributes.position,ease(motion.age),motion.sign,colors);
   for(const obj of leaf.children)obj.renderOrder=5
  }
  book.rotation.set(-.48+.09*pulse+.064*Math.cos(t),-.23+.16*pulse,-.087-.043*Math.sin(t*1.5),"YXZ");
  book.position.y=(.012*Math.sin(t*1.8)+pulse*.032)*(1-idle.read);
  book.scale.setScalar(.92+wide*.24*(1-idle.read)+pulse*.035)
 }
 return {pivot,book,update:pages.update,step,turn:pages.turn,dispose:pages.dispose,bearing,faceReader,get visibility(){return fade}}

}

function createStage(host,plugin,night,reduced,onFail,light=false,prepareView,motion={level:"standard",reduced},opening){
 const gl=new T.WebGLRenderer({alpha:false,antialias:true,powerPreference:"high-performance"});
 const canvas=gl.domElement;canvas.setAttribute("aria-hidden","true");canvas.style.visibility="hidden";host.prepend(canvas);
 let shaderError=false;
 gl.debug.onShaderError=(ctx,program,vs,fs)=>{shaderError=true;console.error("Archive shader",ctx.getShaderInfoLog(vs),ctx.getShaderInfoLog(fs))};
 const dusk={value:night?1:0},glint={value:0},muzzle=new T.Vector3(),fore=new T.Vector3();
 let mask;
 const abort=new AbortController(),scene=new T.Scene(),cam=new T.PerspectiveCamera(24,1,.05,45);
 const hemi=new T.HemisphereLight(0xfff7ee,0xd8deee,1.92),sun=new T.DirectionalLight(0xfff5db,1.9);
 sun.position.set(3,5,4);scene.add(hemi,sun);
 let space,character,wand,mixer,action,head,socket,crystal,robe,animation=0,ref,closed=false,wide=0,goal=0,look=0,spin=0,lean=0,angle=0,pan=0,hover=0;
 let last=0,clock=0,w=10,h=10,drag=null,dirty=true;
 const v=new T.Vector3(),yAxis=new T.Vector3(0,1,0);
 function mode(d){
  night=d;dusk.value=+night;if(space){scene.remove(space);dispose(space)}
  const p=palettes[+d];
  if(light)scene.background=null;
  else{space=hall(d);scene.add(space);scene.background=new T.Color(p.bg)}
  scene.fog=new T.FogExp2(p.haze,d?.088:.111);sun.color.setHex(p.sun);hemi.color.setHex(d?0xd8e9ff:0xfff4dc);
  sun.intensity=d?1.51:1.78;
  dirty=true
 }
 mode(night);
 const acting=createPerformance(reduced),display=light?createArc(art,dispose,()=>dirty=true,reduced):null;
 const lens=light?createLens(gl):null,table=display||createTable(scene,art,()=>dirty=true);
 let freeHair=null,watch=0,watchGoal=0,heading=0;
 let deskGoal=0,desk=0,sweep=0,dir=0,hoverY=0,moveY=0,viewStart=0,deskStart=0,flight=0;
 const reader=createReader(art,dispose,()=>dirty=true,reduced);
 let dynamics=null,collar=null,orbit=0,theta=0,pitch=0,vertical=0,rear=0,retreat=0,push=0,arc=0;
 const reveal=require("./reading-reveal.js").createReveal(host);
 let idleTime=require("./reading-leisure.js").createLeisure();
 const focusEvent=()=>idleTime.wake();
 for(const evt of ["pointermove","pointerdown","wheel","keydown","focusin"])host.addEventListener(evt,focusEvent,{passive:true,signal:abort.signal});
 const framing=require("./reading-framing.js").createFolioFraming(reduced);
 const archive=folio();scene.add(archive.pivot);let focus=null;
 const glow=art(256,256,(c,w,h)=>{
  const g=c.createRadialGradient(128,128,0,128,128,128);g.addColorStop(0,"#ffffffff");g.addColorStop(.2,"#fffafdb5");g.addColorStop(.49,"#fcffff40");g.addColorStop(1,"#ffffff00");c.fillStyle=g;c.fillRect(0,0,w,h)
 });
 const water=require('./reading-water.js').createWater(scene,glow);
 let waterRig=null,wandDetails=null,spells=null,bar=72,paintAt=-1;
 const orb=require("./reading-orb.js").createOrb(motion,()=>dirty=true);
 const shade=new T.Mesh(new T.PlaneGeometry(1.4,1.02),new T.MeshBasicMaterial({map:glow,color:0x211630,transparent:true,opacity:.87,depthWrite:false}));shade.rotation.x=-Math.PI/2;shade.position.y=.011;scene.add(shade);
 const r=rand(165);const co=new Float32Array(3*185);
 for(let i=0;i<co.length;i+=3){co[i]=(r()-.5)*5;co[i+1]=r()*3;co[i+2]=r()*3.2-2.6}
 const cloud=new T.Points(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(co,3)),new T.PointsMaterial({color:0xffdda0,size:.032,map:glow,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));scene.add(cloud);
 const flare=new T.Sprite(new T.SpriteMaterial({map:glow,color:0x53edff,blending:T.AdditiveBlending,depthWrite:false,transparent:true}));scene.add(flare);flare.visible=false;
 const glyphs=new T.Group(),lit=new T.MeshBasicMaterial({color:0xffeda8,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending});
 for(let radius of [.83,.87,1])glyphs.add(new T.Mesh(new T.TorusGeometry(radius,.006,6,100),lit));
 for(let j=0;j<2;j++){
  const tri=new T.Mesh(new T.RingGeometry(.811,.832,3),lit);tri.rotation.z=j*Math.PI+.5236;glyphs.add(tri)
 }
 const rays=new T.Group();scene.add(rays);
 const trailGeom=new T.BufferGeometry().setAttribute("position",new T.BufferAttribute(new Float32Array(3*26),3));
 const trail=new T.Line(trailGeom,new T.LineBasicMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
 const stardust=new T.Points(trailGeom,new T.PointsMaterial({color:0xfff0ce,transparent:true,map:glow,size:.026,depthWrite:false,blending:T.AdditiveBlending}));
 trail.frustumCulled=stardust.frustumCulled=false;rays.add(trail,stardust);
 const gem=new T.InstancedMesh(new T.OctahedronGeometry(.029),lit,24);
 for(let i=0;i<24;i++)gem.setMatrixAt(i,new T.Matrix4().makeTranslation(.92*Math.cos(i*tau/24),.92*Math.sin(i*tau/24),0));glyphs.add(gem);scene.add(glyphs);
 function resize(){
  w=Math.max(1,host.clientWidth);h=Math.max(1,host.clientHeight);
  bar=host.querySelector(".orr-top")?.offsetHeight||72;
  const small=motion.level==="light",fine=motion.level==="high";
  gl.setPixelRatio(Math.min(devicePixelRatio||1,small?1:fine?2:1.75,(small?1376:fine?2560:1920)/Math.max(w,760)));gl.setSize(w,h,false);dirty=true
 }
 const size=new ResizeObserver(resize);size.observe(host);resize();
 function draw(now){
  if(closed||document.hidden)return;
  if(!dirty&&(reduced||motion.reduced)&&!orb.busy&&!reader.moving)return;
  if(!dirty&&motion.level==="light"&&!reader.moving&&paintAt>=0&&now-paintAt<31)return;
  paintAt=now;
  const dt=last?Math.min(.055,Math.max(0,now-last)/1000):1/60;last=Math.max(now,last);
  orb.step(dt,w,h,bar);const casting=orb.weight,mist=orb.focus;
  clock+=dt;
  const k=reduced?1:1-Math.exp(-dt*6),elapsed=reduced?0:clock;
  const pulse=acting.advance(dt);
  if(animation>0){animation=Math.max(0,animation-dt/1.23);wide=mix(viewStart,goal,ease(1-animation))}
  else wide=goal;
  if(flight>0){flight=Math.max(0,flight-dt/1.48);desk=mix(deskStart,deskGoal,ease(1-flight))}
  else desk=deskGoal;
  lean=mix(lean,hover,k);moveY=mix(moveY,hoverY,k);angle=mix(angle,spin,k);pan=mix(pan,look,k);
  dir*=Math.exp(-dt*1.45);sweep=mix(sweep,dir,k);
  const narrow=w<820,slim=w<580;
  theta=mix(theta,orbit,k);vertical=mix(vertical,pitch,k);rear=mix(rear,retreat,reduced?1:1-Math.exp(-dt*3.16));
  const aspect=w/h;
  const playing=host.classList.contains("orr-playing");
  const {mood,moment}=acting.response;
  const response=playing&&moment<1.85?Math.pow(Math.sin(moment*Math.PI/1.85),2):0;
  push=mix(push,response*([0,0,.048,-.069,.085][mood]||0),k);
  arc=mix(arc,.092*response*(mood===3?1:mood===2?-1:0),k);
  watch=mix(watch,watchGoal,k);
  const phase=acting.incantation;
  const power=!phase&&!playing&&acting.kind!==1&&acting.kind!==3?acting.phase:0;
  const surge=ease(power/.31)*ease((1-power)/.31);
  const bookSpace=!!focus&&!playing&&w/h>1.2&&w>880;
  const idle=idleTime.step(dt,!!character&&!orb.casting&&!reduced&&bookSpace&&desk<.01&&deskGoal===0&&!reader.active&&!phase&&!acting.phase&&Math.cos(angle)>.96&&!host.querySelector(".orr-pick:not([hidden]),.orr-shelf:not([hidden])"),night,archive.turn);
  const chant=ease(phase/.32)*ease((1-phase)/.38);
  const onShelf=desk*(1-ease(casting/.92));
  if(light){
   const a=display.frame(dt,onShelf,aspect,rear,theta,vertical,watch);
   heading=mix(heading,a,k);
  }
  framing.step(dt,aspect,angle,spin,wide,character&&bookSpace?(1-ease(desk/.36))*(1-idle.read):0);
  const pureSpan=(aspect<1.05?.527:.363)+.236*rear+.071*watch;
  const closeSpan=mix(pureSpan,aspect<1.05?1.78:1.51,chant);
  const span=mix(mix(mix(slim?1.24:narrow?1.13:1.06,slim?3.29:2.94,wide),light?closeSpan:mix(aspect<1.05?.677:.555,aspect<1.05?1.69:1.55,rear),desk)
    *(1+push)+framing.extraSpan,(aspect<1.04?1.76:1.54)+casting*(1-mist)*.117,casting);
  const centre=mix(mix(mix(narrow?1.405:1.395,.825,wide),light?mix(1.427-.031*rear-.015*watch,1.404,chant):mix(aspect<1.05?1.406:1.427,1.373,rear),desk)-.47*framing.extraSpan,1.348+.074*(1-mist),casting);
  const shift=idle.read*(1-wide);
  const viewX=mix(-(.076+.059*ease((1.59-aspect)/.39))*shift+mix(mix(slim?.67:narrow?.735:.711,slim?.66:narrow?.69:.684,wide),light?mix(aspect<1.05?.56:.734,aspect<1.05?.47:.58,chant)+sweep*.034-watch*.062:mix(aspect<1.05?.553:.645,.536,rear),desk)-framing.centreShift,mix(.5,.328,ease((aspect-.98)/.62)),casting);
  const z=span/(2*Math.tan(T.MathUtils.degToRad(cam.fov*.5)));
  const focusZ=onShelf*(light?.113:.53+.1*rear),orbitAngle=onShelf*(light?heading*.67:theta*(.339-.19*rear)+sweep*.043);
  const tx=light?-.005*desk:mix(0,-.028,desk*rear);
  const cx=mix(-.06+lean*.066+arc,.008+lean*.008,desk);
  const height=onShelf*(light?-.025+vertical*.051:vertical*mix(.105,.235,rear)+.146*rear);
  cam.aspect=aspect;cam.position.set(tx+cx+Math.sin(orbitAngle)*(z-focusZ),centre+.018+height,focusZ+Math.cos(orbitAngle)*(z-focusZ));
  cam.lookAt(tx,centre,focusZ);cam.setViewOffset(w,h,w*(.5-viewX),0,w,h);cam.updateProjectionMatrix();
  const onTable=onShelf>.01,orbSight=orb.sight(cam);
  if(!light)table.frame(cam,dt,onShelf,reduced,aspect,rear);
  shade.visible=!light;
  cloud.visible=!light;
  // Place the book before posing the arm. Both reach and release use
  // the live printed surface, including the swing around the spine.
  // Return from a close-up and a wide shot to the same reachable pose.
  const avoid=ease((.962-Math.cos(angle))/.61);
  const pageZ=.43+.125*avoid+.055*surge;
  const bx=Math.min(.353,(.98-viewX)*span*(w/h)*(1-pageZ/cam.position.z)-.184);
  const ax=mix(Math.max(.136,bx),Math.min(.59,span*(w/h)*.16),wide);
  const ay=mix(1.308,1.032,wide)+avoid*(.039+.078*wide)-.041*surge;
  const pageScale=mix(.735,1,wide)*(1-.18*avoid-.15*surge);
  const pageX=framing.pageX(ax-.029*avoid,pageScale,aspect,span,viewX,cx,cam.position.z,pageZ);
  const arrive=ease(idle.read/.928);
  // Turn into a three-quarter view just for the close shot. In the
  // full-body view keep the feet planted and turn from the waist.
  const yaw=angle-.115+pan*.032+shift*(.31-.72*Math.sin(angle));
  const folioYaw=arrive*(archive.bearing(yaw,idle.exit)+.48);
  archive.pivot.rotation.y=folioYaw;
  archive.pivot.position.set(
   mix(pageX,.164,arrive),
   mix(ay+framing.lift,1.337,arrive)-idle.sleep*.099,
   mix(pageZ,.418+(idle.direction<0 ? .055 : .002)*idle.reach,arrive)
  );
  if(folioYaw)archive.pivot.position.applyAxisAngle(yAxis,folioYaw);
  archive.pivot.scale.setScalar(mix(pageScale,.715,idle.read));
  // Fade the folio out of the cheek gesture and its hit test together.
  const visibility=bookSpace?(1-ease(casting/.62))*(1-ease(desk/.36))*(1-ease(idle.sleep/.74)):0;
  archive.step(dt,elapsed,wide,pulse,reduced,visibility,idle);
  if(character){
   wandDetails?.restore();spells?.restore();dynamics?.restore();waterRig?.restore();
   acting.restore();
   if(action){action.time=pulse;mixer.update(0)}
   character.rotation.y=mix(mix(yaw,-.082+pan*.04,desk),.062,casting);
   acting.setPower?.(surge);
   acting.tick(dt,desk,dir,pan,playing,onTable?table.sight:null,idle,reader.active,orbSight);
   if(robe)robe.scale.y=1+.0029*Math.sin(elapsed*1.68);
   waterRig?.pose(phase,power,idle,acting.kind===3?acting.phase:0,archive);
   spells?.pose(dt,phase,casting,idle,orbSight);
   wandDetails?.pose();
   acting.finishGaze?.(archive.book);
   character.updateMatrixWorld(true);
   // The forward vector comes from the head joint, independent of the rolled neck.
   if(head){
    head.getWorldPosition(muzzle);fore.set(0,0,1).applyQuaternion(character.quaternion);
    const skinned=character.getObjectByName('Atlas_Face');
    if(skinned?.skeleton){
     const sk=skinned.skeleton,bi=sk.bones.indexOf(head);
     if(bi>=0)fore.set(0,0,1).transformDirection(sk.boneInverses[bi]).transformDirection(head.matrixWorld);
    }
    glint.value=T.MathUtils.smoothstep(fore.dot(v.copy(cam.position).sub(muzzle).normalize()),.51,.947)*.82;
   }
   if(wand&&socket){
    socket.getWorldPosition(wand.position);ref.getWorldPosition(v);v.sub(wand.position).normalize();
    wand.quaternion.setFromUnitVectors(yAxis,v);
    wand.rotateY(angle*(1-casting)-.08);
    if(crystal){crystal.getWorldPosition(flare.position);flare.visible=true;flare.scale.setScalar(.165+.035*Math.sin(elapsed*2.4)+.14*pulse)}
   }
  }
  if(dynamics){wand.updateMatrixWorld(true);dynamics.step(dt);wandDetails?.step(dt)}
  collar?.step(dt);
  const tip=phase&&acting.handTip;
  water.frame(waterRig,tip,crystal,orb.casting?0:phase,orb.casting?0:power);
  display?.guide(tip&&!orb.casting&&!orb.ranking?water.center:null,cam,phase);
  const motif=acting.kind,beat=acting.phase;
  reveal.frame(dt,beat,motif,crystal,cam,flare,w,h);
  glyphs.visible=!orb.casting&&motif!==3&&!!character&&!power&&pulse>.03&&desk<.5;lit.opacity=pulse*.96;
  lit.color.setHex(motif===0?0xffeda8:motif===1?0x69e2ff:0xffbe62);
  rays.visible=!orb.casting&&motif!==3&&!!character&&!power&&motif!==0&&pulse>.01&&desk<.5;
  if(rays.visible){
   // A shower of sparks fans out from the actual tip. The short return
   // and the longer selecting sweep use different trajectories.
   const radius=motif===2?.33:.187;
   const m=trail.geometry.attributes.position;
   for(let i=0;i<m.count;i++){
    const frac=i/(m.count-1),u=Math.max(0,beat-.21*frac);
    const a=u*(motif===2?7.7:-5.3),r=radius*Math.sin(Math.PI*u);
    m.setXYZ(i,flare.position.x+Math.cos(a)*r,flare.position.y+Math.sin(a)*r-.08*frac,flare.position.z+.08*frac)
   }
   m.needsUpdate=true;trail.material.opacity=pulse*.82;
   trail.material.color.copy(lit.color);stardust.material.opacity=pulse
  }
  if(glyphs.visible){
   glyphs.position.copy(flare.position);
   glyphs.position.lerp(v.set(-.405,1.035,.31),ease(pulse));
   glyphs.scale.setScalar(.07+pulse*(motif===0?.368:motif===1?.192:.311));glyphs.rotation.z=clock*(motif===1?-1.99:1.4)
  }
  cloud.rotation.y=elapsed*.022;cloud.position.y=.044*Math.sin(elapsed*.6);
  if(light)lens.draw(scene,cam,display,onShelf,watch,night,Math.max(chant,casting),!playing&&!reader.active,mist,casting);
  else gl.render(scene,cam);
  orb.render(gl,cam,orb.casting||orb.ranking?acting.handTip:null,crystal,night,lens?.background,elapsed);
  reader.render(gl,dt,w,h);dirty=false
 }
 function loop(t){if(closed)return;draw(t);refLoop=requestAnimationFrame(loop)}
 let refLoop=0;
 const wake=()=>{dirty=true};
 document.addEventListener('visibilitychange',wake,{signal:abort.signal});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();onFail(Error('WebGL context lost'))},{signal:abort.signal});
 const loader=new GLTFLoader();
 const load=async file=>{
  const buffer=await asset(plugin,file,abort.signal);
  if(closed)throw Error('Closed');
  const result=await loader.parseAsync(buffer,"");
  if(closed){dispose(result.scene);throw Error('Closed')}
  scene.add(result.scene);return result
 };
 async function noseMask(){
   const data=await asset(plugin,"F07R_NoseMask.png",abort.signal);
   const bitmap=await createImageBitmap(new Blob([data],{type:"image/png"}),{colorSpaceConversion:"none"});
   if(closed){bitmap.close();return}
   mask=new T.Texture(bitmap);mask.flipY=false;mask.needsUpdate=true;
 }
 // The reading room works with or without a separately provided character.
 async function hasActor(){
  const bridge=globalThis.__BANGUMI_STANDALONE_BRIDGE__;
  if(bridge?.hasReadingActor)return bridge.hasReadingActor();
  if(bridge?.getBundledAssetUrl)return true;
  const v=plugin.app?.vault;
  if(!v?.adapter?.exists)return true;
  const base=plugin.manifest.dir||v.configDir+"/plugins/bangumi-manager";
  return v.adapter.exists(base+"/assets/reading08/Roxy_F08.glb")
 }
 const ready=hasActor().then(present=>{
  if(closed||!present){dirty=true;return}
  return Promise.all([load("Roxy_F08.glb"),load("Roxy_Staff.glb"),noseMask()]).then(([a,b])=>{
  if(closed)return;
  character=a.scene;wand=b.scene;socket=character.getObjectByName("WandSocket");ref=character.getObjectByName("WandAim");
  crystal=wand.getObjectByName("Staff_Crystal");head=character.getObjectByName("head");robe=character.getObjectByName("upperChest");
  if(!socket||!ref||!crystal||!head||!a.animations.length)throw Error("Incomplete skeleton");
  mixer=new T.AnimationMixer(character);action=mixer.clipAction(a.animations[0]);action.play();action.paused=true;
  // The file opens in a T pose. Sample the actual first grip before deriving offsets.
  mixer.update(0);character.updateMatrixWorld(true);
  if(acting.bind(character).length!==5)throw Error("Missing or ambiguous performance bones");
  character.traverse(o=>{
   if(!o.isMesh)return;
   o.frustumCulled=false;
   const old=o.material;
   if(!old.map)throw Error("Missing atlas");
   old.map.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy());
   const mat=new T.MeshBasicMaterial({map:old.map,side:T.DoubleSide,fog:false});
   const face=old.name.includes("Face"),hair=/_(Locks|Weave)$/.test(old.name);
   mat.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <color_fragment>","#include <color_fragment>\nvec3 fN=normalize(vArchiveNorm); float edge=pow(1.-abs(fN.z),3.); float bounce=0.045*max(0.0,dot(fN,normalize(vec3(.63,.52,.28)))); diffuseColor.rgb*= "+(face?"1.01":"0.955")+"+bounce; diffuseColor.rgb+=vec3(1.,.77,.49)*edge*"+(face?".018":".055")+";");
    s.vertexShader=s.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 vArchiveNorm;").replace("#include <project_vertex>","#include <project_vertex>\nvArchiveNorm=normalize(transformedNormal);");
    s.fragmentShader="varying vec3 vArchiveNorm;\n"+s.fragmentShader;
    s.uniforms.archiveDusk=dusk;
    s.fragmentShader="uniform float archiveDusk;\n"+s.fragmentShader.replace("#include <opaque_fragment>","outgoingLight=mix(outgoingLight,outgoingLight*vec3(.82,.84,1.06)+vec3(.032,.024,.048)*(.55+edge)+vec3(.11,.06,.019)*pow(max(-fN.x,0.),2.),archiveDusk);\n#include <opaque_fragment>");
    if(hair){
     // Reduce the magenta tint in baked hair shadows without flattening
     // bright strands. A broad specular lobe follows the view normal.
     s.fragmentShader=s.fragmentShader.replace("#include <opaque_fragment>",
      "float blue=smoothstep(.008,.084,diffuseColor.b-diffuseColor.r);"+
      "float occlusion=1.-smoothstep(.018,.142,diffuseColor.r);"+
      "float gloss=pow(max(0.,dot(fN,normalize(vec3(-.26,.36,.92)))),26.);"+
      "outgoingLight+=blue*(occlusion*vec3(.021,.028,.048)+gloss*vec3(.021,.029,.055));\n#include <opaque_fragment>");
    }
    if(face){
     acting.setup(s);
     s.uniforms.roxyGlint=glint;s.uniforms.roxyMask={value:mask};
     s.fragmentShader="uniform float roxyGlint; uniform sampler2D roxyMask;\n"+s.fragmentShader.replace("#include <opaque_fragment>","vec2 rt=(vMapUv-vec2(.421875,.421875))*8.; float g=texture2D(roxyMask,rt).r*roxyGlint; outgoingLight=mix(outgoingLight,vec3(1.,.94,.92),g);\n#include <opaque_fragment>");
    }
   };
   mat.customProgramCacheKey=()=>face?'face':hair?'hair':'fabric';
   o.material=mat;old.dispose()
  });
  wand.traverse(o=>{if(o.isMesh){o.material.roughness=.72;o.material.metalness=.12;o.material.fog=false}});
  require('./reading-mantle.js').insetMantleEdge(character);
  require('./reading-shoulder.js').fitCollars(character);
  require('./reading-cape-fit.js').fitCapeEdges(character);
  collar=require('./reading-collar.js').bindCollar(character,reduced);
  require('./reading-locks.js').refineLocks(character);
  require('./reading-plaits.js').refinePlaits(character);
  dynamics=createDynamics(character,wand,reduced);freeHair=installHair(character);
  waterRig=require('./reading-water-pose.js').createWaterPose(character);
  wandDetails=require('./reading-wand.js').bindWand(character,wand,reduced);
  spells=require('./reading-spells.js').bindSpells(character,reduced,waterRig);
  })
 }).then(async()=>{
  // The two glTF roots may finish in either order. Nothing drives the scene
  // until the rig, its prop and the requested opening view are all ready.
  if(closed)return;
  if(display)await display.openingArt();
  if(closed)return;
  if(document.hidden)await new Promise(resolve=>{
   const resume=()=>{
    if(document.hidden&&!closed)return;
    document.removeEventListener('visibilitychange',resume);
    abort.signal.removeEventListener('abort',resume);
    resolve()
   };
   document.addEventListener('visibilitychange',resume);
   abort.signal.addEventListener('abort',resume,{once:true})
  });
  if(closed)return;
  if(opening)await opening;
  if(closed)return;
  prepareView?.();
  resize();
  draw(performance.now());
  if(shaderError)throw Error("Shader failed");
  if(closed)return;
  canvas.style.visibility="";
  refLoop=requestAnimationFrame(loop)
 });
 function close(){
  if(closed)return;closed=true;abort.abort();size.disconnect();cancelAnimationFrame(refLoop);
  reveal.dispose();archive.dispose();orb.dispose();wandDetails?.dispose();spells?.restore();acting.dispose?.();reader.close();lens?.close();waterRig?.dispose();freeHair?.();dynamics?.dispose();collar?.dispose();table.close();mixer?.stopAllAction();if(mixer)mixer.uncacheRoot(character);
  mask?.source?.data?.close?.();mask?.dispose();dispose(scene);gl.dispose();gl.forceContextLoss();canvas.remove()
 }
 return {ready,close,mode,reader,get hasActor(){return !!character},
  orbit(a,b){orbit=a;pitch=b;dirty=true},back(v){retreat=v;dirty=true},
  focusCharacter(v){watchGoal=v;dirty=true},
  invoke(order){spells?.select(order);if(character)orb.invoke(order);acting.invoke();dirty=true},
  motion(profile){
   if(reduced!==profile.reduced){
    reduced=profile.reduced;
    // Resolve in-flight choices before the quiet renderer stops ticking.
    // Cloth sets up the base ribbon channels before the wand adds its three.
    for(const part of [acting,display,reader,framing,dynamics,collar,wandDetails,spells])part?.reduceMotion?.(reduced);
    if(reduced){
     animation=flight=sweep=dir=0;desk=deskGoal;wide=goal;
     idleTime=require("./reading-leisure.js").createLeisure();
     if(reveal.active){reveal.settle();flare.material.color.setHex(0x53edff)}
    }
   }
   motion=profile;orb.tune(profile);resize()
  },
  summon(state){
   if(!character)return false;
   reveal.cancel();idleTime.wake();table.release();hover=hoverY=0;
   spells?.select("orb");acting.invoke();orb.open(state);dirty=true;return true
  },
  waterText(s){orb.write(s)},waterMove(x,y,down,force){orb.steer(x,y,down,force)},
  dismissWater(){orb.leave();idleTime.wake();dirty=true},
  react(hit){acting.respond(hit);dirty=true},resetReaction(){acting.reset();dirty=true},
  hitsBook(x,y){
   if(archive.visibility<.35)return false;
   const box=canvas.getBoundingClientRect(),ray=new T.Raycaster();
   ray.setFromCamera(new T.Vector2((x-box.left)/box.width*2-1,1-(y-box.top)/box.height*2),cam);
   // Invisible page groups still have visible children in Three.js.
   return ray.intersectObject(archive.pivot,true).some(({object})=>{
    for(let node=object;node;node=node.parent)if(!node.visible)return false;
    return true
   })
  },
  page(a,d=0){if(focus?.id!==a?.id){idleTime.wake();reveal.cancel()}if(a)archive.update(a,d);focus=a;dirty=true},
  wide(value){if(value===goal)return;viewStart=wide;goal=value;animation=reduced?0:1;acting.request(value?0:1);dirty=true},
  desk(value,instant=false){deskStart=desk;deskGoal=value;flight=reduced||instant?0:1;
   if(instant)desk=value;
   if(value&&!instant&&!reduced){spells?.select("");acting.invoke()}
   watchGoal=retreat=0;hover=hoverY=0;spin=0;look=-.47;acting.notice();dirty=true},
  books(items,index,d,arrange=false){if(d){dir=Math.sign(d);acting.notice()}table.set(items,index,d,arrange);dirty=true},
  hit(x,y){return table.hit(x,y,cam,canvas)},
  hover(slot){table.hover(slot)},
  spacing(){return display?.spacing(w)||w*.21},
  lift(u,direct){table.drag(u,direct);dir=u;acting.notice();dirty=true},
  drop(){table.release();dirty=true},
  inspect(){acting.notice(true);dirty=true;return table.inspect?.()},
  acknowledge(){acting.notice(true);dirty=true},
  get choosing(){return reveal.active},
  cancelPick(){reveal.cancel()},
  pick(item,apply,done){
   if(reduced||!character||!crystal){apply();done();return}
   if(reveal.start(item,apply,done)){
    acting.request(3);acting.notice(true);look=-.86;dirty=true
   }
  },
  glance(value){look=value;acting.notice();dirty=true},cast(type=2){acting.request(type);acting.notice(true);dirty=true},
  point(x,y=0){hover=x;hoverY=y;dirty=true},rotate(v){spin=v;dirty=true},get spin(){return spin}}
}
module.exports={createStage};
