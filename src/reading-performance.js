"use strict";
const T=require("three");
const {createExpression,shader}=require("./reading-expression.js");
const {createIncantation}=require("./reading-incantation.js");
const {createAttention}=require("./reading-attention.js");
const approach=(a,b,rate,dt)=>a+(b-a)*(-Math.expm1(-rate*dt));
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(x,b));
const smooth=u=>{u=clamp(u);return u*u*(3-2*u)};
// Isolate the iris motion and lay a clean skin layer over the eye.
// Coordinates refer only to the F07R Face UV. Eyelashes stay in the material.
const uvProgram=shader+`
uniform float boneGaze;
uniform vec4 readingExpression;
uniform float readingFocus;
uniform vec2 readingSpeech;
uniform vec3 readingAttention;
// This UV chart has one single fold on the left, two on the right.
// Register the socket in a common space, retaining each original iris.
// Never mirror the pupils or catch lights when aligning the two folds.
float lashRim(float x){
 float l=x-224.,i=max(x-239.,0.);
 return 214.8+.00175*l*l+.012*i*i;
}
float lowerRim(float x,float side){
 // Fit the last visible row of sclera in each original F08 eye.
 // The two lower contours differ by up to ten atlas units.
 float u=(x-201.)/44.;
 float left=286.06+u*(4.40-u*(12.69+u*(4.62+11.31*u)));
 float right=281.28+u*(8.64-u*(12.08+u*(.23+9.59*u)));
 return mix(left,right,side);
}
vec4 archiveFace(sampler2D src,vec2 uv){
 vec2 p=uv*640.;
 vec4 paint=texture2D(src,uv);
 float side=step(320.,p.x);
 float x=mix(p.x,640.-p.x,side);
 float y=p.y+side*4.;
 if(y>277.&&y<363.)paint.rgb=cheekTint(paint.rgb,p,side);
 if((readingPower>.001||abs(readingAttention.x)>.001)&&y>126.&&y<188.){
  float brow=smoothstep(133.,149.,x)*(1.-smoothstep(259.,286.,x))*smoothstep(126.,148.,y)*(1.-smoothstep(168.,187.,y));
  float lift=readingPower*brow*(5.-18.*smoothstep(173.,266.,x));
  lift+=brow*readingAttention.x*(3.1+3.6*smoothstep(142.,239.,x))*(1.-readingPower);
  paint=texture2D(src,(p+vec2(0.,lift))/640.);
 }
 if(x>107.&&x<282.&&y>167.&&y<306.){
   float a=clamp((x-196.)/65.,-1.2,1.2);
   float aa=a*a;
   float dy=side*4.;
   y=p.y+2.;
   float rim=lashRim(x);
   float broad=smoothstep(109.,130.,x)*(1.-smoothstep(268.,281.,x));
   float upper=smoothstep(168.,187.,y)*(1.-smoothstep(min(rim+1.,234.),244.,y));
   float bend=readingPower*broad*upper*(3.8-12.3*smoothstep(164.,259.,x));
   // The upper lashes follow a downcast gaze a little later than the
   // iris. Move the existing fold and its shadow with them. This is
   // separate from a blink, so the blink profile stays fully opaque.
   bend+=readingAttention.y*broad*upper*(1.-.59*min(aa,1.))*(1.-readingPower);
   float sourceY=y+bend;
   float align=broad*smoothstep(169.,181.,y)*(1.-smoothstep(284.,305.,y));
   vec4 source=texture2D(src,vec2(p.x,sourceY-dy)/640.);
   vec4 contour=texture2D(src,vec2(x,sourceY)/640.);
   // Separate painted socket and sclera from the gaze. The inside and
   // outside lash ends both extend down below the nominal upper edge.
   float bottom=lowerRim(x,0.);
   float windowX=smoothstep(156.,166.,x)*(1.-smoothstep(239.,248.,x));
   float windowY=smoothstep(rim+1.5,rim+5.,sourceY)
    *(1.-smoothstep(bottom-13.,bottom-5.,sourceY));
   paint=mix(paint,mix(source,contour,(1.-windowX*windowY)*side),align);
   rim-=bend;
   float top=rim-7.;
   float outer=max(0.,226.-x),inner=max(0.,x-232.);
   float lash=213.45+.00183*outer*outer+.01435*inner*inner;
   float width=max(.48,.49*fwidth(sourceY));
   float iris=smoothstep(155.,166.,x)*(1.-smoothstep(239.,248.,x))
    *smoothstep(-width,width,sourceY-lash-.18)*(1.-smoothstep(bottom-3.,bottom-.74,y));
   vec2 offs=vec2(readingExpression.x*11.34,readingExpression.y*10.3);
   offs.y*=1.+.56*smoothstep(.12,.86,readingExpression.y);
   // Converge by a small amount on near subjects.
   offs.x+=(1.-2.*side)*readingFocus*1.25;
   offs*=1.-boneGaze;
   vec2 aligned=vec2(p.x,y-dy);
   vec2 area=aligned-vec2(mix(204.,434.,side),236.-dy);
   vec2 focusUV=aligned-offs+area*.035*readingFocus;
   // Restrict the *source* to the sclera so a sideways glance cannot
   // copy the outer canthus into the white of the eye.
   float srcX=clamp(mix(focusUV.x,640.-focusUV.x,side),mix(155.,159.,side),248.);
   focusUV.x=mix(srcX,640.-srcX,side);
   float floorY=lowerRim(srcX,side)-dy;
   float white=smoothstep(floorY-3.1,floorY-.82,focusUV.y);
   focusUV.y=min(focusUV.y,floorY-1.12);
   focusUV.y=max(focusUV.y,lashRim(srcX)+3.6-dy);
   vec4 globe=texture2D(src,focusUV/640.);
   globe.rgb=mix(globe.rgb,vec3(.957,.968,1.),white);
   vec4 openEye=mix(paint,globe,iris);
   // Both eyes already have a reflected light. Brighten the two original
   // spots in source UV space, rather than painting a second pair on top.
   vec2 pearl=mix(vec2(198.72,229.76),vec2(439.72,223.24),side);
   float r=length((focusUV-pearl)*vec2(1.,.95));
   float gleam=.35+.33*readingFocus+.23*readingAttention.z;
   float shade=1.-smoothstep(rim+1.,rim+18.,y);
   openEye.rgb*=1.-vec3(.23,.20,.12)*iris*shade;
   openEye.rgb=mix(openEye.rgb,vec3(.91,.96,1.),gleam*iris*(1.-smoothstep(1.08,3.26,r)));
   paint=openEye;
   float blink=readingExpression.z;
   if(blink>.001)paint.rgb=eyelid(src,paint.rgb,x,y,top,blink);
 }
 if(abs(p.x-320.)<57.&&abs(p.y-391.)<16.){
   float x=abs(p.x-320.)/38.;
   float vowel=readingSpeech.x,rounded=readingSpeech.y;
   p.y+=mix(readingExpression.w,-1.18,readingPower)*(x*x*3.8-1.)*(1.-smoothstep(.86,1.4,x))*(1.-smoothstep(6.,15.,abs(p.y-391.)));
   paint=texture2D(src,p/640.);
   if(vowel>.052&&vowel<.168){
     // At the join of two syllables the right end of the painted smile
     // and the open lip tilt in opposite directions. Match their widths
     // and slopes while the new aperture is still a fine line.
     float part=smoothstep(.052,.168,vowel);
     vec2 line=p;
     line.y-=part*(.67+1.34*clamp((p.x-320.)/19.,-1.,1.));
     vec2 mouth=vec2(320.,391.);
     vec2 slit=mouth+(p-mouth)*mix(vec2(.69-.16*rounded,1.87),vec2(1.),part);
     vec3 seal=chantLips(src,paint.rgb,line,.052,rounded);
     vec3 openLip=chantLips(src,paint.rgb,slit,.168,rounded);
     paint.rgb=mix(seal,openLip,part);
   }else if(vowel>.001)paint.rgb=chantLips(src,paint.rgb,p,vowel,rounded);
 }
 return paint;
}`;
function createPerformance(reduced,random=Math.random){
 const spell=createIncantation(reduced),face=createExpression();
 let t=0,attention=0,interest=0,tilt=0,yaw=0,roll=0,smile=0,nod=0;
 const intent=createAttention(reduced),previous=new T.Vector3(),world=new T.Vector3();
 const brow={value:new T.Vector3()},before=new T.Vector3();
 let stepTime=0;
 let phase=0,value=0,kind=0,last=null,wind=0,amplitude=0;
 let gaze=null;
 const boneGaze={value:0};
 const expression={value:new T.Vector4()},focus={value:0};
 let mood=0,moment=0,readClock=0,rx=0,ry=0,rz=0;
 function respond(correct){
  if(reduced)return;
  mood=correct?require("./reading-leisure.js").reaction(mood,random):-1;
  moment=0;interest=1.6;
  if(mood===2)request(1);
  if(mood===4)request(2)
 }
 const bones=[],q=new T.Quaternion(),q2=new T.Quaternion(),e=new T.Euler(0,0,0,'YXZ');
 function bind(root){
  bones.length=0;
  const runtime=new Map();
  root.traverse(b=>{
   if(!b.isBone)return;
   const name=b.name.replaceAll(".","");
   runtime.set(name,runtime.has(name)?null:b)
  });
  for(const name of ['head','upper_arm.R','lower_arm.R','hand.R','upper_arm.L']){
   const b=runtime.get(name.replaceAll(".",""));
   if(b)bones.push([b,b.quaternion.clone(),name])
  }
  gaze=require("./reading-gaze.js").bindGaze(root);
  // Moving the entire painted iris with the skin stretches its upper
  // half under a fixed lash. Keep the curvature and carry the remainder
  // in source UVs, where the pupil can move without changing its shape.
  boneGaze.value=gaze?.24:0;
  spell.bind(root,runtime);
  return bones.map(row=>row[2])
 }
 function request(type){
  if(reduced)return;
  // A click in mid stroke keeps the current velocity and pose. Queue the
  // new motif only after the original gesture has settled.
  if(phase>0){last=type;return}
  kind=type;phase=.00001
 }
 function advance(dt){
  t+=dt;
  spell.advance(dt);
  if(phase>0){
   phase=Math.min(1,phase+dt/[1.72,1.38,2.04,1.38][kind]);
   const end=[.48,.37,.56,.36][kind],k=phase<end?phase/end:(1-phase)/(1-end);
   value=[1,.57,.84,.27][kind]*smooth(k);
   wind=Math.sin(phase*Math.PI*2)*value;
   if(phase>=1){phase=0;value=0;if(last!==null){const pending=last;last=null;request(pending)}}
  }
  return value
 }
 function tick(dt,desk,dir,pan,quiz,target,rest={},reading=false,orb=null){
  interest=Math.max(0,interest-dt);nod=Math.max(0,nod-dt);
  moment+=dt;
  const gesture=mood&&moment<1.55?Math.sin(Math.PI*smooth(moment/1.55)):0;
  rx=approach(rx,gesture*(mood===1?.113:mood===4?-.065:mood===3?.044:-.02),12,dt);
  ry=approach(ry,gesture*(mood===3?.17:mood===-1?-.095:0),12,dt);
  rz=approach(rz,gesture*(mood===3?-.115:mood===-1?.106:.01),12,dt);
  const tracking=interest>0, idle=Math.sin(t*.73);
  const k=reduced?2:dt;
  if(!tracking)readClock+=dt;
  let near=quiz?.87:.28;
  let fx=desk>.25?(tracking?clamp(-.67+dir*.52,-1,.27):.68+.12*idle):quiz?-.8:pan*.67-.18;
  let fy=desk>.25?(tracking?.98:.81):quiz?.52:.16;
  let yawGoal=fx*.186,tiltGoal=fy*.204-.045;
  if(target&&desk>.2){
   // Preserve the existing slow neck sweep independently from the
   // eye stops. A desk may supply its own interval for looking away.
   const line=readClock%1.37/1.37;
   const scanning=line<.89?line/.89:1-smooth((line-.89)/.11);
   const drift=smooth((readClock%17-11.8)/1.1)*(1-smooth((readClock%17-15.3)/1.3));
   const active=target.active,free=active?0:clamp(target.away??drift);
   const scan=active?0:(scanning-.5)*.33;
   // World-space vectors are independent of camera position. The rest
   // GLB faces +Z, with the eye midpoint just in front of the head bone.
   const bearing=Math.atan2(target.x,Math.max(.1,target.z-.105));
   const elevation=Math.atan2(1.472-target.y,Math.hypot(target.z-.105,target.x));
   fx=clamp(bearing*4.7*(1-free)-free*.48,-1,1);
   fy=clamp((elevation*5.5+.55)*(1-free)+free*.18,-.54,1.07);
   yawGoal=(bearing*.81+.078+scan*.086)*(1-free)-.135*free;
   const soft=clamp(target.soft||0);
   tiltGoal=clamp(elevation*.68+(active?.053:.065),.022,.173-.079*soft)*(1-free)-.037*free;
   near=1-.91*free
  }
  const study=rest.read||0,drowsy=rest.sleep||0,pause=rest.stretch||0;
  if(study||drowsy||pause){
   const r=study+drowsy+pause;
   const attend=rest.scan||0;
   fx=fx*(1-r)+study*(.65-.33*attend)-.25*drowsy-.59*pause;
   fy=fy*(1-r)+study*(.94+.11*Math.abs(attend))+.51*drowsy-.27*pause;
   yawGoal=yawGoal*(1-r)+study*(.254-.069*attend)+.134*drowsy-.22*pause;
   tiltGoal=tiltGoal*(1-r)+study*(.108+.012*Math.abs(attend))+.061*drowsy-.076*pause;
   near=near*(1-r)+study+.08*(drowsy+pause)
  }
  if(reading){fx=-.58;fy=.77;yawGoal=-.202;tiltGoal=.146;near=.9}
  const glance=intent.step(dt,{x:fx,y:fy,near,rest,desk,target,reading,quiz,tracking,nod,mood,moment,
   chant:spell.phase,phase,kind,orb});
  stepTime=k;
  previous.set(expression.value.x,expression.value.y,focus.value);
  before.copy(brow.value);
  attention=approach(attention,tracking?1:0,tracking?4.8:1.4,k);
  yaw=approach(yaw,yawGoal,4.6,k);
  tilt=approach(tilt,tiltGoal,4.3,k);
  roll=approach(roll,desk*(-.046+.077*attention),4,k);
  smile=approach(smile,nod>.45?.94:gesture*(mood>0?1:-.56),6,k);
  face.tick(dt,spell.eyelid,smile,reduced);
  expression.value.z=Math.max(glance.blink,spell.eyelid,rest.lid||0);
  expression.value.w=smile;
  if(rest.sigh)spell.speech.value.set(.46*rest.sigh,.57*rest.sigh);
  amplitude=approach(amplitude,dir,5,k);
  for(const [b,base,name] of bones){
   base.copy(b.quaternion);
   if(reduced)continue;
   let dx=0,dy=0,dz=0;
   if(name==='head'){
    dx=tilt+.011*Math.sin(t*1.62)+.048*Math.sin((1-nod)*Math.PI*2)*nod;
    dy=yaw+.016*idle;dz=roll+.012*Math.sin(t*.81)+.014*wind;
    dx+=rx+spell.nod+(.049-.029*drowsy)*(rest.sigh||0);dy+=ry;dz+=rz-.136*drowsy-.042*study+.071*pause
   }else if(name==='upper_arm.R'){dz=(kind===1?-.064:kind===2?.067:0)*value}
   else if(name==='lower_arm.R'){
    dy=(kind===1?.155:kind===2?-.21:-.059)*wind;
    dz=kind===2?.115*value:kind===1?-.095*value:0
   }
   else if(name==='hand.R'){
    dz=wind*(kind===1?.173:kind===2?-.21:-.053);
    dx=kind===2?-.072*value:0
   }
   else if(name==='upper_arm.L'){dz=(kind===1?-.08:.045)*value}
   else{dz=.014*Math.sin(t*1.52+(name.endsWith('L')?.22:1.26))+.028*wind+.018*amplitude}
   // Offsets are in world axes, independent of Blender bone roll.
   b.parent.getWorldQuaternion(q);
   b.quaternion.premultiply(q2.setFromEuler(e.set(dx,dy,dz)).multiply(q).premultiply(q.invert()))
  }
  spell.apply();
  solveEyes(glance.orb)
 }
 // Both evaluations start at the previous frame. The optional late
 // pass can therefore use the final book and torso pose without giving
 // the eyes two time steps or changing any hand and neck transforms.
 function solveEyes(point){
  const s=intent.sample;
  let {x,y,near}=s;
  const aim=point&&gaze?.project(point);
  if(aim){
   const w=s.weight*aim.weight;
   x+=(aim.x-x)*w;y+=(aim.y-y)*w;near+=(aim.near-near)*w
  }
  const d=stepTime;
  expression.value.x=approach(previous.x,x,34,d);
  expression.value.y=approach(previous.y,y,28,d);
  focus.value=approach(previous.z,near,8,d);
  const lid=reduced?0:5.3*s.lift-9.2*Math.max(0,y)+2.3*Math.max(0,-y);
  brow.value.set(approach(before.x,s.brow,10,d),approach(before.y,lid,14,d),approach(before.z,s.shine,8,d));
  driveGaze()
 }
 function finishGaze(book){
  const s=intent.sample;
  if(!gaze||!s.weight)return;
  if(s.orb)solveEyes(s.orb);
  else if(book?.parent?.visible)solveEyes(book.localToWorld(world.copy(s.point)))
 }
 function driveGaze(){
  const {x,y,z}=expression.value,u=boneGaze.value*(1-smooth((z-.43)/.39));
  gaze?.aim(x*u,y*u,focus.value*u)
 }
 return {expression,bind,request,advance,tick,finishGaze,driveGaze,restore(){gaze?.restore();spell.restore();for(const [b,base] of bones)b.quaternion.copy(base)},
  invoke:(power=false)=>spell.invoke(power),setPower:face.setPower,setBlush:face.setBlush,dispose:face.dispose,get incantation(){return spell.phase},get handTip(){return spell.handTip},
  reduceMotion(v){
   reduced=v;intent.reduceMotion(v);spell.reduceMotion(v);
   if(v){last=null;phase=value=nod=interest=wind=amplitude=0}
  },
  respond,reset(){mood=0;moment=0;last=null},get response(){return {mood,moment}},get kind(){return kind},get phase(){return phase},
  notice(happy=false){interest=3.5;if(happy&&nod<=0)nod=1},
  setup(s){
   face.bind(s);s.uniforms.boneGaze=boneGaze;
   s.uniforms.readingSpeech=spell.speech;s.uniforms.readingExpression=expression;s.uniforms.readingFocus=focus;s.uniforms.readingAttention=brow;
   s.fragmentShader=uvProgram+"\n"+s.fragmentShader.replace("#include <map_fragment>",T.ShaderChunk.map_fragment.replace(/texture2D\(\s*map,\s*vMapUv\s*\)/,"archiveFace(map,vMapUv)"))
  }}
}
module.exports={createPerformance};
