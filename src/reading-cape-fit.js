"use strict";
const T=require("three"),{smoothstep}=T.MathUtils;

// End rings of the two applied plackets, in F08 bind space (mm).
// The outer edge of each meets the painted trim just under the lower tab.
// Each corner has three coincident copies at UV seams.
const ends=[
 [228,[[61.5,1298.5,115.8],[62.7,1296,103.8],[49.5,1296,103.5],[48.3,1298.5,116.4]]],
 [396,[[-48.3,1298.5,116.4],[-49.5,1296,103.5],[-62.7,1296,103.8],[-61.5,1298.5,115.8]]]
];

// Two chest straps and the rear collar share the atlas with the hair.
// Only these UV islands belong to the coat. Turn the tips of the straps
// under the placket and continue the dark inner facing around the nape.
function dressNape(mesh){
 const g=mesh?.geometry,p=g?.attributes.position,uv=g?.attributes.uv;
 if(!p||p.count!==8888||uv?.count!==p.count||
    Math.abs(p.getX(2128)-.038867)>.00001||Math.abs(p.getY(2589)-1.262691)>.00001||
    Math.abs(p.getX(3050)+.121298)>.00001||Math.abs(p.getZ(4297)+.034392)>.00001)return;
 for(let i=2128;i<4298;i++){
  const u=uv.getX(i);
  if(uv.getY(i)<.78||(i<3050?(u<.28||u>.45):u<.86))return
 }
 for(let i=2128;i<3050;i++){
  const x=p.getX(i),y=p.getY(i);
  const tail=smoothstep(y,1.229,1.253)*smoothstep(Math.abs(x),.009,.032);
  p.setX(i,x+Math.sign(x)*.010*tail);
  p.setZ(i,p.getZ(i)-.0109*tail)
 }
 p.needsUpdate=true;
 const mat=mesh.material;
 if(!mat?.map||typeof mat.onBeforeCompile!=="function"||typeof mat.customProgramCacheKey!=="function")return;
 const compile=mat.onBeforeCompile,cache=mat.customProgramCacheKey;
 mat.onBeforeCompile=function(shader,renderer){
  compile.call(this,shader,renderer);
  shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
 if(vMapUv.x>.86&&vMapUv.y>.77){
  // The main strip runs across U. The end caps turn through 90 degrees.
  float dark=mix(smoothstep(.92,.936,vMapUv.x),smoothstep(.973,.980,vMapUv.y),step(.967,vMapUv.y));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.034,.018),dark);
 }`)
 };
 mat.customProgramCacheKey=()=>cache.call(mat)+"-rear-facing";
 mat.needsUpdate=true
}

// The older short cape comes to a pair of very high corners. Keep its
// two closed shells, gathering them under the standing collar. The pale
// underside at the nape becomes the lining of the folded cloth.
function dressFront(g){
 const p=g.attributes.position;
 const parts=new Uint8Array(p.count);
 for(let i=8381;i<=12983;i++){
  const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
  parts[i]=1;
  const tuck=(1-smoothstep(x,.106,.165))*smoothstep(z,-.082,-.007);
  const nape=smoothstep(x,.085,.106)*(1-smoothstep(x,.125,.155))*smoothstep(z,-.081,-.068)*(1-smoothstep(z,-.045,-.029));
  if(y>1.318)p.setY(i,y-(.637*tuck+.143*nape)*(y-1.318))
 }
 for(let i=16668;i<=17325;i++){
  p.setY(i,1.317+.53*(p.getY(i)-1.352));
  parts[i]=2
 }
 parts.fill(3,13322,13839);
 parts.fill(3,17326,17710);
 for(let i=17326;i<17710;i++){
  p.setZ(i,p.getZ(i)-.0065*(1-smoothstep(p.getY(i),1.268,1.302)))
 }
 // Lift each fastening end slightly above the slack centre. The studs
 // follow the same camber as their tabs. Tuck the hidden back edge in.
 for(let i=4103;i<=4798;i++){
  const upper=i>=4451,tab=upper?i<4571:i<4223;
  const x=Math.abs(p.getX(i)),u=Math.min(x/.056,1);
  p.setY(i,p.getY(i)+.0016-.0038*(1-u*u));
  // Seat the hidden ends just inside the fabric. The lower facing
  // tips forward below the stud, while the upper one stands upright.
  let depth=upper ? .0095 : 0;
  if(tab&&g.attributes.normal.getZ(i)<0){
   const slope=upper ? .0048 : .29*(1.294-p.getY(i));
   depth+=.0044+slope*smoothstep(x,.025,.045)
  }
  p.setZ(i,p.getZ(i)+depth)
 }
 g.setAttribute("capePiece",new T.Uint8BufferAttribute(parts,1))
}

// Use the garment's bind coordinates so the edge follows the original
// skin and keeps the same width across UV islands and under camera turns.
const finishFront=`{
vec3 cloth=diffuseColor.rgb;
float x=abs(capePattern.x), y=capePattern.y, z=capePattern.z;
if(capePattern.w>2.5){
 float panel=(1.-smoothstep(42.,69.,x))*smoothstep(71.,100.,z)*smoothstep(1190.,1222.,y);
 float rim=1282.-.0065*x*x-y;
 vec3 slate=vec3(.112,.13,.16)*(.84+.17*smoothstep(0.,26.,rim)-.19*smoothstep(24.,54.,x));
 slate*=.47+.53*smoothstep(1.5,2.8,rim);
 cloth=mix(cloth,slate,panel*smoothstep(-.5,.5,rim));
}else if(capePattern.w>1.5){
 cloth=vec3(.059,.025,.012)*(.84+.16*smoothstep(1310.,1350.,y));
}else if(capePattern.w>.5){
 float inside=smoothstep(1327.,1340.,y)*(1.-smoothstep(116.,126.,x))*smoothstep(-97.,-70.,z)*(1.-smoothstep(50.,91.,z));
 // Where the collar shell turns into the shoulder, the lining is only
 // visible on the neck side, never across the top of the outer fold.
 float returnEdge=1.-smoothstep(65.,101.,x)*smoothstep(36.,69.,-z);
 cloth=mix(cloth,vec3(.063,.027,.012),inside*returnEdge);
 float seam=smoothstep(1250.,1263.,y)*(1.-smoothstep(1314.,1321.,y))*smoothstep(94.,112.,z);
 float d=x-(51.+.135*max(1273.-y,0.)+9.5*smoothstep(1268.,1298.,y));
 float trim=1.-smoothstep(5.2,6.2,d);
 vec3 piping=mix(vec3(.886,.830,.724),vec3(.042,.024,.018),smoothstep(-.6,.6,d));
 cloth=mix(cloth,piping,seam*trim);
 float reach=x-62.;
 float gather=smoothstep(-2.,11.,reach)*(1.-smoothstep(28.,69.,reach))*smoothstep(75.,101.,z);
 float ridge=(y-1333.-.54*reach)/(2.3+.055*max(reach,0.));
 float lip=ridge-1.15;
 cloth*=1.+gather*(.085*exp(-lip*lip)-.23*exp(-ridge*ridge));
}
diffuseColor.rgb=cloth;
}`;

function fitCapeEdges(root){
 // The shoulder pass has already checked the F08 topology. Check these
 // extra islands before changing anything. A second call is a no-op.
 const roll=root?.getObjectByName?.("F08_ShoulderCollar");
 if(!roll?.isSkinnedMesh)return false;
 const mesh=root.getObjectByName("Atlas_Body"),g=mesh?.geometry;
 const facings=root.getObjectByName("Atlas_Facings")?.geometry;
 const {position:p,skinWeight:w,skinIndex:b,normal:normals}=g?.attributes||{};
 const mat=mesh?.material;
 const edge=facings?.attributes.position;
 if(roll.skeleton!==mesh?.skeleton||!mesh?.skeleton||p?.count!==19156||g.index?.count!==78882||
    b?.count!==p.count||w?.count!==p.count||edge?.count!==564||facings.index?.count!==1080||
    normals?.count!==p.count||typeof mat?.onBeforeCompile!=="function"||typeof mat.customProgramCacheKey!=="function"||
    Math.abs(p.getX(6356)+.150919)>.00001||Math.abs(p.getY(7948)-1.095609)>.00001||
    Math.abs(p.getZ(4103)-.123266)>.00001||Math.abs(p.getY(4450)-1.291996)>.00001||
    Math.abs(p.getY(13838)-1.36044)>.00001||Math.abs(p.getY(16668)-1.396391)>.00001||
    Math.abs(p.getX(17325)-.081706)>.00001||Math.abs(p.getY(17326)-1.323392)>.00001||
    Math.abs(p.getZ(17709)-.110987)>.00001||Math.abs(p.getZ(4451)-.103026)>.00001||Math.abs(p.getZ(4798)-.110124)>.00001||
    Math.abs(p.getY(11271)-1.278753)>.00001||Math.abs(p.getX(12186)-.257045)>.00001)return false;
 const [hips,chest,left,right]=["hips","upperChest","upper_armL","upper_armR"].map(name=>mesh.skeleton.bones.indexOf(root.getObjectByName(name)));
 if(Math.min(hips,chest,left,right)<0)return false;
 for(const [start,points] of ends){
  for(let j=0;j<points.length;j++){
   const i=start+j*3,x=edge.getX(i),y=edge.getY(i),z=edge.getZ(i);
   if(x*points[j][0]<=0||Math.abs(x)<.053||Math.abs(x)>.065||y<1.313||y>1.318||z<.098||z>.112)return false;
   for(const k of [i+1,i+2])if(edge.getX(k)!==x||edge.getY(k)!==y||edge.getZ(k)!==z)return false
  }
 }
 for(let i=4799;i<=12983;i++){
  const x=p.getX(i);
  if(w.getZ(i)!==0||w.getW(i)!==0)return false;
  if(i<8381||Math.abs(x)<=.221)continue;
  const arm=x>0?left:right;
  if(!((b.getX(i)===chest&&b.getY(i)===arm)||(b.getX(i)===arm&&b.getY(i)===chest)))return false
 }
 for(const [start,points] of ends){
  for(let j=0;j<points.length;j++){
   const [x,y,z]=points[j];
   for(let i=start+j*3;i<start+j*3+3;i++)edge.setXYZ(i,x*.001,y*.001,z*.001)
  }
 }
 dressFront(g);
 dressNape(root.getObjectByName("Atlas_Weave"));

 // Soften the high front pleat through both layers of the short cape.
 // At the side corners the old arm blend turns the hem inside out as the
 // arms lower. Return part of that influence to the chest, preserving
 // both bone IDs and the sum on every copy of a seam vertex.
 for(let i=8381;i<=12983;i++){
  const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
  if(x<=.165)continue;
  const pleat=smoothstep(z,.027,.082)*(1-smoothstep(y,1.278,1.354));
  const front=pleat*smoothstep(x,.165,.215)*(1-smoothstep(x,.226,.276));
  const fold=pleat*smoothstep(x,.188,.209)*(1-smoothstep(x,.213,.244));
  if(front||fold){
   p.setY(i,y-.006*front);
   p.setZ(i,z-.005*fold)
  }
  const ease=(z<0 ? (p.getX(i)<0 ? .248 : .331) : .089)*smoothstep(x,.221,.290)*smoothstep(Math.abs(z),.012,.060)*(1-smoothstep(y,1.302,1.37));
  // Ease the two faces of the left front hem toward the same arm
  // influence. A full reach must not roll the lining over the outside.
  const edgeX=p.getX(i)>.221 ? smoothstep(x,.221,.27) : 0;
  const frontHem=edgeX*(1-smoothstep(x,.26,.297))*smoothstep(p.getZ(i),.024,.056)*
   (1-smoothstep(p.getY(i),1.267,1.338));
  if(!ease&&!frontHem)continue;
  const k=b.getX(i)===chest?1:0;
  const v=T.MathUtils.lerp(w.getComponent(i,k)*(1-ease),.347,.29*frontHem);
  w.setComponent(i,k,v);w.setComponent(i,1-k,1-v)
 }
 // The short cape sits over the top of the long panel. Tuck its
 // leading corner under the shoulder, then let the sleeve pass in front.
 for(let i=4799;i<=8380;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  if(x<=.084||y<=.825)continue;
  const side=smoothstep(x,.084,.169);
  const tuck=side*smoothstep(y,1.136,1.247);
  const room=side*smoothstep(y,.825,1.03)*(1-smoothstep(y,1.11,1.204))*smoothstep(z,-.093,-.025);
  p.setX(i,x-.019*tuck);
  p.setZ(i,z+.012*tuck-.026*room)
 }
 // On a torso twist the staff elbow stays low. Ease both layers of
 // the right back panel toward the pelvis, leaving the shoulder fixed.
 // The short overlap has less give than the hanging mantle underneath.
 for(let i=4799;i<=10595;i++){
  const x=-p.getX(i),y=p.getY(i),z=p.getZ(i);
  let t;
  if(i<8381){
   const fall=smoothstep(x,.06,.145)*smoothstep(y,.876,1.048);
   if(!fall)continue;
   p.setZ(i,z-.012*fall*(1-smoothstep(y,1.158,1.264)));
   t=.8*fall*(1-smoothstep(y,1.145,1.258))
  }else{
   t=.56*smoothstep(x,.045,.145)*smoothstep(-z,.039,.080)*(1-smoothstep(y,1.195,1.312))
  }
  if(!t)continue;
  // The lowest part may already be bound to the pelvis.
  const k=b.getX(i)===hips?0:b.getY(i)===hips?1:2;
  if(k===2)b.setZ(i,hips);
  w.setXYZ(i,w.getX(i)*(1-t),w.getY(i)*(1-t),0);
  w.setComponent(i,k,w.getComponent(i,k)+t)
 }
 // The back corner turns up enough to expose a dark baked underside.
 // Tint just the underside, retaining the piping, texture and dusk light.
 const lining=new Uint8Array(p.count);
 for(let i=8381;i<=12983;i++){
  const x=Math.abs(p.getX(i)),y=p.getY(i),z=-p.getZ(i);
  const coverage=smoothstep(x,.054,.13)*smoothstep(z,.036,.07)*(1-smoothstep(y,1.224,1.270));
  const fabric=smoothstep(-normals.getY(i),.045,.43);
  lining[i]=Math.round(255*coverage*fabric)
 }
 g.setAttribute("capeLining",new T.Uint8BufferAttribute(lining,1,true));
 const compile=mat.onBeforeCompile,cache=mat.customProgramCacheKey;
 mat.onBeforeCompile=function(shader,renderer){
  compile.call(this,shader,renderer);
  if(this!==mat)return; // the standing collar shares the fabric callback
  shader.vertexShader="attribute float capeLining; attribute float capePiece; varying vec4 capePattern; varying float lining;\n"+shader.vertexShader.replace("#include <project_vertex>","#include <project_vertex>\n lining = capeLining; capePattern = vec4(position*1000.,capePiece);");
  shader.fragmentShader="varying vec4 capePattern; varying float lining;\n"+shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.52,.43,.315),lining*(1.-smoothstep(.04,.27,diffuseColor.r)));\n"+finishFront)
 };
 mat.customProgramCacheKey=()=>cache.call(mat)+"-hem-lining-v2";
 mat.needsUpdate=true;
 p.needsUpdate=edge.needsUpdate=w.needsUpdate=b.needsUpdate=true;
 return true
}
module.exports={fitCapeEdges};
