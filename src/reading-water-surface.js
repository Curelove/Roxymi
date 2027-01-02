"use strict";
const T=require("three");
const {radius}=require("./reading-fluid.js");
const shader=(vertexShader,fragmentShader,uniforms,options)=>new T.ShaderMaterial({
 uniforms,transparent:true,vertexShader,fragmentShader,...options
});
const waterLight=`
 // Broken reflected bands, with a dark return stroke where the wave rolls.
 vec3 waterLight(vec3 p,vec3 N,float t,float fine,float dusk) {
   float facing=clamp(N.z,0.,1.);
   float side=1.-facing;
   float curl=dot(p,vec3(-2.2,3.7,1.9));
   float s=sin(curl+t*.92+1.9*sin(p.x*4.7-t*.8+p.y*2.1));
   float ripple=sin(p.y*13.7+4.2*p.z+1.6*s-1.31*t)+.56*sin(p.x*16.+p.z*6.+t*.67);
   vec3 n=normalize(N+vec3(s*.106,ripple*.065,s*.046)*(.25+side));
   vec3 r=reflect(vec3(0.,0.,-1.),n);
   float sun=dot(n,normalize(vec3(-.56,.85,.48)));
   float rim=smoothstep(.29,.89,side+.088*s);
   float lower=smoothstep(.25,1.,-n.y+.12*s);
   vec3 blue=mix(vec3(.006,.066,.283),vec3(.002,.018,.135),dusk);
   vec3 tone=mix(blue,vec3(.024,.49,.82),smoothstep(-.6,1.,sun));
   tone=mix(tone,vec3(.18,.92,1.),.70*lower);
   float glint=dot(r,normalize(vec3(-.49,.86,.07)));
   float shore=r.y*.94-r.x*.23+.197*ripple+.15*s;
   float ink=smoothstep(.10,.31,shore)*(1.-smoothstep(.44,.59,shore));
   float line=1.-smoothstep(.022,.14,abs(shore-.53));
   float shield=1.-smoothstep(.06,.31,abs(r.x-.12+.36*r.y+.08*ripple));
   tone=mix(tone,vec3(.008,.042,.17),.73*ink*(.25+side));
   tone+=vec3(.17,.51,.66)*line*(.27+.73*rim);
   // Caustics run obliquely along the inside. Let the centre stay quiet.
   float bend=sin(p.y*12.+r.y*6.+s*3.4+t*.72+ripple*1.12);
   float filament=1.-smoothstep(.032,.221,abs(bend-.57*sin(r.x*10.-t*.82)));
   tone+=vec3(.24,.73,.84)*filament*(.13+.75*lower)*(.18+.63*rim)*fine;
   tone+=vec3(.48,.80,.94)*smoothstep(.87,.94,glint);
   tone+=vec3(.91,.98,1.)*smoothstep(.947,.955,glint);
   tone+=vec3(.44,.96,1.)*shield*smoothstep(.51,.83,side)*(1.-ink*.77);
   float rimWhite=smoothstep(.57,.65,side+.045*ripple+.05*s)*
       (1.-smoothstep(.72,.81,side+.06*s));
   tone=mix(tone,vec3(.45,.96,1.),.65*rimWhite);
   tone=mix(tone,vec3(.002,.065,.245),smoothstep(.72,.96,side+.09*s)*.96);
   tone+=vec3(.55,.95,1.)*smoothstep(.945,.99,side);
   return tone;
 }`;
function bodyMaterial(u){
 return shader(`
 varying vec3 vP,vN;
 uniform float tide,beat,delta,lean,held;
 uniform vec2 rippleAt;
 void main(){
  float t=tide;
  vec3 p=position*${(1/radius).toFixed(7)};
  vec3 n=normalize(normal);
  // Damped capillary modes travel around the connected surface. Use their
  // gradients to transport the normals with the actual displacement.
  vec3 a=vec3(2.51,5.8,2.3),b=vec3(-6.15,2.53,3.5),c=vec3(5.3,10.8,7.32);
  float f=dot(p,a)-1.71*t,g=dot(p,b)+t*1.13,k=dot(p,c)+2.51*t;
  float amp=.86+beat*.8+.38*held;
  float move=.013*sin(f)+.011*cos(g)+.006*sin(k);
  vec3 grad=.013*cos(f)*a-.011*sin(g)*b+.006*cos(k)*c;
  vec2 dp=p.xy-rippleAt;
  float d=length(dp)+.001;
  float front=18.*d-10.*delta;
  float impact=beat*(1.-smoothstep(.22,1.42,d));
  move+=.013*sin(front)*impact;
  grad+=vec3(.19*cos(front)*impact*dp/d,0.);
  vP=p+n*move*amp;
  vN=normalize(normalMatrix*(n-amp*(grad-dot(n,grad)*n)));
  vP.x+=lean*(.97-vP.y*vP.y)*.037;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
 }`,`
 varying vec3 vP,vN;
 uniform float tide,beat,delta,ink,dusk,show,detail,hasBack,lean,held,photo;
 uniform float movingDir;
 uniform vec2 rippleAt,viewport;
 uniform sampler2D previous,letter,back;
 ${waterLight}
 void main(){
  vec3 n=normalize(vN);
  vec2 p=vP.xy;
  float x=p.x,y=p.y,t=tide;
  float d=length(p),facing=clamp(n.z,0.,1.);
  float core=(1.-smoothstep(.59,.957,d))*smoothstep(.05,.40,facing);
  float side=1.-facing;
  float caustic=sin(x*11.+4.*sin(y*7.-t*.82)+1.42*t);
  float s=sin(t*1.12+p.y*8.+n.x*3.);
  vec3 color=waterLight(vP,n,t,detail,dusk);
  // Refraction uses the already rendered scene, including the live pose.
  // Read in linear light, with a pale sky behind transparent pixels.
  vec2 screen=gl_FragCoord.xy/viewport;
  vec2 uvBack=clamp(screen-vec2(viewport.y/viewport.x,1.)*
      (.068+side*.14)*n.xy+vec2(.004*s,.004*caustic),.002,.998);
  vec4 refraction=texture2D(back,uvBack);
  vec3 outside=refraction.rgb+mix(vec3(.67,.84,.99),vec3(.067,.113,.24),dusk)*(1.-refraction.a);
  vec3 pool=mix(vec3(.003,.035,.183),vec3(.015,.185,.394),.5+.5*y);
  pool+=vec3(.002,.027,.069)*s;
  pool=mix(pool,vec3(.001,.029,.094),.42+.27*dusk);
  pool+=vec3(.005,.065,.095)*(1.-smoothstep(.0,.84,length(p+vec2(.05,.19))));
  color=mix(color,outside*vec3(.27,.75,1.1),.16*hasBack*(1.-smoothstep(.54,.76,side)));
  color=mix(color,pool,core*(.90+.049*photo));
  // Layered reflection and a thin indigo return line. A ripple should
  // sometimes rip the highlight apart, never outline a perfect circle.
  float a=atan(y,x);
  float waterline=d+.024*sin(8.*a+t*2.3)+.014*sin(11.*a-1.9*t)+.009*sin(25.*a+t*2.);
  float foam=sin(4.*a+1.7*t+1.5*caustic)+.53*sin(13.*a-1.6*t);
  float ref=sin(a*3.+1.17*t+caustic*.43)+.35*sin(7.*a-1.81*t);
  float wide=1.-smoothstep(.013,.085,abs(waterline-.843-.055*ref));
  float rim=1.-smoothstep(.002,.017,abs(waterline-.917-.039*ref));
  float edge=smoothstep(.73,.97,d)*smoothstep(-.7,.2,ref);
  color=mix(color,vec3(.001,.022,.139),.58*edge);
  color+=vec3(.143,.503,.916)*wide*smoothstep(-.84,.13,foam)*.74;
  float shard=smoothstep(.24,.42,foam+ref*.34);
  float fleck=1.-smoothstep(.009,.028,abs(waterline-.855-.049*ref));
  color=mix(color,vec3(.81,.986,1.),.94*max(rim*shard,fleck*smoothstep(.52,.83,foam)));
  // Surface streaks follow the reflected flow. Break their width and
  // their inner edge independently so they don't read as stamped spots.
  float glint=sin(6.*a-1.03*t+1.6*ref)+.36*sin(18.*a+1.77*t)+.18*caustic;
  float wind=waterline-.764-.071*ref-.019*sin(13.*a+t);
  float blueEdge=1.-smoothstep(.004,.024+.027*smoothstep(.12,1.,glint),abs(wind));
  color+=vec3(.107,.29,.37)*blueEdge*smoothstep(.28,.84,glint);
  float band=abs(y+.24*x-.48+.084*sin(6.*x+t)+.053*s);
  float crown=(1.-smoothstep(.017,.084,band))*smoothstep(.42,.74,y-.4*x);
  color+=vec3(.17,.46,.51)*crown*(.72+.28*caustic);
  float xw=(x+.508+.048*sin(t))/.223;
  float yw=(y-.514-.22*x+.037*s+.049*xw*xw-.029*ref)/.093;
  float windowLight=(1.-smoothstep(.68,1.,xw*xw+yw*yw))*
      smoothstep(-.081,.18,yw+.107+.44*xw+.36*sin(8.*xw-2.*t));
  color+=vec3(.56,.74,.7)*windowLight*(.65+.26*s);
  // Subsurface falloff leaves the counter and the title clear of highlights.
  float typeSafe=1.-smoothstep(.52,.90,length(vec2(x*1.22,y)));
  color=mix(color,color*vec3(.53,.70,.85),typeSafe*.41);
  float counter=1.-smoothstep(.26,.435,length(vec2(.67*x,1.69*(y-.682))));
  float footer=1.-smoothstep(.245,.412,length(vec2(.67*x,1.93*(y+.628))));
  color=mix(color,pool,max(counter,footer*.85)*.94*show);
  float dist=length(rippleAt-p);
  float pulse=sin(dist*22.-delta*12.)*beat;
  color+=vec3(.017,.18,.26)*max(0.,pulse)*smoothstep(.07,.55,dist)*.65;
  // Surface parameterisation is deliberately attached to the moving mesh,
  // not to the screen. Keep printed strokes nearly parallel at the pole.
  vec2 st=.5+p*(.453+.040*d*d);
  st+=vec2(.006*s,.003*caustic)*smoothstep(.29,.94,d);
  st+=.003*(n.xy-p)+vec2(lean*.035,0.);
  st+=.002*pulse*(p-rippleAt);
  float travel=ink*(1.-ink);
  float crest=clamp(ink*1.55-.49*(.84-st.y)+.12*travel*(s+caustic),0.,1.);
  crest=smoothstep(.135,.905,crest);
  vec2 wobble=vec2(.034*(s+.37*caustic)+.24*movingDir,.195+.037*caustic)*travel;
  // The portrait crosses a thin lens of moving water. Preserve the
  // small ideographs below the cover by confining refraction to the art.
  vec2 atlas=(st-vec2(.5,.615))*vec2(7.95,5.86);
  float portrait=photo*(1.-smoothstep(.87,1.03,max(abs(atlas.x),abs(atlas.y))));
  vec2 glaze=vec2(.0022*caustic,.0018*s)*portrait;
  vec4 oldInk=texture2D(previous,st+wobble);
  vec4 newInk=texture2D(letter,st-wobble+glaze);
  float caustics=smoothstep(.67,.95,sin(14.*x+21.*y-1.14*t+.64*s+.68*caustic));
  float sheen=smoothstep(.33,1.,.5*atlas.y-.68*atlas.x+.15*caustic);
  newInk.rgb=mix(newInk.rgb,newInk.rgb*vec3(.9,.97,1.)+
     vec3(.13,.22,.24)*(sheen+.11*caustics+.29*travel),portrait);
  float a0=oldInk.a*(1.-crest),a1=newInk.a*crest;
  vec3 lights=oldInk.rgb*a0+newInk.rgb*a1;
  float paper=show*(1.-smoothstep(.824,.975,d))*smoothstep(.13,.32,facing);
  color=color*(1.-paper*(a0+a1))+paper*lights;
  color+=vec3(.11,.40,.49)*max(0.,1.-abs(crest-.51)*3.)*smoothstep(.24,.94,d);
  gl_FragColor=vec4(color,held);
  #include <colorspace_fragment>
 }`,u,{depthWrite:true})
}
function dropMaterial(u){
 return shader(`
 varying vec3 vN,vP;
 uniform float tide;
 void main(){
  mat3 m=mat3(instanceMatrix);
  vec3 n=normal;
  float a=3.8*n.x+3.7*n.z+1.16*tide+instanceMatrix[3].x*5.1;
  float b=sin(a)*.057+cos(4.2*n.y-tide)*.045;
  vP=position*(1.+b);
  vN=normalize(normalMatrix*m*((n-.17*vec3(cos(a),-.49*sin(4.2*n.y-tide),cos(a)))/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(vP,1.);
 }`,`
 varying vec3 vN,vP;uniform float tide,held,dusk;
 ${waterLight}
 void main(){
  vec3 n=normalize(vN);
  vec3 col=waterLight(vP,n,tide,.38,dusk);
  col+=vec3(.84,.94,1.)*smoothstep(.843,.89,dot(n,normalize(vec3(-.37,.71,.62))));
  gl_FragColor=vec4(col,held);
  #include <colorspace_fragment>
 }`,u,{depthWrite:true})
}
module.exports={bodyMaterial,dropMaterial};
