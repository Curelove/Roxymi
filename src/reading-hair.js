"use strict";
const T=require("three");

// In the approved F08 asset each strand is unwrapped with U around the
// circumference and V along its length. The same material also includes
// leather straps and collar facings. Restrict every stroke to the hair UVs.
const coords=String.raw`
varying vec4 lockUV;
varying vec4 lockView;
attribute float braidContact;
varying float lockShade;
vec4 mapLock(vec2 uv){
 if(uv.y>.0105&&uv.y<.5075){
  float id=floor(uv.x/.165);
  return vec4((uv.x-id*.165-.012)/.15,(uv.y-.011)/.496,id,1.);
 }
 if(uv.y>.5445&&uv.y<.7435){
  float id=floor(uv.x/.0825);
  return vec4((uv.x-id*.082-.012-step(5.5,id)*.003)/.066,(uv.y-.545)/.198,id,2.);
 }
 if(uv.y>.7855&&uv.y<.9655&&uv.x>.45&&uv.x<.85){
  float id=floor((uv.x-.45)/.04);
  return vec4((uv.x-id*.04-.454)/.032,(uv.y-.786)/.179,id,3.);
 }
 return vec4(0.);
}
`;

// Paint three channels on a single small, mipmapped sheet. Alternating
// tapered cuts, a cool reflected edge and grouped glints follow each curl.
// No per-frame procedural noise or camera-dependent strand coordinates.
function brushSheet(){
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=768;
 const c=canvas.getContext("2d");c.scale(512,768);c.fillStyle="black";c.fillRect(0,0,1,1);
 c.globalCompositeOperation="lighter";
 function stroke(color,x,y,len,w,dx,bend,weight){
  c.fillStyle=color;c.globalAlpha=weight;
  for(const shift of [-1,0,1]){
   const a=x+shift;
   c.beginPath();c.moveTo(a,y);
   c.bezierCurveTo(a+dx*.29+bend-w*.8,y+len*.2,a+dx*.88+bend-w,y+len*.6,a+dx,y+len);
   c.bezierCurveTo(a+dx*.88+bend+w*.3,y+len*.77,a+dx*.23+bend+w*.61,y+len*.2,a,y);
   c.fill()
  }
 }
 // Deliberate, non-uniform groups. Long quiet stretches remain between cuts.
 for(const [x,y,len,w,dx,bend] of [
  [.03,-.02,.76,.039,.035,.019],[.127,.43,.65,.026,-.032,.012],
  [.247,.09,.67,.016,-.017,.031],[.335,.23,.85,.051,-.038,.014],
  [.406,-.09,.68,.014,.027,-.015],[.504,.04,.89,.039,.013,-.032],
  [.592,.52,.59,.017,-.035,.003],[.714,-.08,.69,.046,-.024,-.028],
  [.807,.23,.73,.025,.037,.012],[.937,.12,.92,.022,-.04,.01]
 ]){
  stroke('#f00',x,y,len,w,dx,bend,.51);
  stroke('#f00',x,y,len,.006,dx,bend,.42);
  stroke('#0f0',x+w*.64,y,len,w*.38,dx,bend,.62);
  stroke('#0f0',x+.048,y+len*.24,len*.39,w*.19,dx*.5,bend*.28,.46)
 }
 for(const [x,y,len,w] of [
  [.061,.188,.083,.022],[.084,.205,.034,.013],[.278,.275,.028,.012],
  [.366,.639,.065,.025],[.391,.64,.037,.01],[.535,.364,.05,.021],
  [.622,.786,.092,.021],[.651,.79,.049,.014],[.743,.273,.057,.018],
  [.893,.482,.047,.018],[.916,.481,.025,.011],[.187,.432,.085,.014]
 ])stroke('#00f',x,y,len,w,.017,.002,.86);
 const tex=new T.CanvasTexture(canvas);
 tex.wrapS=T.RepeatWrapping;tex.flipY=false;tex.anisotropy=4;
 tex.colorSpace=T.NoColorSpace;
 return tex
}

const colorPass=String.raw`
{
 vec2 du=vec2(dFdx(lockUV.x),dFdy(lockUV.x));
 vec3 dx=dFdx(lockView.xyz),dy=dFdy(lockView.xyz);
 float side=lockUV.w;

  bool plait=side<1.5;
  bool wisp=side>2.5;
  float entry=floor(.5+lockUV.z),t=clamp(lockUV.y,0.,1.);
  float offset=entry*.383+side*.169;
  float y=lockView.w;
  float x=lockUV.x+offset+.024*sin(6.*t+entry*2.7)+.009*sin(12.*t-entry);
  float along=mix(t,1.-t,mod(entry,2.));
  if(plait)along=1.-abs(along*2.-1.);
  vec2 tex=vec2(x,along);
  vec2 lockDx=dFdx(tex),lockDy=dFdy(tex);
 if(side>.5){
  vec3 strokes=textureGrad(lockBrush,tex,lockDx,lockDy).rgb;
  vec3 N=normalize(vArchiveNorm);
  vec3 fiber=dy*du.x-dx*du.y;
  fiber*=inversesqrt(max(1e-28,dot(fiber,fiber)));
  vec3 H=normalize(vec3(-.26,.20,1.));
  float facing=clamp(abs(N.z),0.,1.);
  float key=max(0.,dot(H,N));
  float stripe=smoothstep(.55,.94,key);
  float fold=mix(.62,1.,smoothstep(.14,.39,facing));
  float dark=1.-smoothstep(.024,.187,diffuseColor.g);
  float broad=1.-smoothstep(.12,.52,abs(dot(fiber,H)));
  float thin=1.-smoothstep(.025,.16,abs(dot(fiber,H)));
  float taper=smoothstep(.004,.093,t)*(1.-smoothstep(.905,.999,t));
  float level=(plait?.97:wisp?.53:1.)*taper;
  // Preserve the hand-painted roots and the existing warm/cool light split.
  // Relax the broad cylindrical specular, keeping separation at crossings.
  vec3 pigment=mix(outgoingLight,vec3(.175,.213,.408),.3-.12*dark);
  pigment*=fold*(.77+.241*smoothstep(.387,.541,key)+.038*broad);
  if(plait){
   // Broad cel planes, a denser return under the crossover and a narrow
   // grazing bounce. The side of each ridge is attached to its own UV.
   float plane=smoothstep(.405,.495,key);
   float lip=smoothstep(.764,.852,key);
   pigment=mix(pigment,vec3(.123,.153,.337),.22);
   pigment*=.687+.244*plane+.093*lip;
   pigment+=vec3(.037,.042,.11)*(1.-smoothstep(.085,.42,facing))*plane;
  }
  if(plait){
   float contact=smoothstep(.19,.88,lockShade);
   pigment*=1.-contact*vec3(.48,.435,.374);
   pigment+=vec3(.024,.036,.078)*smoothstep(.12,.19,lockShade)*(1.-smoothstep(.19,.61,lockShade))*stripe;
  }
  float cut=strokes.r*(.74+.26*dark);
  pigment*=1.-.54*cut;
  pigment+=vec3(.096,.124,.205)*strokes.g*(.55+.45*stripe);
  // Soft pools of shade below the hat and between the upper braided roots.
  float canopy=smoothstep(1.438,1.566,y);
  pigment*=1.-canopy*.13;
  // Broken reflected streaks stay attached to the clump as the head turns.
  float ridge=(1.-smoothstep(.014,.051,abs(y-1.446+.008*sin(12.56637*x+t*4.))));
  float sheen=(plait?(.18*broad+.56*thin):ridge)*stripe;
  if(plait){
   float g=dot(fiber,H)+.028*cos(x*18.+entry);
   float silk=1.-smoothstep(.018,.065,abs(g+.048));
   float arc=smoothstep(.62,.81,key)*silk*(1.-strokes.r);
   pigment+=vec3(.135,.151,.228)*arc*(.33+.91*strokes.g);
  }
  pigment+=vec3(.092,.115,.187)*sheen*(.32+strokes.g*1.2)*(1.-strokes.r);
  float glint=strokes.b*(.15+.85*smoothstep(.27,.84,key))*(.72+.28*broad);
  // Two tapered accents along each upper outward curl. The silhouette is
  // locked to the actual strand. Rotate only the light response, not the UV.
  if(!plait&&!wisp&&mod(entry,6.)>4.5){
   float signSide=entry<6.?1.:-1.;
   float phi=(lockUV.x-.75)*signSide;
   vec2 spot=vec2(phi+.019-.13*(t-.625),t-.628+.016*signSide);
   float aa=clamp((abs(du.x)+abs(du.y))*.7,.001,.013);
   float tip=max(0.,1.-abs(spot.y)*25.);
   float fleck=(1.-smoothstep(.014*tip-aa,.014*tip+aa,abs(spot.x)))*smoothstep(.0,.22,tip);
   float taperB=max(0.,1.-abs(spot.y+.005)*42.);
   fleck+=(1.-smoothstep(.009*taperB-aa,.009*taperB+aa,abs(spot.x-.036)))*smoothstep(.0,.32,taperB);
   glint=max(glint,fleck*smoothstep(.0,.22,tip)*(.38+.45*stripe));
  }
  pigment+=vec3(.39,.428,.53)*glint*(1.-.79*lockShade);
  float contour=1.-smoothstep(.012,.135,facing);
  pigment=mix(pigment,vec3(.038,.048,.125),.59*contour);
  outgoingLight=mix(outgoingLight,pigment,level);
 }
}
`;

// Each plait consists of three interleaved UV strips. Estimate occlusion
// from neighbouring cross sections once in rest space. The resulting
// contact shadows stay on the actual overlaps through movement and turns.
function shadePlaits(g){
 const {position,uv}=g.attributes;
 const groups=Array.from({length:6},()=>new Map());
 const values=new Float32Array(uv.count);
 for(let i=0;i<uv.count;i++){
  const v=uv.getY(i);
  if(v<.0105||v>.5075)continue;
  const group=groups[Math.floor(uv.getX(i)/.165)];
  if(!group)continue;
  if(!group.has(v))group.set(v,[]);
  group.get(v).push(i)
 }
 const point=new T.Vector3();
 const strips=groups.map(group=>[...group].sort((a,b)=>a[0]-b[0]).map(([,row])=>{
  const centre=new T.Vector3();
  row.sort((a,b)=>uv.getX(a)-uv.getX(b));
  for(let j=1;j<row.length;j++)centre.add(point.fromBufferAttribute(position,row[j]));
  centre.divideScalar(Math.max(1,row.length-1));
  let radius=0;
  for(const i of row)radius+=centre.distanceTo(point.fromBufferAttribute(position,i))/row.length;
  return {centre,radius,row}
 }));
 const normal=new T.Vector3(),ray=new T.Vector3();
 for(let id=0;id<6;id++){
  const strip=strips[id];
  for(let j=0;j<strip.length;j++){
   const {row,centre}=strip[j];
   for(const i of row){
    point.fromBufferAttribute(position,i);
    normal.subVectors(point,centre).normalize();
    let shade=0;
    for(let n=1;n<=2;n++){
     const neighbour=strips[id-id%3+(id+n)%3];
     for(let r=Math.max(0,j-3);r<=Math.min(j+3,neighbour.length-1);r++){
      const k=neighbour[r];
      ray.subVectors(k.centre,point);
      const d=ray.length();
      const facing=T.MathUtils.smoothstep(ray.dot(normal)/Math.max(.0001,d),-.54,.57);
      shade=Math.max(shade,(1-T.MathUtils.smoothstep(d-k.radius,-.001,.019))*(.45+.55*facing))
     }
    }
    values[i]=shade
   }
  }
 }
 g.setAttribute("braidContact",new T.BufferAttribute(values,1))
}

function installHair(character){
 const mesh=character?.getObjectByName("Atlas_Weave");
 if(!mesh?.material?.map||!mesh.geometry?.attributes.uv)return ()=>{};
 const mat=mesh.material,compile=mat.onBeforeCompile,key=mat.customProgramCacheKey;
 const brush=brushSheet();
 shadePlaits(mesh.geometry);
 mat.customProgramCacheKey=()=>key.call(mat)+"-woven-v15";
 mat.onBeforeCompile=function(s,gl){
  compile.call(this,s,gl);
  const pos="#include <project_vertex>",out="#include <opaque_fragment>";
  if(!s.vertexShader.includes(pos)||!s.fragmentShader.includes(out))throw Error("Missing Three shader hooks for woven hair");
  s.uniforms.lockBrush={value:brush};
  s.vertexShader=coords+s.vertexShader.replace(pos,pos+"\nlockUV=mapLock(uv);lockShade=braidContact;lockView=vec4(mvPosition.xyz,position.y);");
  s.fragmentShader="uniform sampler2D lockBrush;varying float lockShade;varying vec4 lockUV;varying vec4 lockView;\n"+s.fragmentShader.replace(out,colorPass+out)
 };
 mat.needsUpdate=true;
 let done=false;
 return ()=>{
  if(done)return;done=true;
  mat.onBeforeCompile=compile;mat.customProgramCacheKey=key;mat.needsUpdate=true;
  mesh.geometry.deleteAttribute("braidContact");brush.dispose()
 }
}
module.exports={installHair};
