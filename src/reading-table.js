"use strict";
const T=require("three");
const mix=(a,b,u)=>a+(b-a)*u;
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
function createTable(scene,art,dirty){
 const group=new T.Group(),ray=new T.Raycaster();group.visible=false;scene.add(group);
 const box=new T.BoxGeometry(),plane=new T.PlaneGeometry();
 const material=(color,metalness=.05,roughness=.67,map=null)=>new T.MeshStandardMaterial({color,metalness,roughness,map});
 const brass=material(0xeab668,.46,.35),ink=material(0x21344a),leather=material(0x763e31),paper=material(0xffe4b4),oak=material(0x5e3727);
 const wood=art(1024,512,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#a16a41');g.addColorStop(.5,'#724634');g.addColorStop(1,'#442730');
  c.fillStyle=g;c.fillRect(0,0,w,h);
  for(let i=0;i<740;i++){
   c.strokeStyle=i%2?'#fed58d16':'#160d261c';c.beginPath();
   for(let k=-2;k<36;k++)c.lineTo(k*32,i*.74+Math.sin(k*.54+i*.06)*3+Math.cos(i*17+k*.4)*1.6);
   c.stroke()
  }
 });
 function add(parent,mat,x,y,z,w,h,d,geo=box){
  const m=new T.Mesh(geo,mat);parent.add(m);m.position.set(x,y,z);m.scale.set(w,h,d);return m
 }
 add(group,material(0xfff1df,.02,.74,wood),0,-.045,.03,5,.087,1.42);
 add(group,ink,0,.001,0,2.28,.005,.69);
 for(const sign of [-1,1]){
  for(const d of [.327,.316])add(group,brass,0,.0045,d*sign,2.19,.001,.002);
  add(group,oak,0,.012,sign*.408,5,.023,.087);
  add(group,brass,0,.025,sign*.381,5,.003,.004)
 }
 const ring=new T.RingGeometry(.989,1,96);
 for(const r of [.236,.248,.291]){
  const disk=add(group,brass,0,.005,0,r,r,1,ring);disk.rotation.x=-Math.PI/2
 }
 for(let i=0;i<56;i++){
  const a=i*Math.PI/28;add(group,brass,Math.sin(a)*.263,.005,Math.cos(a)*.263,.002,.001,i%7?.012:.037).rotation.y=a
 }
 const shadow=art(256,256,(c,w,h)=>{
  const g=c.createRadialGradient(128,128,5,128,128,126);
  g.addColorStop(0,"#0d0a16ec");g.addColorStop(1,"#120b1800");c.fillStyle=g;c.fillRect(0,0,w,h)
 });
 const shade=new T.MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false});
 function stack(x,z,n){
  const pile=new T.Group();group.add(pile);pile.position.set(x,0,z);
  for(let i=0;i<n;i++){
   const book=new T.Group();pile.add(book);book.position.y=.027+.054*i;book.rotation.y=Math.sin(i*4+x)*.19;
   const mat=[leather,ink,oak][i%3];
   add(book,paper,0,0,0,.32,.043,.20);
   for(const s of [-1,1]){
    add(book,mat,0,s*.024,0,.339,.008,.22);
    add(book,brass,s*.118,0,.11,.007,.053,.008)
   }
   add(book,mat,0,0,.106,.338,.051,.01);
   add(book,brass,0,0,.112,.085,.003,.001)
  }
 }
 stack(-.68,.165,4);stack(.939,.075,3);
 // A fixed desk with a front apron and turned legs. The camera can retreat
 // without carrying the furniture along with it.
 add(group,oak,0,-.181,.56,4.95,.21,.085);
 add(group,brass,0,-.26,.611,4.95,.012,.011);
 for(const sign of [-1,1]){
  for(const z of [-.44,.54]){
   add(group,oak,sign*1.92,-2.03,z,.17,3.98,.17);
   for(const y of [-.27,-.41,-.84,-.96])add(group,brass,sign*1.92,y,z,.19,.032,.19)
  }
 }
 // A catalogue cabinet beneath the reading surface, seen from the rear shelf.
 const cabinet=new T.Group();group.add(cabinet);
 const drawer=material(0xf1d3b9,.01,.8,wood),edge=material(0x382532);
 add(cabinet,edge,0,-2.87,.29,3.82,5.22,.38);
 for(let k=0;k<5;k++){
  const y=-.599-.62*k;
  for(let i=-2;i<=2;i++){
   const x=i*.724;
   add(cabinet,drawer,x,y,.513,.704,.595,.127);
   add(cabinet,oak,x,y,.58,.62,.515,.016);
   add(cabinet,brass,x,y+.058,.596,.311,.169,.024);
   add(cabinet,paper,x,y+.058,.612,.267,.129,.013);
   add(cabinet,oak,x,y+.058,.62,.065+((i+3)*17+k)%9*.012,.021,.005);
   add(cabinet,brass,x,y-.108,.643,.228,.031,.104)
  }
  add(cabinet,edge,0,y-.31,.585,3.8,.02,.021)
 }
 // Batch identical solids without touching interactive or hinged meshes.
 const batches=new Map();
 for(const m of cabinet.children){
  if(!batches.has(m.material))batches.set(m.material,[]);
  m.updateMatrix();batches.get(m.material).push(m.matrix)
 }
 cabinet.clear();
 for(const [mat,transforms] of batches){
  const mesh=new T.InstancedMesh(box,mat,transforms.length);
  transforms.forEach((t,i)=>mesh.setMatrixAt(i,t));cabinet.add(mesh)
 }
 batches.clear();
 const frame=new T.Group();group.add(frame);
 const spines=[leather,oak,ink,material(0x516662),material(0x733e47)];
 for(let k=0;k<2;k++){
  const sign=2*k-1;
  add(frame,oak,sign*2.15,.12,0,.168,2.52,.28);
  add(frame,brass,sign*2.058,.12,.131,.012,2.44,.015);
  for(let i=0;i<5;i++){
   const ht=1.19+.21*Math.sin(i*3.5+sign*.33);
   const stack=new T.Group();frame.add(stack);stack.position.set(sign*(1.38+i*.15),-.837,.02);
   stack.rotation.z=sign*(i===0?-.107:.01);
   add(stack,spines[(i+k)%5],0,ht/2,0,.145,ht,.43);
   for(const py of [.067,.139,ht-.31,ht-.174])add(stack,brass,0,py,.218,.139,.012,.005);
   add(stack,brass,0,ht-.53,.218,.062,.212,.005)
  }
 }
 for(const y of [-.884,1.18]){
  add(frame,oak,0,y,0,4.4,.105,.55);add(frame,brass,0,y,.278,4.34,.013,.009)
 }
 frame.visible=false;
 // A loose page on her side of the desk turns only after the reader stops moving.
 const journal=new T.Group();group.add(journal);journal.position.set(.606,.031,-.31);journal.rotation.y=-.28;
 const parchment=art(256,384,(c,w,h)=>{
  c.fillStyle="#fff3cd";c.fillRect(0,0,w,h);c.strokeStyle="#ad8158";c.strokeRect(9,10,w-18,h-20);
  c.fillStyle="#95634a";c.fillRect(78,34,100,8);c.fillStyle="#76513b";
  for(let k=0;k<19;k++)c.fillRect(31,70+k*14,151+34*Math.sin(k*125),2);
 });
 const inkPage=material(0xfff1ca,.01,.73,parchment);inkPage.side=T.DoubleSide;
 for(const sign of [-1,1]){
  const half=new T.Group();journal.add(half);half.rotation.z=sign*.165;
  add(half,leather,.123*sign,-.019,0,.254,.008,.312);
  add(half,paper,.12*sign,0,0,.239,.03,.297);
  add(half,inkPage,.12*sign,.016,0,.239,.297,1,plane).rotation.x=-Math.PI/2
 }
 const leaf=new T.Group();journal.add(leaf);leaf.position.y=.017;
 const sheet=new T.PlaneGeometry(.238,.296,16,1);
 for(let i=0;i<sheet.attributes.position.count;i++){
  const p=sheet.attributes.position;p.setZ(i,.019*Math.cos(p.getX(i)*13.2))
 }
 add(leaf,inkPage,.12,0,0,1,1,1,sheet).rotation.x=-Math.PI/2;
 // No free bookmark crossing the hinge. Each face of the page stays above
 // the page block, even during the last part of the turn.
 leaf.position.y=.022;
 let quietTime=0,activity=0,activeSlot=null;
 const focusPoint=new T.Vector3();
 const sight={active:false,x:0,y:0,z:0,away:0};
 let silence=0,reading=0,turning=false;
 // Brass reading lamp on the far side of the desk.
 function lathe(x,z,arr,mat){
  const g=new T.LatheGeometry(arr.map(p=>new T.Vector2(...p)),32);
  return add(group,mat,x,0,z,1,1,1,g)
 }
 lathe(-.637,-.214,[[.116,0],[.11,.025],[.067,.033],[.029,.061],[.018,.08],[.012,.544],[.056,.58],[.011,.638],[.001,.639]],brass);
 lathe(-.637,-.214,[[.135,.409],[.138,.424],[.117,.46],[.061,.577],[.052,.58]],new T.MeshBasicMaterial({color:0xffdd93,side:T.DoubleSide}));
 for(const [y,r] of [[.411,.137],[.429,.133],[.575,.063]]){
  const band=new T.TorusGeometry(r,.005,8,48);
  add(group,brass,-.637,y,-.214,1,1,1,band).rotation.x=Math.PI/2
 }
 const light=new T.PointLight(0xffc46e,.021,.29,1.75);group.add(light);light.position.set(-.637,.40,-.214);
 const glow=art(128,128,(c,w,h)=>{
  const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,"#fff7b4a8");g.addColorStop(1,"#ff9b3700");c.fillStyle=g;c.fillRect(0,0,w,h)
 });
 const pool=new T.Sprite(new T.SpriteMaterial({map:glow,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
 pool.position.set(-.637,.46,-.12);pool.scale.set(.68,.68,1);group.add(pool);
 // The side copies sit behind the selected volume in the lamplight.
 const gild=material(0xb18a50,.36),pad=material(0x482e29);
 for(const [y,r,h,m] of [[.011,.214,.012,pad],[.018,.204,.004,brass],[.022,.198,.005,ink]]){
  add(group,m,0,y,.018,1,1,1,new T.CylinderGeometry(r,r,h,72))
 }
 for(let k=0;k<36;k++){
  const a=k*Math.PI/18;
  add(group,gild,Math.sin(a)*.188,.025,Math.cos(a)*.188+.018,.002,.001,k%3?.008:.018).rotation.y=a
 }
 let over=null;
 const slots=[];
 for(let i=0;i<5;i++){
  const object=new T.Group();group.add(object);
  add(object,ink,0,0,0,.238,.34,.036);
  for(let j=-3;j<=3;j++)add(object,gild,.121,0,j*.004,.001,.324,.00072);
  add(object,paper,.003,0,0,.235,.327,.037);
  for(const s of [-1,1]){
   add(object,brass,0,0,s*.021,.24,.339,.006);
   add(object,ink,0,0,s*.024,.235,.334,.002);
   add(object,brass,-.119,.124*s,0,.005,.008,.047)
  }
  const texture=art(512,740,()=>{});texture.anisotropy=8;
  const surface=add(object,new T.MeshBasicMaterial({map:texture}),.002,0,.0254,.219,.319,1,plane);
  const under=add(group,shade,0,.007,0,.54,.32,1,plane);under.rotation.x=-Math.PI/2;
  const slot={object,surface,texture,under,item:null,dx:0};slots.push(slot);surface.userData.slot=slot
 }
 let closed=false,slide=0,aim=0,pull=0,raise=0,grip=0,twist=0,az=0,drift=0,closeUp=0;
 function fill(s,item){
  s.item=item;const tex=s.texture,c=tex.image.getContext("2d");
  // A titled cloth cover remains usable for missing or cross-origin artwork.
  c.fillStyle="#304660";c.fillRect(0,0,512,740);c.strokeStyle="#c8aa70";c.lineWidth=4;c.strokeRect(24,24,464,692);
  c.fillStyle="#ffe6b3";c.textAlign="center";c.font="bold 49px SimSun";
  const str=Array.from(item.title);for(let i=0;i<Math.min(32,str.length);i+=8)c.fillText(str.slice(i,i+8).join(""),256,275+i*8,416);
  tex.needsUpdate=true;
  if(!item.cover)return;
  (async()=>{
   let img;
   try{
    if(item.coverBytes){
     const bytes=await item.coverBytes();if(closed||s.item!==item)return;
     img=await createImageBitmap(new Blob([bytes]))
    }else{
     img=new Image();img.crossOrigin="anonymous";img.src=item.cover;await img.decode()
    }
    if(closed||s.item!==item)return;
    const w=img.width,h=img.height,f=Math.max(512/w,740/h);
    c.drawImage(img,(512-w*f)/2,(740-h*f)/2,w*f,h*f);tex.needsUpdate=true;dirty()
   }catch(_){/* The original image remains available in the standard view. */}
   finally{img?.close?.()}
  })()
 }
 function set(items,pos,direction){
  silence=0;over=null;activity=direction?2.6:1.4;activeSlot=null;
  if(!direction&&items[pos]!==slots.find(o=>o.item&&o.dx===0)?.item)closeUp=0;
  if(direction){slide=clamp(slide+direction,-1.25,1.25);aim=direction*.54;closeUp=0}
  const wanted=new Map(),n=items.length;
  for(const dx of [0,1,-1,2,-2]){
   const a=items[(pos+dx+n)%n];if(a&&!wanted.has(a))wanted.set(a,dx)
  }
  for(const s of slots){
   if(!wanted.has(s.item))s.item=null;
   else{s.dx=wanted.get(s.item);wanted.delete(s.item)}
  }
  for(const [a,dx] of wanted){
   const s=slots.find(o=>!o.item);s.dx=dx;fill(s,a)
  }
 }
 function frameBooks(cam,dt,u,reduced,ratio,rear){
  group.visible=u>.005;if(!group.visible)return;
  const k=reduced?1:1-Math.exp(-dt*9);
  slide=mix(slide,0,k);raise=mix(raise,grip,k);twist=mix(twist,pull,k);
  drift=mix(drift,closeUp,k);
  aim*=Math.exp(-dt*2.1);az=mix(az,aim,k);
  activity=Math.max(0,activity-dt);
  if(!activity&&!grip){
   silence+=dt;quietTime+=dt
  }
  const rest=quietTime%19;
  sight.away=activity?0:clamp((rest-12)/1.35,0,1)*clamp((17-rest)/1.23,0,1);
  if(!reduced&&silence>5.3&&!turning&&sight.away<.05){turning=true;silence=0}
  if(turning){reading=Math.min(1,reading+dt*.9);if(reading>=1){turning=false;reading=0}}
  leaf.visible=turning;journal.visible=true;
  leaf.rotation.z=.19+(Math.PI-.38)*reading*reading*(3-2*reading);
  const size=.478*Math.tan(12*Math.PI/180)*2;
  group.scale.setScalar(size);
  group.position.set((ratio<1.05?-.048:-.254)*Math.min(1.77,ratio)*size+.00456,(ratio<1.05?1.359:1.38)-1.35*(1-u),ratio<1.05?1.114:.82754);
  group.rotation.y=0;
  // Keep the reading copy visible to the side of the user's books.
  journal.position.x=ratio<1.05?.475:.617;
  cabinet.visible=true;
  frame.visible=rear>.735;
  if(frame.visible){
   frame.scale.setScalar((ratio<1.05?.82:1.14)*(1+Math.max(0,.96-rear)*4));
   frame.position.set(0,-.03,ratio<1.05?6.63:8.72);
   frame.rotation.y=0
  }
  for(const s of slots){
   const {object:o,under}=s;o.visible=under.visible=!!s.item;if(!s.item)continue;
   const delta=s.dx+slide,d=Math.abs(delta),f=Math.max(0,1-d),up=f*(raise*.062+drift*.076);
   const X=delta*(ratio<1?.257:.292),Z=-.138*d+up*.87+f*.035;
   const settle=clamp(2-d,0,1)*clamp((u-.56)*2.28,0,1);
   if(settle<.01){o.visible=under.visible=false;continue}
   s.hover=mix(s.hover||0,over===s&&d>.6?1:0,k);
   s.surface.material.color.setScalar(.66+.34*f+.22*s.hover);
   const scale=(1+up*1.3-.185*Math.min(d,1))*settle;
   o.position.set(X,.025+.174*scale+.018*f+up+.027*s.hover+Math.max(0,1-u)*.42,Z);under.position.set(X,.008+.018*f,Z);
   under.scale.set(.53*scale,.46*scale,1);
   o.rotation.set(-.127-.06*f+.10*up,clamp(-delta*.36,-.89,.89)-.055+twist*.69*f,.032*delta-twist*.11*f);
   o.scale.setScalar(scale)
  }
  const selected=slots.find(s=>s.item&&s.dx===0);
  sight.active=Boolean((activity>0||grip)&&selected);
  if(sight.active){
   const which=activeSlot?.item&&activeSlot.object.visible?activeSlot:selected;
   which.object.localToWorld(focusPoint.set(0,.022,.028))
  }else{
   const f=quietTime%1.7/1.7;
   journal.localToWorld(focusPoint.set((f<.85?f/.85:1-(f-.85)/.15)*.31-.155,.022,.095-.034*(Math.floor(quietTime/1.7)%6)))
  }
  sight.x=focusPoint.x;sight.y=focusPoint.y;sight.z=focusPoint.z;
 }
 function hit(cx,cy,cam,canvas){
  if(!group.visible)return null;
  const r=canvas.getBoundingClientRect();
  ray.setFromCamera(new T.Vector2((cx-r.left)*2/r.width-1,1-(cy-r.top)*2/r.height),cam);
  return ray.intersectObjects(slots.filter(s=>s.item&&s.object.visible).map(s=>s.surface),false)[0]?.object.userData.slot??null
 }
 return {set,frame:frameBooks,sight,hit,hover(slot){
  if(over!==slot){over=slot;if(slot){activity=1.72;activeSlot=slot}dirty()}
 },drag(v){silence=0;activity=2.35;activeSlot=null;pull=clamp(v,-1,1);grip=1},release(){grip=0;pull=0},inspect(){silence=0;activity=2.7;activeSlot=null;closeUp=1-closeUp;return !!closeUp},close(){closed=true;group.visible=false}}
}
module.exports={createTable};
