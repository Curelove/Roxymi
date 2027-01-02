"use strict";

// F08: when seen almost edge-on, a single pixel of the folded back seam
// spans most of this 16-texel-wide island. The adjacent island is white.
// Sample only the middle of the brown strip. Keep the painted hem below it,
// the vertical shading, surface positions and skin completely unchanged.
function insetMantleEdge(root){
 const g=root?.getObjectByName("Atlas_Body")?.geometry;
 const uv=g?.attributes.uv,p=g?.attributes.position;
 if(!uv||uv.count!==19156||p?.count!==uv.count||g.index?.count!==26294*3)return false;
 const strip=[];
 for(let i=0;i<uv.count;i++){
  const u=4096*uv.getX(i),v=4096*uv.getY(i);
  if(u<1727||u>1744||v<382||v>454)continue;
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  if(x<.046||x>.056||y<1.20||y>1.275||z<-.126||z>-.098)return false;
  strip.push(i)
 }
 const middle=1735/4096;
 if(strip.length!==12||strip.every(i=>Math.abs(uv.getX(i)-middle)<2/4096))return false;
 for(const i of strip)uv.setX(i,middle+.12*(uv.getX(i)-middle));
 uv.needsUpdate=true;
 return true
}
module.exports={insetMantleEdge};
