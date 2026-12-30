"use strict";
const T=require("three");
const samples=require("./reading-expression-data.js");

// Local controls for the supplied F08 UV set. Density samples are independent
// of skin tone, lighting and eye colour. They do not participate in picking.
function makeInk(){
 const values=new Uint8Array(76*88);
 function rows(data,x0,y0){
  data.forEach((line,j)=>{
   const row=atob(line);
   for(let i=0;i<row.length;i++)values[(j+y0)*76+x0+i]=row.charCodeAt(i)
  })
 }
 rows(samples.hatch,1,57);rows(samples.lash,1,1);rows(samples.lip,1,37);rows(samples.ivory,39,37);
 // The original 04 density contains a faint crease above row 10 and a
 // solid lash below it. Carry its centre and coverage as two 1D profiles in
 // unused rows, so magnifying the face never magnifies the source blur.
 const centres=[],widths=[];
 for(let x=1;x<=74;x++){
  let mass=0,moment=0;
  for(let y=10;y<28;y++){
   const a=values[(y+1)*76+x]/255;
   mass+=a;moment+=a*y
  }
  centres.push(mass?moment/mass:(x<4?15:13.4));
  widths.push(mass);
  let creaseMass=0,creaseMoment=0;
  for(let y=3;y<10;y++){
   const a=values[(y+1)*76+x]/255;
   creaseMass+=a;creaseMoment+=a*y
  }
  values[29*76+x]=Math.round(16*(creaseMass?creaseMoment/creaseMass:7));
  values[30*76+x]=Math.min(255,Math.round(92*creaseMass))
 }
 const smooth=(line,i)=>(
  line[i-2]+4*line[i-1]+6*line[i]+4*line[i+1]+line[i+2])/16;
 for(let i=2;i<72;i++){
  const centre=smooth(centres,i);
  values[31*76+i+1]=Math.round(128+16*(centre-18));
  values[32*76+i+1]=Math.round(16*smooth(widths,i))
 }
 const ink=new T.DataTexture(values,76,88,T.RedFormat,T.UnsignedByteType);
 ink.name="Archive_LidDensity";ink.magFilter=T.LinearFilter;ink.minFilter=T.LinearFilter;
 ink.needsUpdate=true;return ink
}
const unit=v=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):0;
// Calibrated skin stays available at zero. Maximum blush is a manual
// expression only, including simultaneous smiles, chants and strong casts.
function autoBlush(chant,smile,power){
 return .254+.056*unit(chant)+.099*unit(smile)+.045*unit(power)
}
function createExpression(){
 const power={value:0},blush={value:.254},ref={value:null};
 let manual=null;
 return {
  setPower(v){power.value=unit(v)},
  setBlush(v){
   manual=v==null?null:unit(v);
   if(manual!==null)blush.value=manual
  },
  tick(dt,chant,expression,reduced){
   // Acknowledge a correct answer gently. Reserve the strong embarrassment
   // reference for explicit control by a host using this rig.
   const u=autoBlush(chant,expression,power.value);
   blush.value=manual??(reduced?u:blush.value+(u-blush.value)*(-Math.expm1(-3.7*dt)))
  },
  bind(s){
   if(!ref.value)ref.value=makeInk();
   s.uniforms.readingInk=ref;s.uniforms.readingBlush=blush;s.uniforms.readingPower=power
  },
  dispose(){ref.value?.dispose();ref.value=null}
 }
}
const shader=`
uniform sampler2D readingInk;
uniform float readingBlush;
uniform float readingPower;
float referenceDensity(vec2 p){
 return texture2D(readingInk,(p+vec2(.5))/vec2(76.,88.)).r;
}
vec3 cheekTint(vec3 paint,vec2 p,float side){
 float x=mix(p.x,640.-p.x,side);
 float y=p.y+smoothstep(280.,360.,p.x)*4.;
 // Recover the illuminated cheek beneath the existing paint while preserving
 // the original hatching. The lifted tone is bounded by the local skin value.
 float zone=smoothstep(122.,175.,x)*(1.-smoothstep(242.,280.,x))
           *smoothstep(283.,299.,y)*(1.-smoothstep(331.,356.,y));
 vec3 skin=vec3(paint.r*1.016,paint.r*.798,paint.r*.623);
 float strength=readingBlush;
 vec3 pale=mix(paint,max(skin,paint),zone*.94);
 // The baked right cheek is lighter and higher. Balance its lower half
 // while keeping the zero input and the maximum reference unchanged.
 float restore=smoothstep(0.,.372,strength);
 float balance=side*smoothstep(298.,317.,y)*(1.-smoothstep(.425,.96,strength));
 paint=mix(pale,paint,restore*(1.+.21*balance));
 // Extend the flush to the bridge of the nose only near the high extreme.
 float cheek=1.-smoothstep(25.,96.,abs(x-208.));
 float bridge=smoothstep(202.,298.,x)*smoothstep(.49,.97,strength);
 float spot=cheek+bridge*(1.-cheek);
 float edge=smoothstep(277.,304.,y-5.*bridge);
 float warmth=exp(-pow(abs((y-311.)/28.),2.))*spot*smoothstep(.17,1.,strength)*edge;
 vec2 hatch=vec2((225.-x)/2.18+34.,(y-310.)/1.85+14.);
 float mark=strength>.28?referenceDensity(clamp(hatch,vec2(0.),vec2(71.,29.))+vec2(1.,57.)):0.;
 vec3 rose=mix(paint,vec3(1.,.171,.129),warmth*.65);
 return rose*(1.-mark*vec3(.12,.41,.36)*smoothstep(.28,1.,strength));
}
vec3 eyelid(sampler2D src,vec3 eye,float x,float y,float top,float blink){
 float u=clamp((x-196.)/73.,-1.13,1.13);
 float u2=u*u;
 // A short blink first lowers the upper lid. The lower edge only
 // rises late, leaving the canthus attached through the first half.
 float closeY=249.7-6.6*u2+3.9*u;
 float lid=mix(top,closeY,blink);
 float low=mix(286.-47.*u2,closeY-1.,blink*blink);
 float outer=smoothstep(111.,125.,x)*(1.-smoothstep(267.,280.,x));
 float band=outer*smoothstep(170.,185.,y)*(1.-smoothstep(284.,306.,y));
 float strength=smoothstep(.02,.13,blink);
 vec3 skin=mix(vec3(.979,.704,.538),vec3(.996,.818,.654),smoothstep(166.,259.,y));
 skin*=1.-.022*u2;
 float glow=exp(-pow(abs((y-310.)/32.),2.))*(1.-smoothstep(23.,89.,abs(x-207.)));
 skin=mix(skin,vec3(.979,.671,.514),glow*smoothstep(0.,.4,readingBlush)*.87);
 skin=mix(skin,vec3(.978,.307,.21),glow*readingBlush*.79);
 // Preserve the socket and the light on the plane just below the fold.
 float relief=exp(-pow(abs((y-lid+10.)/14.),2.));
 float socket=exp(-pow(abs((y-170.-10.*u2)/18.),2.));
 float ridge=exp(-pow(abs((y-lid+22.)/10.),2.));
 skin*=1.-vec3(.059,.236,.248)*relief-vec3(.097,.287,.297)*socket;
 skin=mix(skin,vec3(1.,.892,.745),ridge*.3*(1.-.72*u2));
 float bounce=exp(-pow(abs((y-lid-11.)/10.),2.));
 skin*=1.-vec3(.096,.214,.231)*bounce;
 // Carry the original shadow under the brow through the eye closure.
 // The sampled area is confined above the top of the original lashes.
 float drape=smoothstep(180.,204.,y)*(1.-smoothstep(210.,229.,y));
 float archY=164.+(y-169.)*.616;
 vec3 arch=texture2D(src,vec2(x,min(archY,199.))/640.).rgb;
 float tint=.30*drape*mix(.26,1.,smoothstep(-.4,.72,u));
 skin=mix(skin,arch,tint*smoothstep(.12,.72,blink));
 float flush=exp(-pow(abs((y-287.)/21.),2.))*smoothstep(.03,.28,readingBlush);
 skin=mix(skin,vec3(.99,.572,.469),flush*(1.-smoothstep(.15,.98,abs(u)))*.45);
 float aperture=smoothstep(lid-.5,lid+4.,y)*(1.-smoothstep(low-2.,low+3.,y));
 aperture*=1.-smoothstep(.92,1.,blink);
 aperture*=1.-smoothstep(.31,.81,blink)*smoothstep(.56,.80,abs(u));
 aperture*=1.-smoothstep(.65,.86,u);
 vec3 painted=eye;
 eye=mix(eye,skin,band*(1.-aperture));
 // Keep the crease, but reconstruct the lash edges at the display's
 // pixel scale. Thin tufts lose coverage gracefully in distant views.
 float column=clamp((x-195.)/2.03+37.,2.,71.);
 float centre=(255.*referenceDensity(vec2(column+1.,31.))-128.)/16.;
 float thickness=255.*referenceDensity(vec2(column+1.,32.))/16.;
 float taper=smoothstep(2.,10.,column)*(1.-smoothstep(54.,69.,column));
 // Keep the small tufts in the sampled silhouette. A weighted average
 // alone turns a stepped lower edge into one uninterrupted dark band.
 float halfWidth=mix(.53,.81,smoothstep(.5,1.,blink))*thickness*taper;
 float delta=y-lid-1.34*centre+blink*(1.6*smoothstep(36.,69.,column)-.7);
 float aa=max(.3,.65*fwidth(delta));
 float ink=smoothstep(-aa,aa,delta+halfWidth)-smoothstep(-aa,aa,delta-halfWidth);
 // Fan out the ledges in the 04 profile. Each tapers to a hairline
 // rather than forming a blunt step when seen at close range.
 vec3 ray=vec3(column)-vec3(11.5,21.,37.)+vec3(.92,.81,.63)*max(0.,delta-1.);
 vec3 tip=vec3(3.95,4.1,2.1)*clamp((vec3(10.6,12.8,10.4)-delta)/7.,0.,1.);
 vec3 feather=max(vec3(.45),.58*fwidth(ray));
 vec3 tuft=smoothstep(-feather,feather,ray+tip)-smoothstep(-feather,feather,ray-tip);
 ink=max(ink,max(max(tuft.x,tuft.y),tuft.z)*smoothstep(-1.,1.5,delta));
 vec3 dark=mix(vec3(.028,.012,.017),vec3(.072,.031,.027),smoothstep(-1.,1.,u));
 dark+=vec3(.027,.012,.011)*smoothstep(-5.,-.5,-delta);
 float sheen=exp(-pow(abs((delta+1.75)/2.),2.));
 dark+=vec3(.069,.034,.038)*sheen*exp(-pow(abs((column-21.)/10.),2.));
 // Follow the sampled 04 crease as the lid falls. The faint tail fades
 // into local skin instead of reaching all the way to the outer corner.
 float fold=255.*referenceDensity(vec2(column+1.,29.))/16.-18.;
 float crease=referenceDensity(vec2(column+1.,30.));
 float gap=y-lid-1.63*fold+6.4*blink;
 float falloff=smoothstep(30.,45.,column)*(1.-smoothstep(57.,70.,column));
 gap-=3.35*smoothstep(57.,67.,column);
 float edge=max(.4,.68*fwidth(gap));
 float width=min(1.66,crease*3.49)*falloff;
 float accent=smoothstep(-edge,edge,gap+width)-smoothstep(-edge,edge,gap-width);
 eye*=1.-vec3(.56,.72,.78)*accent*smoothstep(.007,.24,crease);
 eye=mix(eye,vec3(1.,.904,.743),exp(-pow(abs((gap+3.7)/2.45),2.))*falloff*.47);
 // Crossfade complete layers once. Painting the replacement skin before
 // crossfading a second time would turn the lashes pale for a few frames.
 return mix(painted,mix(eye,dark,ink*outer),strength);
}
vec3 chantLips(sampler2D src,vec3 paint,vec2 p,float vowel,float roundness){
 vec2 offset=p-vec2(320.,391.);
 // The original smile is baked into this face. Contract its width before
 // making the new aperture visible, using clean neighbouring skin from
 // this exact UV column instead of fading a second mouth over the print.
 float gather=smoothstep(.001,.126,vowel);
 float form=smoothstep(.058,.168,vowel);
 vec2 uv=vec2(p.x,391.);
 vec3 upper=texture2D(src,(uv-vec2(0.,10.))/640.).rgb;
 vec3 lower=texture2D(src,(uv+vec2(0.,10.))/640.).rgb;
 vec3 skin=mix(upper,lower,clamp(.5+.05*offset.y,0.,1.));
 float feather=max(.95,.34*fwidth(p.x));
 float span=mix(1.,.286,gather);
 float halfSpan=45.*span;
 float edge=1.-smoothstep(halfSpan-5.*span-feather,halfSpan+feather,abs(offset.x));
 float height=1.-smoothstep(4.,9.,abs(offset.y));
 vec2 origin=vec2(320.+clamp(offset.x/span,-46.,46.),p.y);
 vec3 seal=mix(skin,texture2D(src,origin/640.).rgb,edge*height);
 vec2 units=vec2(mix(2.29,1.71,roundness),.28+vowel*2.05);
 vec2 pos=clamp(offset/units+vec2(16.,7.),vec2(0.),vec2(31.,17.));
 float dark=referenceDensity(pos+vec2(1.,37.));
 float white=referenceDensity(pos+vec2(39.,37.));
 vec3 lip=mix(skin,vec3(.997,.957,.916),white);
 lip=mix(lip,vec3(.103,.046,.037),smoothstep(.083,.759,dark));
 float mask=(1.-smoothstep(41.,54.,abs(offset.x)))*(1.-smoothstep(11.,15.5,abs(offset.y)));
 return mix(paint,mix(seal,lip,form),mask*smoothstep(.001,.032,vowel));
}

`;
module.exports={createExpression,autoBlush,shader};
