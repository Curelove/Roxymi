"use strict";
const T = require("three");

// The inner edge of each visible page, in the corresponding wing's frame.
// The boards and the paper have thickness. Pivoting at the block centre
// makes the two blocks cut through one another as soon as the book closes.
const inset=.001, page=.012, halfSeam=.00015, openAngle=.19;

function ribbon(){
 // The first stitch sits flush with the bottom of the right paper block.
 // Only the loose tail is exposed. A small twist and a V-cut keep the
 // bookmark readable edge-on, without a solid tab crossing the cover.
 const width=[-1,-.86,-.67,0,.67,.86,1],rows=8;
 const tint=[0x872834,0xef966b,0xb33135,0xdd503b,0xb83131,0xf4a471,0x882633].map(c=>new T.Color(c));
 const positions=[],colors=[],indices=[];
 for(let i=0;i<=rows;i++){
  const t=i/rows, twist=.43*t*t, curl=Math.sin(Math.PI*t);
  for(let j=0;j<width.length;j++){
   const u=width[j], x=u*.0078, k=i*width.length+j;
   positions.push(.043+.003*t*t+x*Math.cos(twist),
     -.109-.042*t+.006*t**6*(1-Math.abs(u)),
     .003+.002*curl-.003*t*t+x*Math.sin(twist));
   const c=tint[j], light=.66+.34*t+.21*curl;
   colors.push(c.r*light,c.g*light,c.b*light);
   if(i&&j)indices.push(k-width.length-1,k-1,k,k-width.length-1,k,k-width.length)
  }
 }
 const g=new T.BufferGeometry().setIndex(indices);
 g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
 g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
 const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 mat.forceSinglePass=true;
 const mesh=new T.Mesh(g,mat);
 mesh.name="FolioRibbon";
 return mesh
}

function spine(book,{blue,gold,vellum}){
 // Sweep a single closed cross-section around the moving gutter. Its
 // head and tail step out with the paper, lining and boards respectively.
 // Each strip has its own crease normals. Reuse the same buffers for the
 // full animation, including a reversal midway through a fold.
 const leather=blue.color, foil=gold.color, paper=vellum.color;
 const groove=leather.clone().multiplyScalar(.52);
 const top=[
  [0,.109,paper],[.022,.109,foil],[.022,.1145,foil],[.027,.1145,leather],
  [.027,.116,leather],[.0347,.116,leather],[.0354,.1153,leather],
  [.0354,.103,foil],[.036,.1024,foil],[.036,.1003,foil],[.0354,.0997,groove],
  [.0354,.0984,leather],[.0354,.079,foil],[.036,.0784,foil],[.036,.0768,foil],
  [.0354,.0762,groove],[.0354,.075,leather]
 ];
 const border=top.concat(top.map(([r,y],j)=>[r,-y,j?top[j-1][2]:groove]).reverse());
 const ends=T.ShapeUtils.triangulateShape(border.map(([r,y])=>new T.Vector2(r,y)),[]);
 const steps=16, verts=[],colors=[],indices=[];
 for(let j=0;j<border.length;j++){
  const next=(j+1)%border.length, c=border[j][2];
  for(let i=0;i<=steps;i++){
   const k=verts.length;
   verts.push([i,j],[i,next]);
   colors.push(c.r,c.g,c.b,c.r,c.g,c.b);
   // At full closure both hinge points and the wing edge lie on one
   // line. At those two corners use the opposite diagonal to keep the
   // headband triangles non-degenerate.
   if(j===0&&i===steps||j===border.length-2&&i===1)indices.push(k-2,k,k-1,k,k+1,k-1);
   else if(i)indices.push(k-2,k,k+1,k-2,k+1,k-1)
  }
 }
 for(const i of [0,steps]){
  const base=verts.length;
  border.forEach(([r,y,c],j)=>{verts.push([i,j]);colors.push(c.r,c.g,c.b)});
  for(const [a,b,c] of ends)indices.push(base+a,base+(i?b:c),base+(i?c:b))
 }
 const pos=new T.BufferAttribute(new Float32Array(verts.length*3),3).setUsage(T.DynamicDrawUsage);
 const geo=new T.BufferGeometry().setIndex(indices);
 geo.setAttribute("position",pos);
 geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
 // Fixed conservative bound also keeps ray hits correct after the fold.
 geo.boundingSphere=new T.Sphere(new T.Vector3(),.124);
 const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.57,metalness:.08}));
 mesh.name="FolioSpine";
 book.add(mesh);
 const sin=[],depth=[];
 return (angle,fold)=>{
  // Flatten the leather arc towards the closed pose. Both ends meet
  // their board edges exactly at every angle, including the underside.
  const edge=Math.cos(angle);
  for(let i=0;i<=steps;i++){
   const phi=angle*(2*i/steps-1);
   sin[i]=Math.sin(phi);
   depth[i]=edge+(Math.cos(phi)-edge)*(1-.52*fold)
  }
  for(let k=0;k<verts.length;k++){
   const [i,j]=verts[k], [r,y]=border[j];
   pos.setXYZ(k,halfSeam*(2*i/steps-1)+r*sin[i],y,page-r*depth[i])
  }
  pos.needsUpdate=true;
  geo.computeVertexNormals()
 }
}

function createBinding(book,wings,materials){
 const mark=ribbon();book.add(mark);
 const bend=spine(book,materials);
 // The printed planes are the fifth member of each stack built in folio().
 // Once the gap at the fore-edge is under 0.75 mm they are inside the
 // closed book. A grazing MSAA sample could otherwise flash through its
 // opposite spine. Keep the physical page blocks throughout.
 const print=wings.map(wing=>wing.children[4]).filter(panel=>panel?.visible);
 let previous=-1;
 function updateBinding(folding){
  const fold=folding<1e-6?0:folding>1-1e-6?1:folding;
  const angle=openAngle+(Math.PI/2-openAngle)*fold;
  const x=halfSeam+page*Math.sin(angle)-inset*Math.cos(angle);
  const z=page*(1-Math.cos(angle))-inset*Math.sin(angle);
  for(let i=0;i<2;i++){
   const side=i?1:-1;
   wings[i].rotation.y=-side*angle;
   wings[i].position.set(side*x,0,z)
  }
  mark.position.copy(wings[1].position);
  mark.quaternion.copy(wings[1].quaternion);
  if(fold!==previous){
   for(const panel of print)panel.visible=fold<.999;
   bend(angle,fold);previous=fold
  }
 }
 updateBinding(0);
 return updateBinding
}
module.exports={createBinding};
