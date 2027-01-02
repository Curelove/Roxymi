"use strict";
const T=require("three");
const {createBody}=require("./reading-fluid.js");
const {createInscription}=require("./reading-inscription.js");
const {createStreams}=require("./reading-streams.js");
const {bodyMaterial,dropMaterial}=require("./reading-water-surface.js");
const {min,max,sin,cos,PI}=Math;
const V=()=>new T.Vector3(),mix=(a,b,t)=>a+(b-a)*t;
function ease(t){t=min(1,max(0,t));return t*t*(3-2*t)}
function layout(w,h,bar=72){
 const aspect=w/h,top=bar,bottom=h<=555?99:h<=680?111:137;
 const free=max(124,h-top-bottom);
 const cx=w*(.5+.11*ease((aspect-.98)/.62)),cy=top+free*.51;
 const r=min(free*.438,.373*w,.36*h);
 return {cx,cy,r,x:(2*cx-w)/h,y:1-2*cy/h,radius:2*r/h,aspect}
}
// A short draw from the camera's actual casting hand. The components of
// strain decay at separate rates, preserving volume on the initial recoil.
function shape(age,exit,beat){
 const a=ease((age-.365)/1.01),land=max(0,age-1.03);
 const strain=.29*sin((age-.33)*6.2)*sin(a*PI)+.079*sin(13.5*land)*Math.exp(-4.1*land)+.039*beat-.16*exit;
 const size=a*(1+.048*sin(land*13.8)*Math.exp(-land*3.8))*(1-exit);
 return {size,x:size/Math.sqrt(1+strain),y:size*(1+strain),z:size/Math.sqrt(1+strain)}
}
function swarm(drops,pose,t,quality,amount,pulse,lobes=[]){
 drops.count=[11,26,43][quality];
 for(let i=0;i<drops.count;i++){
  const j=i+1,seed=j*9.173,fast=sin(seed*4.1),soft=cos(j*2.59),
   life=t*(.36+.11*soft)+seed,reach=sin(life+1.17*sin(life*.7+seed)),
   turn=seed+(.133+.073*fast)*t*(i%3?-1:1)+.149*sin(life*1.77)+.08*cos(life*2.39+seed);
  const sweep=ease((reach+.77)/1.45);
  const radius=1.035+.31*sweep+.178*soft+.15*cos(life*1.66)+.18*pulse;
  const depth=.49*sin(life*.59)+.138*fast;
  const size=(.011+.017*(.5+.5*soft)+(i%7===0?.037:0))*(1+.16*sin(life*3.9));
  const swell=1.21+.26*sin(life*2.3+seed)+.41*(1-sweep);
  pose.position.set(radius*cos(turn)*(1.12-.08*fast),radius*sin(turn)*.936,depth);
  pose.scale.setScalar(max(.00005,size*amount));pose.scale.y*=swell;pose.scale.z*=.89;
  pose.rotation.set(.28*cos(life),.37*sin(life+seed),turn+(1-sweep)*1.36);
  pose.updateMatrix();drops.setMatrixAt(i,pose.matrix)
 }
 for(const b of lobes){
  const a=Math.atan2(b.ny,b.nx),d=Math.hypot(b.x,b.y,b.z);
  const size=max(.0002,b.r*amount*ease((d-.975)/.177));
  pose.position.set(b.x,b.y,b.z);
  pose.scale.set(size*b.stretch,size,size);
  pose.rotation.set(0,0,a);
  pose.updateMatrix();drops.setMatrixAt(drops.count++,pose.matrix)
 }
 drops.instanceMatrix.needsUpdate=true
}
function createOrb(profile,wake){
 let enabled=false,age=0,life=0,entry=0,shut=0,quality=1,area,backing=0,level="",disposed=false;
 let action="",rankAge=0,rankTime=0,energy=0,sway=0,kick=0,pointer=0,lastSent=-1,echo=0;
 let current=null,body=null,drops=null,mat=null,ink=null,streams=null,root=null;
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.05,22);
 camera.position.z=5;camera.updateMatrixWorld(true);
 const point=V(),hand=V(),staff=V(),eye=V(),pose=new T.Object3D();
 const u={};
 for(const name of ["tide","beat","delta","ink","dusk","show","detail","hasBack","lean","held","photo","movingDir"])u[name]={value:0};
 for(const name of ["back","letter","previous"])u[name]={value:null};
 u.viewport={value:new T.Vector2(1,1)};u.rippleAt={value:new T.Vector2(0,.07)};
 function tune(p){
  profile=p;quality=profile.level==="high"?2:profile.level==="light"?0:1;
  u.detail.value=[.45,.88,1.25][quality];lastSent=-1;wake()
 }
 // Do not allocate volume grids, transient textures or read online images
 // while browsing the local shelf. Dispose them once the last drop is gone.
 function build(){
  if(!root){
   root=new T.Group();scene.add(root);ink=createInscription();mat=bodyMaterial(u);
   drops=new T.InstancedMesh(new T.SphereGeometry(1,24,16),dropMaterial(u),52);
   drops.name="Water · free drops";drops.frustumCulled=false;drops.instanceMatrix.setUsage(T.DynamicDrawUsage);
   drops.renderOrder=2;root.add(drops);
   if(current)ink.change(current)
  }
  if(level!==profile.level){
   if(body){root.remove(body.mesh);body.dispose()}
   level=profile.level;body=createBody(mat,level);root.add(body.mesh);lastSent=-1
  }
 }
 function clear(){
  if(root){
   scene.remove(root);body.dispose();ink.dispose();mat.dispose();drops.geometry.dispose();drops.material.dispose();drops.dispose();
   root=drops=body=ink=mat=null;level="";u.previous.value=u.letter.value=u.back.value=null
  }
  current=null;entry=age=shut=life=backing=energy=sway=kick=pointer=echo=0;lastSent=-1
 }
 function dent(x=0,y=.12,force=1){
  if(!enabled)return;
  u.rippleAt.value.set(x,y);energy=force;kick=0;wake()
 }
 function write(s){
  if(!enabled||!s||s===current)return;
  const old=current;current=s;ink?.change(s);
  if(old&&s.kind!=="image"){
   const d=s.direction||0;dent(d*.37,.084,s.kind==="search"?.94:.73);
   echo=.001;sway+=.56*d
  }
  wake()
 }
 function open(s){
  if(disposed)return;
  if(!enabled){
   enabled=true;rankTime=rankAge=0;action="orb";
   if(!age){age=.0001;life=0}
   else {current=null;ink?.clear();echo=0}
   if(profile.reduced){age=2.3;entry=1;shut=0}
  }
  write(s)
 }
 function leave(){
  if(!enabled)return;
  enabled=false;pointer=0;rankTime=rankAge=0;action="";
  if(profile.reduced)clear();
  wake()
 }
 function invoke(which){
  if(!enabled&&!profile.reduced){rankTime=.0001;rankAge=0;action=which||"all";wake()}
 }
 function steer(x,y,down=false,force=.84){
  if(!area||!enabled||profile.reduced)return;
  const a=(x-area.cx)/area.r,b=(area.cy-y)/area.r;
  pointer=min(1,max(-1,a))*.48;
  if(down&&a*a+b*b<1.44)dent(a,b,force);
  wake()
 }
 function step(dt,w,h,bar){
  if(disposed)return;
  area=layout(w,h,bar);
  if(rankTime>0){
   rankTime+=dt;
   if(profile.reduced||rankTime>=1.83){rankTime=0;action=""}
   rankAge=rankTime/1.83
  }
  if(!age)return;
  if(profile.reduced){
   if(!enabled){clear();return}
   age=2.4;entry=1;life=3.17;shut=kick=energy=echo=sway=pointer=0;backing=life
  }else{
   age+=dt;life+=dt;
   entry=min(1,max(0,entry+dt*(enabled?1/.655:-1/.49)));
   shut=min(1,max(0,shut+dt*(enabled?-3.2:1/.473)));
   if(!enabled&&shut>=1){clear();return}
   kick+=dt;
   sway=mix(sway,pointer,1-Math.exp(-dt*5.3));energy*=Math.exp(-2.84*dt);
   if(echo){echo+=dt*1.18;if(echo>=1)echo=0}
  }
 }
 function sight(cam){
  if(!age)return null;
  // The water is in front of the face, on the eye-to-object sight line.
  cam.updateMatrixWorld();
  eye.set(area.x/area.aspect,area.y,0).unproject(cam).sub(cam.position);
  eye.multiplyScalar((cam.position.z-.68)/max(.001,-eye.z)).add(cam.position);
  eye.weight=ease(entry);return eye
 }
 function render(gl,cam,tip,crystal,night,back,elapsed){
  if(disposed||(!age&&!rankTime))return;
  const {x,y,radius:r,aspect}=area;
  camera.left=-aspect;camera.right=aspect;camera.updateProjectionMatrix();
  cam.updateMatrixWorld();
  if(tip)hand.copy(tip).project(cam);else hand.set(-.25,-.16,0);
  hand.x*=aspect;hand.y+=.049;
  if(crystal)crystal.getWorldPosition(staff).project(cam);else staff.set(-.72,.67,0);
  staff.x*=aspect;
  const exit=ease(shut);
  if(age){
   build();
   const arrived=ease((age-.44)/1.022)*(1-exit);
   const surge=energy*sin(kick*10.7);
   const shapeAt=shape(age,exit,surge);
   const bob=profile.reduced?0:sin(life*1.63)*.0071+sin(life*.736)*.0033;
   point.set(mix(hand.x,x+.007*sway,arrived),mix(hand.y+.085,y+bob,arrived),0);
   root.position.copy(point);
   root.scale.set(r*shapeAt.x,r*shapeAt.y,r*shapeAt.z);
   root.visible=shapeAt.size>.003;
   u.tide.value=life;u.held.value=ease(shapeAt.size*4.23);u.lean.value=sway;
   u.beat.value=energy;u.delta.value=kick;u.dusk.value=+night;u.show.value=ease((age-1.057)/.443)*(1-ease(shut*2.75));
   u.back.value=back||null;u.hasBack.value=back?1:0;u.photo.value=current?.image&&!current?.detail?1:0;
   gl.getDrawingBufferSize(u.viewport.value);
   ink.tick(profile.reduced?1:min(.08,max(0,life-backing)),u,profile,area.r);backing=life;
   // Waves animate at frame rate. Rebuild the slower topology separately.
   if(lastSent<0||life-lastSent>=1/[14,20,27][quality]-.001){
    body.sample(life,surge);lastSent=life
   }
   swarm(drops,pose,life,quality,ease((age-.66)/.73),surge,body.lobes)
  }
  if(!streams)streams=createStreams(scene);
  streams.frame({x:age?x:(action==="score"?-.32:action==="publicScore"?.014:-.119)*aspect,
   y:age?y:-.34,r,t:age?life:elapsed,age,exit,cast:rankAge,mode:action,hand,staff,aspect,quality,
   echo,dir:current?.direction||1});
  const prev=gl.autoClear;
  try{gl.autoClear=false;gl.clearDepth();gl.render(scene,camera)}
  finally{gl.autoClear=prev}
 }
 tune(profile);
 return {open,write,leave,invoke,steer,step,sight,render,tune,dent,
  get casting(){return age>0},get weight(){return ease(entry)},
  get focus(){return ease((age-.56)/.97)*(1-ease(shut*1.45))},
  get ranking(){return !!rankTime},
  get busy(){return enabled?!profile.reduced||ink?.changing:age>0||rankTime>0},
  dispose(){disposed=true;clear();streams?.dispose();streams=null;scene.clear()}
 }
}
module.exports={createOrb,layout,shape,swarm};
