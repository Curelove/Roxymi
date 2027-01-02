"use strict";
const T=require("three");
const {templeTone}=require("./reading-temple-tone");
const {hairRows}=require("./reading-plaits");

// In the approved F08 asset each strand is unwrapped with U around the
// circumference and V along its length. The same material also includes
// leather straps and collar facings. Restrict every stroke to the hair UVs.
const varyings=String.raw`
varying vec4 lockUV;
varying vec4 vLockPlane;
varying vec4 vFlow;
varying float vBrim;
varying vec3 vLockRest;
`;
const coords=varyings+String.raw`
attribute vec4 braidContact;
attribute vec3 strandPath;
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

const archiveLight=String.raw`
mat3 hairFrame=normalMatrix*mat3(skinMatrix);
vFlow=vec4(hairFrame*strandPath,position.y);
lockUV=mapLock(uv);
vLockRest=position;
vLockPlane=vec4(hairFrame*braidContact.xyz,braidContact.w);
// Analytic edge of the F08 hat. The shadow and highlight remain attached
// to the same clumps as the head and the camera move.
float rimZ=-.009-sqrt(max(.001,.307*.307-position.x*position.x));
float rimY=1.533+.128*(rimZ+.009)+.012*position.x;
vBrim=position.y-rimY+.155*max(0.,position.z-rimZ);
`;

const colorPass=String.raw`
{
  float side=lockUV.w;
  bool plait=side<1.5;
  bool wisp=side>2.5;
  float entry=floor(.5+lockUV.z),t=clamp(lockUV.y,0.,1.);
  float offset=entry*.383+side*.169;
  float y=vFlow.w;
  if(side<.5&&vMapUv.x<.291&&vMapUv.y>.778&&y>1.398){
   float wave=sin(129.*vMapUv.x+41.*(1.468-y));
   float strand=sin(257.*vMapUv.x-23.*(1.431-y));
   vec3 rootShade=vec3(.048,.054,.131)+vec3(.022,.03,.060)*smoothstep(.12,.65,abs(normalize(vArchiveNorm).z));
   float line=pow(max(0.,.56*wave+.44*strand),4.);
   rootShade*=.97+.074*wave+.036*strand;
   rootShade+=vec3(.018,.025,.046)*line;
   outgoingLight=mix(outgoingLight,rootShade,.72);
  }
  float lockShade=vLockPlane.w;
  float x=lockUV.x+offset+.024*sin(6.*t+entry*2.7)+.009*sin(12.*t-entry);
  float along=mix(t,1.-t,mod(entry,2.));
  if(plait)along=1.-abs(along*2.-1.);
  vec2 tex=vec2(x,along);
  vec2 lockDx=dFdx(tex),lockDy=dFdy(tex);
  if(side>.5){
  vec3 strokes=textureGrad(lockBrush,tex,lockDx,lockDy).rgb;
  vec3 N=normalize(vArchiveNorm);
  vec3 H=normalize(vec3(-.26,.20,1.));
  float facing=clamp(abs(N.z),0.,1.);
  vec3 lit=plait?normalize(vLockPlane.xyz):N;
  float key=max(0.,dot(H,lit));
  float taper=smoothstep(.004,.093,t)*(1.-smoothstep(.905,.999,t));
  float level=(plait?.97:wisp?.79:1.)*taper;
  // Anchor the broad reflection in rest space. A skinned longitudinal
  // tangent lets the secondary glint travel smoothly over each crossing.
  float contour=1.-smoothstep(.012,.135,facing);
  float slot=mod(entry,plait?3.:wisp?5.:6.);
  float across=clamp(lockUV.x,0.,1.);
  float lockPhase=6.2831853*across;
  float strand=sin(3.*lockPhase+1.4*slot+1.8*t);
  float cutDir=sin(lockPhase+.58*slot);
  float broadMask=smoothstep(.16,.82,key);
  float faceMask=smoothstep(.09,.48,abs(lit.z));
  float occlude=plait?smoothstep(.11,.85,lockShade):.0;
  float slit=.5+.5*cos(3.14159*(8.5*t+slot*.79));
  float sideBend=plait||wisp?0.:smoothstep(3.45,5.15,slot)*(1.-smoothstep(.33,.79,t));
  float sweep=y-1.448-.028*sideBend+.010*cutDir+.0019*strand+.0065*cos(slot*1.32);
  float breakUp=smoothstep(-.64,.69,sin(lockPhase*2.+slot*1.45)+.37*strand);
  float brim=smoothstep(-.011,.011,vBrim+.0016*cutDir);
  float strength=mix(.245,1.,broadMask)*(.62+.38*faceMask)*(1.-.78*brim);
  float veil=(1.-smoothstep(.01,.046,abs(sweep)))*(1.-brim);
  float fillet=(1.-smoothstep(.0013,.0075,abs(sweep+.005+.0018*strand)))*(.22+.78*breakUp);
  float fleck=(1.-smoothstep(.0008,.0038,abs(sweep-.008-.004*cutDir)))*(1.-breakUp);
  float turn=dot(normalize(vFlow.xyz),normalize(vec3(-.18,.165,.97)))+.052*cutDir;
  float gleam=(1.-smoothstep(.085,.5,abs(turn)))*(.25+.75*slit);
  float core=(1.-smoothstep(.021,.125,abs(turn+.045+.061*strand+.04*cutDir)))*gleam;
  float lightPlane=smoothstep(.37,.56,key+.06*strand);
  float tint=mix(.075,.65,.20*broadMask+.80*lightPlane)*(.60+.40*faceMask);
  vec3 base=mix(vec3(.042,.04,.120),vec3(.196,.246,.516),tint);
  base=mix(base,outgoingLight,.116);
  base*=1.-vec3(.43,.415,.31)*brim;
  float feather=pow(max(0.,cos(lockPhase*4.+3.1*t+slot*2.7)),13.);
  float pin=pow(max(0.,cos(lockPhase*6.-2.3*t+slot)),26.);
  base+=vec3(.009,.012,.025)*(feather+.75*pin)*strength;
  base*=1.-.098*(1.-smoothstep(.0,.21,t));
  base*=1.-.29*strokes.r;
  float valley=smoothstep(.64,.96,cos(lockPhase*2.+.83*slot+1.7*t));
  base*=1.-.061*valley;
  float comb=smoothstep(-.15,.37,sin(lockPhase*3.+1.25*slot+4.*t)+.5*cos(lockPhase*8.+2.*t));
  float trace=(1.-smoothstep(.14,.46,abs(turn)))*(.45+.55*comb);
  base+=vec3(.017,.024,.052)*trace*strength;
  base+=vec3(.079,.094,.136)*strokes.g;
  float layer=plait?1.-smoothstep(0.,.15,abs(t-.198)):0.;
  base*=1.-vec3(.21,.235,.155)*layer;
  base*=1.-occlude*vec3(.82,.81,.68);
  if(plait){
   float plane=smoothstep(.58,.69,key+.04*strand);
   base*=.785+.30*plane;
   float fold=(1.-smoothstep(.24,.76,key+.063*strand))*(1.-occlude);
   base+=vec3(.017,.030,.072)*fold*smoothstep(-.37,.82,cutDir);
   base+=vec3(.006,.009,.028)*smoothstep(.14,.46,lockShade)*(1.-occlude);
  }
  float band=plait?.99*gleam:veil*(.66+.34*breakUp);
  float accent=plait?1.85*core*(.075+.925*breakUp)*(.47+.53*comb):(1.13*fillet+.29*fleck);
  float bristle=mix(.65,1.,.5+.5*strand)*(1.-strokes.r)*(.54+.46*strength);
  float pool=band*(.22+.78*strength)*(.93-.91*occlude);
  base+=vec3(.060,.086,.146)*pool;
  base+=vec3(.135,.187,.287)*accent*(.29+1.52*strokes.g+.83*smoothstep(-.23,.48,cutDir))*bristle*strength*(1.-occlude);
  base+=vec3(.32,.39,.49)*strokes.b*(.42+.58*band)*strength;
  if(plait){
   // A broken bounce at the lower edge of the overlap. Its length follows
   // the face of each lock, with a quieter response in the contact shadow.
   float edge=smoothstep(.08,.32,facing)*(1.-smoothstep(.32,.57,facing));
   base+=vec3(.022,.042,.094)*edge*(.35+.65*breakUp)*(1.-occlude);
  }
  base+=vec3(.032,.045,.095)*(1.-smoothstep(.16,.36,facing))*(1.-occlude);
  base=mix(base,vec3(.033,.031,.098),.62*contour);
  vec3 moon=base*vec3(.78,.81,1.074)+vec3(.006,.005,.014)*(.62+contour)+vec3(.04,.026,.010)*max(-lit.x,0.);
  base=mix(base,moon,.86*archiveDusk);
  outgoingLight=mix(outgoingLight,base,level);
  if(!plait&&!wisp&&slot>3.5)outgoingLight=joinTempleLight(outgoingLight,vLockRest,N,archiveDusk);
 }
}
`;

// The light follows the whole plait, the narrow cast shadow follows its
// individual crossings. Measure each strip once in the fitted bind pose.
function shadePlaits(g,paths){
 const {position,normal}=g.attributes;
 const data=new Float32Array(position.count*4);
 const a=new T.Vector3(),b=new T.Vector3(),ray=new T.Vector3(),point=new T.Vector3();
 const groups=paths.slice(0,6).map(rows=>rows.map(row=>{
  const centre=new T.Vector3(),n=row.length-1;
  for(let x=0;x<n;x++)centre.add(a.fromBufferAttribute(position,row[x]));
  centre.divideScalar(n);
  // Project the flattened cross-section onto the direction of the
  // receiver. Six second moments give the width along any such ray.
  let xx=0,xy=0,xz=0,yy=0,yz=0,zz=0,r=0;
  for(let i=0;i<n;i++){
   const {x,y,z}=a.fromBufferAttribute(position,row[i]).sub(centre);
   xx+=x*x;xy+=x*y;xz+=x*z;yy+=y*y;yz+=y*z;zz+=z*z;r+=a.length()
  }
  return {centre,row,xx,xy,xz,yy,yz,zz,r:r/n,f:2/n}
 }));
 const support=(k,{x,y,z})=>.3*k.r+.7*Math.sqrt(Math.max(0,k.f*(
  k.xx*x*x+k.yy*y*y+k.zz*z*z+2*(k.xy*x*y+k.xz*x*z+k.yz*y*z))));
 const step=T.MathUtils.smoothstep,axis=new T.Vector3(),rear=new T.Vector3();
 for(const start of [0,3]){
  const strips=groups.slice(start,start+3);
  const spine=strips[0].map(({centre},j)=>centre.clone().add(strips[1][j].centre).add(strips[2][j].centre).divideScalar(3));
  const span=spine.length>58?6:3;
  for(const [j,c] of spine.entries()){
   const last=spine.length-1;
   axis.subVectors(spine[Math.min(last,j+2)],spine[Math.max(0,j-2)]).normalize();
   rear.set(0,0,-1).projectOnPlane(axis).normalize();
   for(const strip of strips)for(const i of strip[j].row){
    point.fromBufferAttribute(position,i);
    a.fromBufferAttribute(normal,i);
    b.subVectors(point,c).projectOnPlane(axis);
    b.addScaledVector(rear,1.30*b.dot(rear)).normalize();
    const blend=.65*step(a.dot(b),.02,.64);
    let shade=0;
    for(const other of strips)if(other!==strip){
     for(let r=Math.max(0,j-span);r<=Math.min(last,j+span);r++){
      const k=other[r];
      ray.subVectors(k.centre,point);
      const d=ray.length();
      if(d>k.r*2+.016)continue;
      ray.divideScalar(Math.max(d,.0001));
      const toward=step(a.dot(ray),-.54,.57);
      shade=Math.max(shade,(1-step(d-support(k,ray),-.001,.014))*(.45+.55*toward))
     }
    }
    a.lerp(b,blend).normalize().toArray(data,i*4);
    data[i*4+3]=shade
   }
  }
 }
 g.setAttribute("braidContact",new T.BufferAttribute(data,4))
}

function strandFlow(g,paths){
 const {position}=g.attributes,flow=new Float32Array(position.count*3);
 const delta=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
 for(const rows of paths){
  const radius=rows.length>58?2:1;
  for(let j=0;j<rows.length;j++){
   for(const [x,i] of rows[j].entries()){
    delta.set(0,0,0);
    for(let k=1;k<=2;k++){
     a.fromBufferAttribute(position,rows[Math.min(rows.length-1,j+k*radius)][x]);
     b.fromBufferAttribute(position,rows[Math.max(0,j-k*radius)][x]);
     delta.addScaledVector(a.sub(b).normalize(),k===1?.65:.35)
    }
    delta.normalize().toArray(flow,i*3)
   }
  }
 }
 g.setAttribute("strandPath",new T.BufferAttribute(flow,3))
}
function installHair(character){
 const mesh=character?.getObjectByName("Atlas_Weave");
 if(!mesh?.isSkinnedMesh||!mesh.material?.map||!mesh.geometry?.attributes.uv)return ()=>{};
 const paths=hairRows(mesh.geometry);
 if(paths.some((rows,id)=>rows.length<2||(id<6&&rows.length!==paths[0].length)||
   rows.some(r=>r.length<2||r.length!==rows[0].length)))return ()=>{};
 const mat=mesh.material,compile=mat.onBeforeCompile,key=mat.customProgramCacheKey;
 const brush=brushSheet();
 strandFlow(mesh.geometry,paths);shadePlaits(mesh.geometry,paths);
 mat.customProgramCacheKey=()=>key.call(mat)+"-woven-v23";
 mat.onBeforeCompile=function(s,gl){
  compile.call(this,s,gl);
  const pos="#include <project_vertex>",out="#include <opaque_fragment>";
  if(!s.vertexShader.includes(pos)||!s.fragmentShader.includes(out))throw Error("Missing Three shader hooks for woven hair");
  s.uniforms.lockBrush={value:brush};
  s.vertexShader=coords+s.vertexShader.replace(pos,pos+archiveLight);
  s.fragmentShader=varyings+templeTone+"uniform sampler2D lockBrush;\n"+s.fragmentShader.replace(out,colorPass+out)
 };
 mat.needsUpdate=true;
 let done=false;
 return ()=>{
  if(done)return;done=true;
  mat.onBeforeCompile=compile;mat.customProgramCacheKey=key;mat.needsUpdate=true;
  mesh.geometry.deleteAttribute("braidContact");mesh.geometry.deleteAttribute("strandPath");brush.dispose()
 }
}
module.exports={installHair};
