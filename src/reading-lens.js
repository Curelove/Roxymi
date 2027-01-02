"use strict";
const T=require("three");
// Premultiplied linear-light layers. Blurring the subject separately avoids
// leaking skin or the room's colour through the sharp edges of the sleeves.
function createLens(gl) {
 const targets=[2,4].map(samples=>new T.WebGLRenderTarget(1,1,{
  samples:Math.min(samples,gl.capabilities.maxSamples),minFilter:T.LinearMipmapLinearFilter,
  magFilter:T.LinearFilter,generateMipmaps:true,stencilBuffer:false
 }));
 const scene=new T.Scene(),camera=new T.Camera();
 const u={back:{value:targets[0].texture},front:{value:targets[1].texture},pixel:{value:new T.Vector2()},focal:{value:0},stage:{value:0},dusk:{value:0},quick:{value:0},sharp:{value:0},mirror:{value:0}};
 const m=new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,
 vertexShader:"varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}",
 fragmentShader:`
 varying vec2 st;
 uniform sampler2D back,front;
 uniform vec2 pixel;
 uniform float stage,focal,dusk,quick,sharp,mirror;
 vec4 soften(sampler2D s,vec2 p,float radius){
  float l=log2(1.+radius*.84);
  vec2 d=pixel*radius*.52;
  vec4 c=textureLod(s,p,l)*.32;
  c+=.17*(textureLod(s,p+d,l)+textureLod(s,p-d,l)+textureLod(s,p+d*vec2(-1.,1.),l)+textureLod(s,p+d*vec2(1.,-1.),l));
  return c;
 }
 float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
 void main(){
  vec2 uv=st;
  float side=1.-smoothstep(.04,.74,uv.x);
  float k=clamp(stage*(1.-focal*.94)*(1.-sharp),0.,1.);
  float size=clamp(1./(pixel.y*900.),.65,1.8);
  vec4 b=soften(back,uv,(k*(5.35+4.1*side)+mirror*7.3)*size);
  vec4 f=soften(front,uv,stage*focal*5.4*size);
  vec3 frost=mix(vec3(.755,.835,.94),vec3(1.,.97,.893),smoothstep(.2,.98,uv.y));
  frost=mix(frost,vec3(1.,.992,.968),.35+.53*exp(-4.5*distance(uv,vec2(.25,.58))));
  vec3 dark=mix(vec3(.022,.034,.071),vec3(.101,.101,.19),uv.y);
  vec3 bg=mix(frost,dark,dusk);
  vec3 sea=mix(vec3(.51,.75,.84),vec3(.017,.072,.129),dusk);
  float sky=1.-smoothstep(.15,.79,length((uv-vec2(.52,.51))*vec2(1.34,1.)));
  bg=mix(bg,sea+sky*vec3(.047,.154,.187),mirror*.8);
  // Keep the reading scrim behind the silhouette. The interface still
  // shades the title and the rail, but not the fingers crossing this falloff.
  if(quick>0.){
   float left=1.-smoothstep(.354,.643,uv.x);
   float low=1.-smoothstep(.06,.41,uv.y);
   float shade=1.-(1.-.84*left)*(1.-.89*low);
   bg=mix(bg,mix(vec3(.018,.027,.056),vec3(.006,.010,.023),low),shade*quick);
   // One mip sample for a soft inner contour on pale skin and cuffs.
   float edge=max(0.,b.a-textureLod(back,uv,1.7).a);
   b.rgb*=1.-.55*edge*quick*smoothstep(.25,.61,b.g);
  }
  vec3 col=b.rgb+bg*(1.-b.a);
  float veil=stage*(.055+.4*side+.48*(1.-smoothstep(.01,.54,uv.y)))*(1.-.80*focal)*(1.-sharp*.7);
  col=mix(col,bg,min(veil+.039*k,.90));
  col+=vec3(1.,.844,.652)*.11*k*pow(max(0.,1.-distance(uv,vec2(.47,.61))),4.);
  col=f.rgb+col*(1.-f.a);
  col=mix(col,bg,.18*mirror);
  float floorLight=1.-smoothstep(.00,.29,uv.y);
  col=mix(col,mix(vec3(.945,.97,.979),vec3(.011,.024,.066),dusk),floorLight*mirror*.93);
  float grain=hash(gl_FragCoord.xy)-.5;
  gl_FragColor=vec4(col+grain*.009,1.);
  #include <colorspace_fragment>
 }
 `});
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),m);quad.frustumCulled=false;scene.add(quad);
 const size=new T.Vector2();
 function draw(room,cam,display,stage,focal,dusk,sharp,quick=false,mirror=0,veil=0){
  gl.getDrawingBufferSize(size);
  for(const target of targets)if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y);
  gl.setClearColor(0,0);
  gl.setRenderTarget(targets[0]);gl.render(room,cam);
  gl.setRenderTarget(targets[1]);gl.render(display.scene,display.camera);
  gl.setRenderTarget(null);
  u.pixel.value.set(1/size.x,1/size.y);u.stage.value=stage;u.focal.value=focal;u.dusk.value=+dusk;u.sharp.value=sharp;u.quick.value=quick?(1-stage)*(1-veil):0;u.mirror.value=mirror;
  gl.render(scene,camera)
 }
 return {draw,get background(){return targets[0].texture},close(){for(const rt of targets)rt.dispose();m.dispose();quad.geometry.dispose()}}
}
module.exports={createLens};
