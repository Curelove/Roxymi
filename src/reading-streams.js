"use strict";
const T=require('three');
const {min,max,sin,cos,PI,sqrt,abs}=Math;
const clamp=v=>min(1,max(0,v)),mix=(a,b,t)=>a+(b-a)*t;
const ease=x=>{const k=clamp(x);return k*k*(3-2*k)};
const ramp=(t,a,b)=>ease((t-a)/(b-a));
// Animate the two ends independently. A growing stream really starts at
// one point, including a filament split away from a broader sheet.
function interval(t){
 const lead=clamp(t/.735),tail=clamp((t-.299)/.701);
 return [tail*tail*(2-tail),lead*(.54+1.91*lead-1.45*lead*lead)]
}
function bezier(v,u,s,ax,ay,bx,by,ex,ey,z){
 const k=1-u,p=3*u*k*k,q=3*u*u*k;
 return v.set(k*k*k*s.x+p*ax+q*bx+u*u*u*ex,
  k*k*k*s.y+p*ay+q*by+u*u*u*ey,z)
}
function gather(v,k,u,S,x,y,r,t){
 const end=[-1.59,1.05,1.69,-.83][k]+.099*sin(t*1.48+k);
 const turn=k===2?-1:1,join=[.30,.25,.32,.38][k],h=(u-join)/(1-join);
 const start=k===2?1.21:1.255;
 const sx=cos(end)*r*1.107*start,sy=sin(end)*r*.93*start;
 const bend=[1.31,1.50,1.28,1.12][k]*PI;
 const a=end+turn*bend*max(0,h);
 const depth=.022+.529*r*sin(a+.19)*ramp(u,0,join);
 if(h<0){
  const dx=-turn*sin(end)*r*.63,dy=turn*cos(end)*r*.535;
  const ax=k===2?S.x+.121:k===0?S.x-.026:k===1?S.x-.44:S.x+.18;
  const ay=k===2?S.y+.355:k===0?S.y-.256:k===1?S.y-.24:S.y+.017;
  return bezier(v,u/join,S,ax,ay,x+sx-dx,y+sy-dy,x+sx,y+sy,depth)
 }
 const dist=r*(start-.2*h*h)*(1-.86*ramp(h,.29,1))*(1+sin(14*h+1.84*t)*.039*ease(h*2));
 const left=ramp(-cos(a),.04,.88)*ramp(h,0,.164);
 // Keep the long arc on the far side of her face, even on the way in.
 const wide=1.107-left*(k===1?.343:.237);
 return v.set(x+dist*cos(a)*wide,y+dist*sin(a)*(.93-.08*left),depth)
}
function rank(v,k,u,S,x,y,r,mode,t){
 const z=.31*sin(3.53*u+.67*k),wind=.034*sin(2.63*t);
 // Keep the upper sweep clear of the eyes. The two endpoints travel
 // through different arcs and land on opposite sides of the returning shelf.
 if(mode==="score"){
  return k?bezier(v,u,S,S.x-.69,S.y+.16,-1.38,-.29,x-.43,y+.071,z):
           bezier(v,u,S,S.x+.183,S.y-.316,x+.21,y-.392,x-.14,y-.009,z)
 }
 if(mode==="publicScore"){
  return k?bezier(v,u,S,S.x+.283,S.y+.296,1.52,.715+wind,x+.65,y+.078,z):
           bezier(v,u,S,S.x-.32,S.y+.53,-.58,-.048+wind,x-.39,y-.128,z)
 }
 return k?bezier(v,u,S,S.x-.453,S.y+.26,-1.509,-.38+wind,x-.27,y-.167,z):
          bezier(v,u,S,S.x+.521,S.y+.198,1.125,-.694+wind,x+.411,y-.216,z)
}
function createStreams(scene){
 const N=84,M=9,limit=13,rows=(N+1)*(M+1);
 const geo=new T.BufferGeometry(),coords=new T.BufferAttribute(new Float32Array(rows*3*limit),3),
 data=new T.BufferAttribute(new Float32Array(rows*4*limit),4);
 coords.setUsage(T.DynamicDrawUsage);data.setUsage(T.DynamicDrawUsage);
 geo.setAttribute("position",coords);geo.setAttribute("flow",data);
 const ids=[];
 for(let i=0;i<limit;i++)for(let j=0;j<N;j++)for(let k=0;k<M;k++){
  const a=i*rows+j*(M+1)+k,b=a+M+1;
  ids.push(a,b,a+1,b,b+1,a+1)
 }
 geo.setIndex(ids);
 const mat=new T.ShaderMaterial({uniforms:{t:{value:0}},transparent:true,side:T.DoubleSide,
  depthWrite:false,forceSinglePass:true,
  vertexShader:`
   attribute vec4 flow;varying vec4 f;
   void main(){f=flow;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
   uniform float t;varying vec4 f;
   void main(){
    float d=f.x,n=f.y,x=d*24.-t*7.;
    float a=sin(x*.67+.7*sin(2.37*x-t));
    float b=sin(x*3.52+f.w+.38*t+4.5*n);
    float lane=n+.24*a+.117*b;
    float light=smoothstep(-.34,.12,lane);
    float core=smoothstep(.11,.31,lane)*(1.-smoothstep(.48,.72,lane));
    float flare=smoothstep(-.17,.02,a+.52*b)*core;
    float contour=smoothstep(.77,.925,abs(n));
    vec3 c=mix(vec3(.005,.054,.329),vec3(.17,.72,.975),light);
    c=mix(c,vec3(.92,.99,1.),.43*core+.67*flare);
    c+=vec3(.32,.56,.49)*(1.-smoothstep(.02,.085,abs(lane-.146)))*smoothstep(-.76,-.37,b);
    c+=vec3(.41,.72,.87)*(1.-smoothstep(.05,.138,abs(lane+.41)))*smoothstep(-.25,.82,b);
    c=mix(c,n>.0?vec3(.56,.963,1.):vec3(.017,.074,.325),contour);
    float holes=(1.-smoothstep(.03,.28,abs(lane+.16)))*smoothstep(.28,.67,a-b*.14);
    float fringe=smoothstep(.58,.78,a-b*.26)*smoothstep(.37,.44,abs(n+.19));
    float coverage=(.71+.23*core+.10*contour)*(1.-.98*holes)*(1.-fringe*.91);
    gl_FragColor=vec4(c,f.z*coverage);
    #include <colorspace_fragment>
   }`});
 // Single oriented front shell. There is no rear copy to muddy the highlights.
 const sheet=new T.Mesh(geo,mat);scene.add(sheet);sheet.frustumCulled=false;
 sheet.visible=false;sheet.name="Water · tapered currents";sheet.renderOrder=4;
 const v=new T.Vector3(),p=new T.Vector3(),q=new T.Vector3();
 const {dropMaterial}=require('./reading-water-surface.js');
 const mist=new T.InstancedMesh(new T.SphereGeometry(1,12,9),dropMaterial({tide:mat.uniforms.t,dusk:{value:0},held:{value:1}}),96);
 mist.name="Water · detached spray";mist.visible=false;mist.frustumCulled=false;mist.renderOrder=5;
 mist.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mist);
 const pose=new T.Object3D();
 function scatter(path,age,r,t,seed,n,fade){
  for(let i=0;i<n;i++){
   const j=i*5.63+seed,launch=.047+.673*(i+.47)/n;
   const f=(age-launch)/(.218+.085*sin(j));
   if(f<=0||f>=1||mist.count>=96)continue;
   const at=interval(launch)[1]*.96;
   path(v,at);path(p,at-.005);path(q,at+.005);
   const angle=Math.atan2(q.y-p.y,q.x-p.x);
   const along=r*(.118+.071*cos(j))*f;
   const across=r*(.031+.297*f*(.65+.32*cos(j*2.1)))*(i%2?1:-1);
   const s=r*(.009+.018*(.5+.5*sin(j*3.41)))*Math.pow(max(0,sin(f*PI)),.63)*fade;
   pose.position.set(v.x+cos(angle)*along-sin(angle)*across,v.y+sin(angle)*along+cos(angle)*across-.072*f*f,v.z+.028);
   pose.rotation.set(0,0,angle+.61*cos(j)*f);
   pose.scale.set(s*(1.73+.42*cos(j)-.61*f),s*.86,s);
   pose.updateMatrix();mist.setMatrixAt(mist.count++,pose.matrix)
  }
 }
 let used=0;
 function ribbon(path,fraction,width,offset,opacity,t,seed,short=false){
  if(fraction<=0||fraction>=1||used===limit||opacity<.002)return;
  const [tail,head]=interval(fraction);
  const power=ramp(fraction,0,.16)*ramp(fraction,1,.75)*opacity;
  if(head<=tail+.0001||power<=.001)return;
  for(let i=0;i<=N;i++){
   const a=i/N,u=mix(tail,head,a),wave=sin(40*u-6*t+seed);
   path(v,u);path(p,max(0,u-.001));path(q,min(1,u+.001));
   const dx=q.x-p.x,dy=q.y-p.y,inv=1/(sqrt(dx*dx+dy*dy)||1);
   const nx=-dy*inv,ny=dx*inv;
   const w=width*power*(.788+.249*wave+.154*cos(19*u+seed-2*t)+.11*sin(67*u+seed))*
      Math.pow(max(0,sin(PI*a)),short?.91:.60)*(.40+.93*a);
   const d=(offset*(1.04+.48*sin(t*3.4+15*u+seed))+.33*w*wave+.062*w*sin(83*u-3*t))*sin(PI*a);
   for(let k=0;k<=M;k++){
    const beta=k*PI/M,n=cos(beta),z=sin(beta);
    const rx=d+w*n;
    const index=used*rows+i*(M+1)+k;
    coords.setXYZ(index,v.x+nx*rx,v.y+ny*rx,v.z+w*.61*z);
    data.setXYZW(index,u,n,power,seed)
   }
  }
  used++
 }
 const cornerA=new T.Vector3(),cornerB=new T.Vector3();
 function frame({x,y,r,t,age,exit,cast,mode,hand,staff,aspect,quality,echo,dir}){
  used=0;mist.count=0;mat.uniforms.t.value=t;
  if(age>0&&exit>0&&age>=1.34){
   // The last filaments peel off the moving core into the caster's palm.
   for(let i=0;i<(quality?2:1);i++){
    const path=(out,u)=>{
     const a=(i?2.39:-.66)-u*2.38+.35*exit;
     const p=ramp(u,.1,1),d=r*(.92+.16*sin(4*u))*(1-.58*exit);
     out.set(mix(x+d*cos(a),hand.x,p),mix(y+d*sin(a),hand.y+.05,p),.18+.17*sin(a))
    };
    const phase=exit*(1.05+.08*i)-i*.05;
    ribbon(path,phase,r*(i?.031:.043),0,1-exit*.7,t,9.4+i);
    if(quality>0)scatter(path,phase,r,t,4+i,quality===2?19:10,1-exit)
   }
  }else if(age>0&&age<2.17){
   cornerA.set(aspect*1.09,.92,0);cornerB.set(-aspect*1.035,-.723,0);
   const sources=[hand,cornerA,staff,cornerB];
   for(let i=0;i<(quality===0?2:4);i++){
    const phase=(age-.098-i*.091)/[1.49,1.31,1.47,1.34][i];
    const path=(out,u)=>gather(out,i,u,sources[i],x,y,r,t);
    ribbon(path,phase,r*(i===1?.109:.083),0,1-exit,t,1.71*i);
    if(quality>0)scatter(path,phase,r,t,i*2.76,quality===2?22:11,1-exit);
    if(quality>0)ribbon(path,phase-.051,r*.022,-.093*r,1-exit,t,i+17,true);
    if(quality>1)ribbon(path,phase-.115,r*.009,.132*r,1-exit,t,i+61,true)
   }
  }else if(age>0&&echo>0&&echo<1&&quality>0){
   const path=(out,u)=>{
    const a=(dir<0?-1:1)*(u*4.59+.17*t)-1.7;
    const d=r*(1.09+.074*sin(6*u+2*t));
    out.set(x+d*cos(a),y+d*sin(a),.12+.19*sin(a))
   };
   scatter(path,echo,r,t,8,11,1-exit);
   ribbon(path,echo,r*.034,0,.85*(1-exit),t,24);
   ribbon(path,echo-.07,r*.012,.04,.82*(1-exit),t,31)
  }else if(cast>0&&age===0){
   const count=quality===0?1:2;
   for(let k=0;k<count;k++){
    const S=k?staff:hand;
    const path=(out,u)=>rank(out,k,u,S,x+(.24*k-.08)*aspect,y,r,mode,t);
    const phase=(cast-.107-.104*k)/.749;
    if(quality>0)scatter(path,phase,r,t,k*4.39,quality===2?24:13,1);
    ribbon(path,phase,k?.048:.061,0,1,t,k+31);
    if(quality>0)ribbon(path,phase-.075,.017,.068,1,t,k-23,true);
    if(quality>1)ribbon(path,phase-.114,.007,-.056,.94,t,k+4,true)
   }
  }
  mist.visible=mist.count>0;mist.instanceMatrix.needsUpdate=true;
  sheet.visible=used>0;
  if(!used)return;
  for(const a of [coords,data]){
   a.clearUpdateRanges();a.addUpdateRange(0,used*rows*a.itemSize);a.needsUpdate=true
  }
  geo.setDrawRange(0,used*N*M*6)
 }
 return {frame,dispose(){geo.dispose();mat.dispose();mist.geometry.dispose();mist.material.dispose();mist.dispose()}}
}
module.exports={createStreams,gather,rank,interval};
