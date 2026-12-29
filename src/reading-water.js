"use strict";
const T=require("three");
const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
const tau=2*Math.PI,V=()=>new T.Vector3();
// A single sweep carries the thicker wave crests. Draw the detached spray in
// one instanced pass. Both use view-space light so the rim follows the camera.
function waterMaterial(){
 return new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{strength:{value:0},phase:{value:0}},
  vertexShader:`
   varying vec3 surface,eye;
   varying float travel;
   void main(){
    vec3 n=normal;
    vec4 pos=vec4(position,1.);
    travel=uv.x;
    #ifdef USE_INSTANCING
     mat3 m=mat3(instanceMatrix);
     n=m*(normal/max(vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])),vec3(1e-12)));
     pos=instanceMatrix*pos;
     travel=uv.y*.055;
    #endif
    vec4 e=modelViewMatrix*pos;
    eye=-e.xyz;
    surface=normalMatrix*n;
    gl_Position=projectionMatrix*e;
   }`,
  fragmentShader:`
   varying vec3 surface,eye;
   varying float travel;
   uniform float strength,phase;
   void main(){
    vec3 n=normalize(surface),v=normalize(eye);
    float wave=travel*76.-phase*55.;
    float a=sin(1.61*wave+n.x*3.7+n.y*2.6);
    float b=sin(wave*.74+n.y*4.6+.4*a);
    float z=clamp(dot(n,v),0.,1.);
    float edge=1.-smoothstep(.16,.66,z);
    vec3 r=reflect(-v,normalize(n+vec3(.068*b,.09*a,.05*b)));
    float glint=smoothstep(.87,.96,dot(r,normalize(vec3(-.5,.78,.56))));
    float crest=smoothstep(.84,.92,r.y)*(.60+.4*b);
    float pool=1.-smoothstep(.03,.19,abs(r.y+.72+.09*a));
    float ripple=smoothstep(.79,.97,a*.55+b*.52);
    float sun=1.-smoothstep(.018,.067,abs(z-.66+.091*b+.075*a));
    float shine=clamp(glint+crest+.74*pool+.65*ripple+sun*(.58+.41*a),0.,1.);
    vec3 body=mix(vec3(.017,.27,.68),vec3(.26,.81,.94),.48+.31*n.y+.18*b);
    body=mix(body,vec3(.008,.248,.49),.80*edge);
    vec3 col=mix(body,vec3(.91,1.,1.),shine);
    float alpha=mix(.38,.93,max(edge,shine))+.06*(1.-z);
    #ifdef USE_INSTANCING
     alpha=min(1.,alpha+.16);
    #endif
    gl_FragColor=vec4(col,alpha*strength);
    #include <colorspace_fragment>
   }`
 });
}
function current(streams){
 const mat=waterMaterial();
 const steps=206,sides=14,n=(steps+1)*sides;
 const geom=new T.BufferGeometry(),idx=[];
 const buffer=d=>new T.BufferAttribute(new Float32Array(n*d),d).setUsage(T.DynamicDrawUsage);
 const pos=buffer(3),norm=buffer(3),uv=buffer(2);
 for(let i=0;i<steps;i++)for(let j=0;j<sides;j++){
  const a=i*sides+j,b=i*sides+(j+1)%sides;
  idx.push(a,b,a+sides,b,b+sides,a+sides)
 }
 geom.setIndex(idx);geom.setAttribute("position",pos);geom.setAttribute("normal",norm);geom.setAttribute("uv",uv);
 const wave=new T.Mesh(geom,mat);
 const drops=new T.InstancedMesh(new T.SphereGeometry(1,11,8),mat,32);
 drops.instanceMatrix.setUsage(T.DynamicDrawUsage);
 wave.frustumCulled=drops.frustumCulled=false;
 streams.add(wave,drops);
 const knots=Array.from({length:11},V);
 const curve=new T.CatmullRomCurve3(knots);
 const centres=Array.from({length:steps+1},V),radii=new Float32Array(steps+1);
 const tangent=V(),across=V(),up=V(),radial=V(),axis=V().set(0,1,0);
 const bead=new T.Object3D();
 const c=Array.from({length:sides},(_,j)=>Math.cos(tau*j/sides)),s=c.map((_,j)=>Math.sin(tau*j/sides));
 return (start,p,loud)=>{
  mat.uniforms.strength.value=Math.sqrt(loud);mat.uniforms.phase.value=p;
  // First curl leaves the gem, outside the silhouette. A slender neck across
  // the waist leaves both grips visible, then the crest rolls behind the cape.
  const roll=Math.sin(11*p),reach=smooth((p-.16)/.403);
  const tail=.91*smooth((p-.552)/.432);
  knots[0].copy(start);
  knots[1].copy(start).add(across.set(-.107,-.085,.144));
  knots[2].set(-.747,1.50+.07*roll,.352);
  knots[3].set(-.664,1.177+.061*roll,.497);
  knots[4].set(-.326,1.013+.042*roll,.551);
  knots[5].set(.088,.918-.022*roll,.577);
  knots[6].set(.465,.831-.054*roll,.501);
  knots[7].set(.741,.885-.09*roll,.285);
  knots[8].set(.79,1.084-.094*roll,-.061);
  knots[9].set(.512,1.109-.155*roll,-.418);
  knots[10].set(-.23,1.013-.12*roll,-.581);
  for(let i=0;i<=steps;i++){
   const u=tail+(reach-tail)*i/steps,k=u*39-p*26;
   const spot=curve.getPoint(u,centres[i]);
   const onset=smooth(u*8);
   spot.y+=onset*(.025*Math.sin(k)+.007*Math.sin(2.28*k));
   spot.x+=onset*.018*Math.cos(.89*k);
   spot.z+=onset*.021*Math.sin(1.2*k);
   const bloom=.56+.42*Math.sin(k)+.23*Math.sin(k*1.77+1)+.069*Math.sin(k*3.61);
   const neck=.44+.56*smooth(Math.abs(u-.482)*7);
   const ends=Math.sqrt(smooth((reach-u)*33)*smooth((u-tail)*36));
   radii[i]=ends*neck*(.006+.036*Math.max(0,bloom))*smooth((bloom+.02)*6)*(.14+.86*smooth(u*6))*Math.sqrt(loud);
   if(i===0||i===steps)radii[i]=0
  }
  // Parallel transport keeps the section continuous through vertical tangents.
  across.set(0,0,1);
  for(let i=0;i<=steps;i++){
   const a=Math.max(0,i-1),b=Math.min(steps,i+1);
   tangent.subVectors(centres[b],centres[a]);
   const d=Math.max(1e-7,tangent.length());
   const slope=(radii[b]-radii[a])/d;
   tangent.multiplyScalar(1/d);up.crossVectors(tangent,across).normalize();
   across.crossVectors(up,tangent).normalize();
   const u=tail+(reach-tail)*i/steps;
   const twist=u*29-p*21,x=Math.cos(twist)*.24,y=Math.sin(twist)*.24;
   const o=centres[i];
   for(let j=0;j<sides;j++){
    const k=i*sides+j,r=radii[i]*(1+x*(c[j]*c[j]-s[j]*s[j])+y*2*c[j]*s[j]);
    radial.copy(across).multiplyScalar(c[j]).addScaledVector(up,s[j]);
    pos.setXYZ(k,o.x+r*radial.x,o.y+r*radial.y,o.z+r*radial.z);
    radial.addScaledVector(tangent,-slope).normalize();
    norm.setXYZ(k,radial.x,radial.y,radial.z);uv.setXY(k,u,j/sides)
   }
  }
  pos.needsUpdate=norm.needsUpdate=uv.needsUpdate=true;
  let count=0;
  for(let i=0;i<drops.instanceMatrix.count;i++){
   const u=(i*.618034+p*.74)%1;
   const r=(.0048+.016*(.5+.5*Math.cos(5.27*i))**3)*smooth((reach-u)*12)*smooth((u-tail)*11)*loud;
   if(r<.00042)continue;
   const location=steps*(u-tail)/(reach-tail);
   const i0=Math.min(steps-1,Math.floor(location));
   const lift=Math.sin(7.5*p+6.63*i),drift=Math.cos(i*14.7);
   curve.getPoint(u,bead.position);
   bead.position.x+=.132*drift;
   bead.position.y+=.161*lift+.085*drift;
   bead.position.z+=.104*Math.sin(i*7.36);
   tangent.subVectors(centres[i0+1],centres[Math.max(0,i0-1)]).normalize();
   tangent.lerp(up.subVectors(centres[Math.min(steps,i0+2)],centres[i0]).normalize(),location-i0);
   tangent.y+=.48*Math.cos(7.5*p+6.63*i);
   bead.quaternion.setFromUnitVectors(axis,tangent.normalize());
   bead.scale.set(r,r*(1.72+.65*lift),r);
   bead.updateMatrix();drops.setMatrixAt(count++,bead.matrix)
  }
  drops.count=count;drops.instanceMatrix.needsUpdate=true
 }
}

function createWater(scene,glow){
 const halo=new T.Group();scene.add(halo);
 const crystal=new T.Group();halo.add(crystal);
 // Cut six alternating high and low shoulders so the crystal stays faceted
 // even at the exact angle where an octahedron reads as two flat triangles.
 const gem=new T.BufferGeometry(),positions=[],colours=[];
 const facet=[0x279adf,0x90e8fb,0x2762be,0xd9fcff,0x3999ed,0x407acc];
 const tint=new T.Color();
 function vertex(x,y,z,hex){
  positions.push(x,y,z);tint.set(hex);
  colours.push(tint.r,tint.g,tint.b)
 }
 function shoulder(i,hex){
  const a=tau*(i%6)/6;
  vertex(Math.cos(a),i%2?.196:-.202,Math.sin(a),hex)
 }
 for(let i=0;i<6;i++){
  const bright=facet[i],dark=facet[(i+2)%6];
  vertex(0,1,0,0xe6faff);shoulder(i+1,bright);shoulder(i,dark);
  vertex(0,-1,0,0x2277c9);shoulder(i,i%2?0xe2ffff:bright);shoulder(i+1,i%2?dark:0x89e9ff)
 }
 gem.setAttribute("position",new T.Float32BufferAttribute(positions,3));
 gem.setAttribute("color",new T.Float32BufferAttribute(colours,3));
 const shard=new T.Mesh(gem,new T.MeshBasicMaterial({vertexColors:true,fog:false}));
 shard.scale.set(.025,.051,.021);crystal.add(shard);
 const edges=new T.LineSegments(new T.EdgesGeometry(gem,1),new T.LineBasicMaterial({color:0xf1ffff,opacity:.69,transparent:true,depthWrite:false}));
 edges.scale.copy(shard.scale);crystal.add(edges);
 const mist=new T.Sprite(new T.SpriteMaterial({color:0x65d4ff,map:glow,opacity:.6,transparent:true,depthWrite:false}));crystal.add(mist);
 const dew=new T.InstancedMesh(new T.SphereGeometry(1,10,7),waterMaterial(),8);
 const dot=new T.Object3D();
 dew.frustumCulled=false;dew.instanceMatrix.setUsage(T.DynamicDrawUsage);
 crystal.add(dew);
 const streams=new T.Group();halo.add(streams);
 const discharge=current(streams);
 const pivot=V(),head=V();
 function frame(rig,tip,star,t,p){
  const soft=smooth((t-.235)/.164)*smooth((.826-t)/.157),loud=smooth((p-.16)/.266)*smooth((.929-p)/.293);
  halo.visible=!!rig&&(loud>0||soft>0);
  if(!halo.visible)return;
  crystal.visible=soft>0&&!!tip;
  if(crystal.visible){
   rig.hand.getWorldPosition(pivot);
   crystal.position.copy(pivot).lerp(tip,.604);crystal.position.y+=.123+.016*Math.sin(t*12);
   crystal.scale.setScalar(soft);shard.rotation.y=edges.rotation.y=t*7.6;mist.scale.setScalar(.213);
   shard.rotation.z=edges.rotation.z=.13*Math.sin(16*t);
   dew.material.uniforms.strength.value=soft;dew.material.uniforms.phase.value=t;
   for(let i=0;i<dew.count;i++){
    const f=(.618*i+t*2.3)%1,a=t*6.8+i*2.4;
    const size=(.004+.0025*Math.sin(4.7*i))*Math.sin(Math.PI*f);
    const radial=.051+.017*Math.cos(6*f+i);
    dot.position.set(radial*Math.cos(a),.149*f-.081,radial*Math.sin(a));
    dot.scale.set(size,1.15*size,size);dot.updateMatrix();
    dew.setMatrixAt(i,dot.matrix)
   }
   dew.instanceMatrix.needsUpdate=true
  }
  streams.visible=loud>0&&!!star;
  if(!streams.visible)return;
  star.getWorldPosition(head);
  let root=rig.hand;
  while(root?.parent&&root.parent!==scene)root=root.parent;
  streams.rotation.y=root?.rotation?.y||0;
  streams.worldToLocal(head);
  discharge(head,p,loud)
 }
 return {frame,center:crystal.position}
}
module.exports={createWater};
