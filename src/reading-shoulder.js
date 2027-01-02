"use strict";
const T=require("three");

// The collar turns over near the back seam. The forward tips run under
// the collar at each shoulder; the cream binding must not continue across
// the front cape to the buckles. Inner and outer patterns in F08 bind mm.
const pattern=[
 [102,1384, 52, 105,1380, 53],
 [108,1387, 42, 112,1382, 45],
 [113,1389, 31, 119,1380, 35],
 [116,1391, 20, 124,1383, 24],
 [117,1393,  8, 130,1383, 11],
 [117,1392, -6, 139,1384, -3],
 [115,1390,-18, 153,1382,-16],
 [112,1387,-33, 163,1376,-33],
 [109,1380,-53, 168,1364,-55],
 [101,1376,-72, 139,1353,-78],
 [ 82,1374,-86,  97,1344,-95],
 [ 48,1373,-101, 52,1340,-111],
 [  0,1371,-106,  0,1338,-114]
];
// Cross section. The last three stops fold underneath the roll.
const hems=[
 [0,0,0xaa825e],[.13,0,0xb18b68],[.40,0,0xb58d6a],
 [.49,0,0x987354],[.51,0,0x604434],[.536,0,0x4a362b],
 [.547,0,0xe7ddc6],[.61,0,0xf8eedc],[.865,0,0xf5ead4],[.925,0,0xe9dbbf],
 [.939,0,0x403126],[.99,0,0x392921],[1,0.5,0x332620],
 [.96,3.2,0x31241d],[.50,4,0x553a27],[0,5,0x694934]
];

function curves(offset){
 const points=pattern.map(row=>new T.Vector3(...row.slice(offset,offset+3)));
 const back=points.slice(0,-1).reverse().map(p=>new T.Vector3(-p.x,p.y,p.z));
 return new T.CatmullRomCurve3([...points,...back])
}

// Samples of upper arm influence from the matching shoulder triangles at
// 1/4, 1/2, 3/4 and the hem (units of 1/10000). Both sides are baked
// independently, since F08 is asymmetric. Absent rows follow the chest.
const armSamples={
 7:[0,1,0,0],8:[1,1,1,0],9:[1,1,1,1],
 10:[1,1,1,1],11:[1,1,1,8],12:[2,2,2,19],
 13:[2,2,3,30],14:[2,2,16,44],15:[2,3,31,61],
 16:[2,3,45,80],17:[2,3,61,100],18:[3,32,77,122],
 19:[2,43,94,151],20:[1,53,112,203],21:[15,69,133,272],
 22:[21,87,189,349],23:[25,99,248,426],24:[34,108,300,532],
 25:[42,127,342,624],26:[52,151,377,712],27:[57,169,421,791],
 28:[52,185,465,870],29:[47,201,515,966],30:[50,214,560,1056],
 31:[56,215,578,1101],32:[56,211,547,1069],33:[51,167,436,899],
 34:[0,127,316,625],35:[0,111,140,370],36:[0,7,43,185],
 37:[0,4,6,58],38:[0,0,0,8],58:[0,0,0,1],
 59:[0,0,14,34],60:[0,5,125,162],61:[0,20,237,424],
 62:[16,111,334,651],63:[21,152,477,919],64:[20,153,570,1056],
 65:[21,167,570,1101],66:[45,162,566,1050],67:[35,180,519,973],
 68:[30,170,473,874],69:[36,154,437,796],70:[32,142,394,703],
 71:[29,130,339,615],72:[25,110,283,529],73:[26,86,236,439],
 74:[23,69,188,341],75:[17,58,141,258],76:[0,47,99,201],
 77:[0,36,69,157],78:[0,28,56,116],79:[0,19,44,81],
 80:[0,0,32,54],81:[0,0,22,41],82:[0,0,19,32],
 83:[0,0,16,28],84:[0,0,14,25],85:[0,0,13,21],
 86:[0,0,12,15],87:[0,0,10,9],88:[0,0,4,6],
 89:[0,0,2,5],90:[0,0,0,3],91:[0,0,0,1]
};
function fitShoulderCollar(root){
 if(!root?.getObjectByName||root.getObjectByName("F08_ShoulderCollar"))return null;
 const body=root.getObjectByName("Atlas_Body"),g=body?.geometry;
 const p=g?.attributes.position;
 if(!body?.isSkinnedMesh||!body.skeleton||!body.material||!body.parent||p?.count!==19156||g.index?.count!==78882||
    g.attributes.skinWeight?.count!==p.count||g.attributes.skinIndex?.count!==p.count||
    Math.abs(p.getX(10595)+.1432414)>.00001||Math.abs(p.getZ(12983)+.0422283)>.00001||
    root.getObjectByName("Atlas_Weave")?.geometry?.attributes.position?.count!==8888||
    root.getObjectByName("Atlas_Detail")?.geometry?.attributes.position?.count!==1810||
    root.getObjectByName("Atlas_Facings")?.geometry?.attributes.position?.count!==564)return null;
 for(let t=12382*3;t<18174*3;t++)if(g.index.getX(t)<8381||g.index.getX(t)>12983)return null;
 const [chest,left,right]=["upperChest","upper_armL","upper_armR"].map(name=>body.skeleton.bones.indexOf(root.getObjectByName(name)));
 if(Math.min(chest,left,right)<0)return null;
 const start=curves(0),roll=curves(3),width=hems.length,count=(pattern.length-1)*8;
 const shade=new T.Color(0xbb9371),lining=new T.Color(0x503524);
 const positions=[],colors=[],joints=[],weights=[],indices=[],color=new T.Color();
 for(let i=0;i<=count;i++){
  const t=i/count,a=start.getPoint(t).multiplyScalar(.001),b=roll.getPoint(t).multiplyScalar(.001);
  const arch=Math.min(1,a.distanceTo(b)/.035);
  const arm=armSamples[i];
  const back=T.MathUtils.smoothstep(-b.z,.062,.108);
  // Roll the piping into the seam before the shoulder turns forward.
  // Narrow the cream and its dark edge together to avoid a blunt cut.
  const narrow=.26*back+.78*T.MathUtils.smoothstep(b.z,-.102,-.065);
  // Tuck each end behind the shoulder, keeping the central band and front seam in place.
  const fold=T.MathUtils.smoothstep(b.z,-.098,-.058)*(1-T.MathUtils.smoothstep(b.z,-.046,-.013));
  const fade=T.MathUtils.smoothstep(b.z,-.114,-.108);
  for(let j=0;j<width;j++){
   const [v,inset,tint]=hems[j];
   const s=v+narrow*(1-v)*T.MathUtils.smoothstep(v,0,.5);
   const pos=a.clone().lerp(b,s);
   pos.y+=.001*arch*(2.2*Math.sin(Math.PI*s)-inset);
   const tuck=fold*T.MathUtils.smoothstep(s,.1,.96);
   pos.y-=.011*tuck+.039*T.MathUtils.smoothstep(b.z,-.084,-.032);
   pos.x-=Math.sign(b.x)*.0104*tuck;
   // Ease the loose return into the stitching line. The back band
   // remains above the mantle, but its end now turns underneath it.
   const returnAt=T.MathUtils.smoothstep(Math.abs(b.x),.038,.108)*(1-T.MathUtils.smoothstep(b.z,-.057,-.023));
   const foot=T.MathUtils.smoothstep(-b.z,.024,.062)*(1-T.MathUtils.smoothstep(s,.02,.82));
   pos.y-=.008*returnAt*(1-s)+.016*foot;
   // The inner seam rises into the rear lining just inside the
   // binding. Fade this lift before the outer patterned edge.
   const shoulder=T.MathUtils.smoothstep(-b.z,.082,.105)*(1-T.MathUtils.smoothstep(-b.z,.105,.114));
   const anchor=shoulder*(1-s);
   pos.y+=.022*anchor;
   pos.z+=.018*returnAt+.0022*back-.003*anchor;
   positions.push(pos.x,pos.y,pos.z);
   const blend=Math.max(fade,T.MathUtils.smoothstep(b.z,-.113,-.100)*(1-T.MathUtils.smoothstep(v,.455,.545)));
   color.setHex(tint).lerp(shade, blend).multiplyScalar(1-back*(.04+.19*T.MathUtils.smoothstep(v,.13,.54)));
   const inner=T.MathUtils.smoothstep(pos.z,-.059,-.025)*(1-T.MathUtils.smoothstep(Math.abs(pos.x),.118,.131));
   const inside=T.MathUtils.smoothstep(-b.z,.036,.068)*(1-T.MathUtils.smoothstep(Math.abs(pos.x),.098,.113))*(1-T.MathUtils.smoothstep(s,.14,.42));
   color.lerp(lining,Math.max(inner,inside));
   colors.push(color.r,color.g,color.b);
   const k=Math.min(3,Math.floor(s*4));
   const u=arm?T.MathUtils.lerp(k?arm[k-1]:0,arm[k],s*4-k)/10000:0;
   joints.push(chest,b.x>=0?left:right,0,0);weights.push(1-u,u,0,0);
   if(i<count){
    const x=i*width+j,y=i*width+(j+1)%width;
    indices.push(x,y,x+width,y,y+width,x+width)
   }
  }
 }
 // Close both tips inside the original lapels.
 for(const base of [0,count*width]){
  for(let j=1;j<width-1;j++)indices.push(base,base+j+(base?0:1),base+j+(base?1:0))
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
 geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
 geo.setIndex(indices);geo.computeVertexNormals();
 const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false});
 mat.onBeforeCompile=body.material.onBeforeCompile;
 mat.customProgramCacheKey=()=>"fabric-shoulder-v1";
 const piece=new T.SkinnedMesh(geo,mat);
 piece.name="F08_ShoulderCollar";piece.frustumCulled=false;
 piece.position.copy(body.position);piece.quaternion.copy(body.quaternion);piece.scale.copy(body.scale);
 piece.bindMode=body.bindMode;piece.bind(body.skeleton,body.bindMatrix);
 body.parent.add(piece);
 return piece
}
// F08 has separate bindings on the two front panels. They end at
// different cross sections just before the existing back seam. Fit their
// last rings (mm, in bind space) to the same roll without welding UV seams.
// Facings use three coincident vertices per corner at each capped end.
const bindingTips=[
 [384,[[119.5,1413,-34.6],[124.25,1398.6,-34.4],[117,1393.2,-31.7],[110.9,1407,-32.1]]],
 [552,[[-119.5,1413,-34.6],[-110.9,1404,-32.1],[-118.7,1393.2,-32.1],[-124.25,1398.4,-34.4]]]
];
function fitCollars(root){
 const piece=fitShoulderCollar(root);
 if(!piece)return null;
 const body=root.getObjectByName("Atlas_Body").geometry.attributes.position;
 const facing=root.getObjectByName("Atlas_Facings").geometry.attributes.position;
 // The added shoulder can also work without this optional in-place fit.
 if(Math.abs(body.getY(11586)-1.4234)>.0001||Math.abs(body.getZ(16962)+.0650)>.0001||
    Math.abs(facing.getX(384)-.1185)>.0001||Math.abs(facing.getX(552)+.1168)>.0001||
    Math.abs(facing.getY(548)-1.4109)>.0001)return piece;
 for(const [start,points] of bindingTips){
  for(let j=0;j<points.length;j++){
   const [x,y,z]=points[j];
   for(let i=start+3*j;i<start+3*j+3;i++){
    if(Math.abs(facing.getX(i)-x*.001)>.004||Math.abs(facing.getY(i)-y*.001)>.007||
       Math.abs(facing.getZ(i)-z*.001)>.002)return piece
   }
  }
 }
 // The backing and lining are independent, asymmetrical pieces. Lower only
 // their high side corners. The shirt points and centre back keep their height.
 function tuck(start,end,limit){
  for(let i=start;i<=end;i++){
   const y=body.getY(i);
   if(y<=limit||body.getZ(i)>=.022)continue;
   const side=T.MathUtils.smoothstep(Math.abs(body.getX(i)),.041,.072);
   const rear=T.MathUtils.smoothstep(-body.getZ(i),-.022,.013);
   body.setY(i,y-.68*(y-limit)*(side*rear))
  }
 }
 tuck(8381,10595,1.390);
 tuck(10596,12983,1.398);
 tuck(16668,17325,1.396);
 for(const [start,points] of bindingTips){
  for(let j=0;j<points.length;j++){
   const [x,y,z]=points[j];
   for(let i=start+3*j;i<start+3*j+3;i++)facing.setXYZ(i,x*.001,y*.001,z*.001)
  }
 }
 // Carry the taper through the previous two rings on the steeper side.
 for(let i=548;i<=551;i++)facing.setY(i,1.4058);
 for(let i=532;i<=535;i++)facing.setY(i,1.410);
 body.needsUpdate=facing.needsUpdate=true;
 return piece
}
module.exports={fitShoulderCollar,fitCollars};
