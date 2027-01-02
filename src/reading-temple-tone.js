"use strict";

// The outward turn above the ear crosses from the painted fringe to the
// swept nape. Give both materials one broad, soft-light plane in bind
// space. Keep a portion of each strand's brush strokes and normal response.
const templeTone=String.raw`
vec3 joinTempleLight(vec3 ink,vec3 p,vec3 n,float dusk){
 float front=p.z+mix(.042,.005,smoothstep(1.472,1.509,p.y));
 float side=smoothstep(.098,.121,abs(p.x));
 float region=side*smoothstep(1.454,1.486,p.y)*(1.-smoothstep(1.539,1.575,p.y));
 region*=1.-smoothstep(.010,.040,abs(front));
 // Release the last swept-back tip and keep its narrow contour shadow.
 region*=1.-.57*smoothstep(.140,.159,abs(p.x));
 float crown=smoothstep(1.482,1.536,p.y-.15*p.z);
 float arc=p.y-1.485-.56*(p.z+.034);
 float shine=1.-smoothstep(.002,.024,abs(arc));
 float key=smoothstep(.18,.87,dot(n,normalize(vec3(-.26,.20,1.))));
 vec3 tint=mix(vec3(.113,.136,.301),vec3(.088,.101,.238),crown);
 tint+=vec3(.032,.042,.077)*shine;
 tint*=.94+.106*key;
 tint=mix(tint,tint*vec3(.78,.81,1.074)+vec3(.007,.005,.014)+vec3(.021,.014,.007)*max(-n.x,0.),.86*dusk);
 float grain=.66-.24*smoothstep(.205,.320,ink.g);
 return mix(ink,tint,region*grain);
}
`;
module.exports={templeTone};
