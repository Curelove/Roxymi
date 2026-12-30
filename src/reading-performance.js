"use strict";
const T=require("three");
const {createExpression,shader}=require("./reading-expression.js");
const {createIncantation}=require("./reading-incantation.js");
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
// This UV chart has one single fold on the left, two on the right.
// Register the socket in a common space, retaining each original iris.
// Never mirror the pupils or catch lights when aligning the two folds.
float lashRim(float x){
 float l=x-224.,i=max(x-239.,0.);
 return 214.8+.00175*l*l+.012*i*i;
}
float lowerRim(float x,float side){
 float offset=(x-mix(201.,209.,side))/mix(54.,56.,side);
 return mix(233.,232.,side)+mix(51.,48.,side)*sqrt(max(0.,1.-offset*offset));
}
vec4 archiveFace(sampler2D src,vec2 uv){
 vec2 p=uv*640.;
 vec4 paint=texture2D(src,uv);
 float side=step(320.,p.x);
 float x=mix(p.x,640.-p.x,side);
 float y=p.y+side*4.;
 if(y>277.&&y<363.)paint.rgb=cheekTint(paint.rgb,p,side);
 if(readingPower>.001&&y>126.&&y<188.){
  float brow=smoothstep(133.,149.,x)*(1.-smoothstep(259.,286.,x))*smoothstep(126.,148.,y)*(1.-smoothstep(168.,187.,y));
  float lift=readingPower*brow*(5.-18.*smoothstep(173.,266.,x));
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
   float sourceY=y+bend;
   float align=broad*smoothstep(169.,181.,y)*(1.-smoothstep(284.,305.,y));
   vec4 source=texture2D(src,vec2(p.x,sourceY-dy)/640.);
   vec4 contour=texture2D(src,vec2(x,sourceY)/640.);
   // Separate painted socket and sclera from the gaze. The inside and
   // outside lash ends both extend down below the nominal upper edge.
   float bottom=min(lowerRim(x,side),286.-46.*aa+1.3*a);
   float windowX=smoothstep(156.,166.,x)*(1.-smoothstep(239.,248.,x));
   float windowY=smoothstep(rim+1.5,rim+5.,sourceY)
    *(1.-smoothstep(bottom-13.,bottom-5.,sourceY));
   paint=mix(paint,mix(source,contour,(1.-windowX*windowY)*side),align);
   rim-=bend;
   float top=rim-7.;
   float iris=smoothstep(155.,168.,x)*(1.-smoothstep(238.,248.,x))
    *smoothstep(rim+.3,rim+2.5,y)*(1.-smoothstep(bottom-11.,bottom-4.5,y));
   vec2 offs=vec2(readingExpression.x*8.8,readingExpression.y*10.8);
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
   focusUV.y=min(focusUV.y,lowerRim(srcX,side)-6.-dy);
   focusUV.y=max(focusUV.y,lashRim(srcX)+4.5-dy);
   vec4 openEye=mix(paint,texture2D(src,focusUV/640.),iris);
   float r=length((area-offs-vec2(-8.,-6.))*vec2(1.,.88));
   float edge=length((area-offs-vec2(9.,14.))*vec2(1.,.85));
   openEye.rgb+=readingFocus*iris*(vec3(.72,.84,1.)*(1.-smoothstep(.8,2.8,r))+vec3(.13,.18,.23)*(1.-smoothstep(0.,5.,edge)));
   paint=openEye;
   float blink=readingExpression.z;
   if(blink>.001)paint.rgb=eyelid(src,paint.rgb,x,y,top,blink);
 }
 if(abs(p.x-320.)<57.&&abs(p.y-391.)<16.){
   float x=abs(p.x-320.)/38.;
   float vowel=readingSpeech.x,rounded=readingSpeech.y;
   p.y+=mix(readingExpression.w,-1.18,readingPower)*(x*x*3.8-1.)*(1.-smoothstep(.86,1.4,x))*(1.-smoothstep(6.,15.,abs(p.y-391.)));
   paint=texture2D(src,p/640.);
   if(vowel>.001)paint.rgb=chantLips(src,paint.rgb,p,vowel,rounded);
 }
 return paint;
}`;
function createPerformance(reduced,random=Math.random){
 const spell=createIncantation(reduced),face=createExpression();
 let t=0,delay=2.6,start=-1,attention=0,interest=0,eye=0,down=0,tilt=0,yaw=0,roll=0,smile=0,nod=0;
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
  boneGaze.value=gaze?1:0;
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
 function tick(dt,desk,dir,pan,quiz,target,rest={},reading=false){
  interest=Math.max(0,interest-dt);nod=Math.max(0,nod-dt);
  if(spell.phase){delay=t+2.1}
  if(t>=delay){start=t;delay=t+2.7+1.65*(.5+.5*Math.sin(t*4.2))}
  const a=t-start;
  const blink=reduced||a>.19?0:a<.071?smooth(a/.071):1-smooth((a-.071)/.119);
  moment+=dt;
  const gesture=mood&&moment<1.55?Math.sin(Math.PI*smooth(moment/1.55)):0;
  rx=approach(rx,gesture*(mood===1?.113:mood===4?-.065:mood===3?.044:-.02),12,dt);
  ry=approach(ry,gesture*(mood===3?.17:mood===-1?-.095:0),12,dt);
  rz=approach(rz,gesture*(mood===3?-.115:mood===-1?.106:.01),12,dt);
  const tracking=interest>0, idle=Math.sin(t*.73);
  const k=reduced?2:dt;
  if(!tracking)readClock+=dt;
  const line=readClock%1.37/1.37;
  const scanning=line<.89?line/.89:1-smooth((line-.89)/.11);
  const drift=smooth((readClock%17-11.8)/1.1)*(1-smooth((readClock%17-15.3)/1.3));
  const relaxed=target?.away??drift;
  let fx=desk>.25?(tracking?clamp(-.67+dir*.52,-1,.27):.68+.12*idle):quiz?-.8:pan*.67-.18;
  let fy=desk>.25?(tracking?.98:.81):quiz?.52:.16;
  let yawGoal=fx*.186,tiltGoal=fy*.204-.045;
  if(target&&desk>.2){
   const active=target.active,free=active?0:relaxed;
   // World-space vectors are independent of camera position. The rest
   // GLB faces +Z, with the eye midpoint just in front of the head bone.
   const bearing=Math.atan2(target.x,Math.max(.1,target.z-.105));
   const elevation=Math.atan2(1.472-target.y,Math.hypot(target.z-.105,target.x));
   const scan=active?0:(scanning-.5)*.33;
   fx=clamp((bearing*4.7+scan)*(1-free)-free*.48,-1,1);
   fy=clamp((elevation*5.5+.55)*(1-free)+free*.18,-.54,1.07);
   yawGoal=(bearing*.81+.078+scan*.086)*(1-free)-.135*free;
   const soft=clamp(target.soft||0);
   tiltGoal=clamp(elevation*.68+(active?.053:.065),.022,.173-.079*soft)*(1-free)-.037*free;
   focus.value=approach(focus.value,1-.91*free,4,k)
  }else focus.value=approach(focus.value,quiz?.87:.28,4,k);
  const study=rest.read||0,drowsy=rest.sleep||0,pause=rest.stretch||0;
  if(study||drowsy||pause){
   const r=study+drowsy+pause;
   fx=fx*(1-r)+study*(.71+.36*(scanning-.5))-.25*drowsy-.59*pause;
   fy=fy*(1-r)+study*.94+.51*drowsy-.27*pause;
   yawGoal=yawGoal*(1-r)+study*.33-.128*drowsy-.22*pause;
   tiltGoal=tiltGoal*(1-r)+study*.093+.15*drowsy-.076*pause;
   focus.value=approach(focus.value,.92*study+.08,7,k)
  }
  if(reading){fx=-.58;fy=.77;yawGoal=-.202;tiltGoal=.146}
  eye=approach(eye,fx,16,k);down=approach(down,fy,13,k);
  attention=approach(attention,tracking?1:0,tracking?4.8:1.4,k);
  yaw=approach(yaw,yawGoal,4.6,k);
  tilt=approach(tilt,tiltGoal,4.3,k);
  roll=approach(roll,desk*(-.046+.077*attention),4,k);
  smile=approach(smile,nod>.45?.94:gesture*(mood>0?1:-.56),6,k);
  face.tick(dt,spell.eyelid,smile,reduced);
  expression.value.set(eye,down,Math.max(blink,spell.eyelid,rest.lid||0),smile);
  // Keep the painting fixed on the moving mesh. At closure the eyelid
  // covers the iris, so release its deformation before it crosses the lash.
  if(rest.sigh)spell.speech.value.set(.46*rest.sigh,.57*rest.sigh);
  driveGaze();
  amplitude=approach(amplitude,dir,5,k);
  for(const [b,base,name] of bones){
   base.copy(b.quaternion);
   if(reduced)continue;
   let dx=0,dy=0,dz=0;
   if(name==='head'){
    dx=tilt+.011*Math.sin(t*1.62)+.048*Math.sin((1-nod)*Math.PI*2)*nod;
    dy=yaw+.016*idle;dz=roll+.012*Math.sin(t*.81)+.014*wind;
    dx+=rx+spell.nod+.049*(rest.sigh||0);dy+=ry;dz+=rz-.136*drowsy-.042*study+.071*pause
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
  spell.apply()
 }
 function driveGaze(){
  const {x,y,z}=expression.value,u=1-smooth((z-.02)/.42);
  gaze?.aim(x*u,y*u,focus.value*u)
 }
 return {expression,bind,request,advance,tick,driveGaze,restore(){gaze?.restore();spell.restore();for(const [b,base] of bones)b.quaternion.copy(base)},
  invoke:(power=false)=>spell.invoke(power),setPower:face.setPower,setBlush:face.setBlush,dispose:face.dispose,get incantation(){return spell.phase},get handTip(){return spell.handTip},
  respond,reset(){mood=0;moment=0;last=null},get response(){return {mood,moment}},get kind(){return kind},get phase(){return phase},
  notice(happy=false){interest=3.5;if(happy&&nod<=0)nod=1},
  setup(s){
   face.bind(s);s.uniforms.boneGaze=boneGaze;
   s.uniforms.readingSpeech=spell.speech;s.uniforms.readingExpression=expression;s.uniforms.readingFocus=focus;
   s.fragmentShader=uvProgram+"\n"+s.fragmentShader.replace("#include <map_fragment>",T.ShaderChunk.map_fragment.replace(/texture2D\(\s*map,\s*vMapUv\s*\)/,"archiveFace(map,vMapUv)"))
  }}
}
module.exports={createPerformance};
