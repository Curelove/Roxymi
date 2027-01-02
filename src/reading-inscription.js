"use strict";
const T=require("three");
// Two square, transparent sheets of ink. Neither canvas is mounted in the
// document. Only the deformed front of the central water mesh uses them.
const normal='"Microsoft YaHei UI","Microsoft Yahei",sans-serif';
const serif='"Source Han Serif SC","Noto Serif CJK SC","Songti SC","SimSun",serif';
function linesFor(text,width,n,measure){
 const rows=[];let row="";
 for(const ch of glyphs(String(text||"").replace(/\s+/g," ").trim())){
  if(row&&measure(row+ch)>width){
   if(rows.length+1===n){
    const a=glyphs(row.trimEnd());while(a.length&&measure(a.join("")+"…")>width)a.pop();
    return [...rows,a.join("")+"…"]
   }
   rows.push(row.trimEnd());row=""
  }
  if(ch!==" "||row)row+=ch
 }
 if(row)rows.push(row);return rows
}
function synopsisOf(a){
 return a.summary||[a.original!==a.title?a.original:"",a.studio,(a.tags||[]).slice(0,5).join(" · ")].filter(Boolean).join("  ")||"这个条目暂时没有简介。"
}
const noStart=/^[、，。？！：；…—·）》】」』”’％,.!?;:%)\]}]/u;
const noEnd=/^[（《【「『“‘(\[{]/u;
const latin=/^[\p{Script=Latin}\p{N}_]/u;
let graphemes,words;
function glyphs(source){
 if(!graphemes&&typeof Intl!=="undefined"&&Intl.Segmenter)graphemes=new Intl.Segmenter("zh",{granularity:"grapheme"});
 return graphemes?Array.from(graphemes.segment(source),s=>s.segment):Array.from(source)
}
// Two short lines on a curved surface. Try a modest size change before
// wrapping, then weigh actual line lengths and natural word boundaries.
function fitHeading(text,width,maxSize,measure,setSize){
 const source=String(text||"").replace(/\s+/gu," ").trim();
 setSize(maxSize);
 if(measure(source)<=width)return {size:maxSize,rows:source?[source]:[]};
 const units=glyphs(source);
 if(!words&&graphemes)words=new Intl.Segmenter("zh",{granularity:"word"});
 const breaks=new Set(words?Array.from(words.segment(source),s=>s.index):[]);
 let best;
 const min=Math.min(39,maxSize);
 for(let size=maxSize;;size=Math.max(min,size-2)){
  setSize(size);
  const length=measure(source),shrink=(maxSize-size)/maxSize;
  if(shrink<=.12&&length<=width)return {size,rows:[source]};
  if(length<=2.1*width){
   let offset=0;
   for(let i=1;i<units.length;i++){
    offset+=units[i-1].length;
    if(units[i]===" ")continue;
    const left=source.slice(0,offset).trimEnd(),right=source.slice(offset);
    const w=measure(left);if(w>width)break;
    const r=measure(right);if(r>width)continue;
    const space=units[i-1]===" ",a=units[i-(space?2:1)],b=units[i];
    // Respect closing marks and intact words before optimizing the
    // visual balance of the two lines. Sizes use the same font as paint.
    let penalty=0;
    if(noEnd.test(a)||noStart.test(b))penalty=4;
    else if(!space&&latin.test(a)&&latin.test(b))penalty=3;
    else if(!space&&!noEnd.test(b)&&!noStart.test(a)){
     penalty=/^[的了与和]$/u.test(a) ? .34 : breaks.has(offset) ? .50 : .78
    }
    const cost=penalty+Math.abs(w-r)/width*.48+shrink*1.38;
    if(!best||cost<best.cost)best={size,rows:[left,right],cost}
   }
  }
  if(size===min||(best&&best.cost<=shrink*1.38&&shrink>=.12))break
 }
 const size=best?.size||min;
 setSize(size);
 return {size,rows:best?.rows||linesFor(source,width,2,measure)}
}
function paragraphs(text,compact,measure){
 const width=compact?617:642,limit=compact?5:6,source=String(text||"").replace(/\s+/gu," ").trim();
 // Preserve complete combining sequences and emoji when moving a line break.
 const units=glyphs(source);
 const lines=[];
 for(let start=0;start<units.length;){
  let end=start+1,span=units[start];
  while(end<units.length&&measure(span+units[end])<=width)span+=units[end++];
  // Keep closing punctuation with the preceding character and avoid
  // cutting a Latin word or an episode number if it fits the next line.
  if(end<units.length){
   let k=end;
   while(k>start+1&&(noStart.test(units[k])||noEnd.test(units[k-1])))k--;
   const cut=k;
   while(k>start&&latin.test(units[k-1])&&latin.test(units[k]))k--;
   end=k>start+1&&!noEnd.test(units[k-1])?k:cut
  }
  // Inter-word spaces belong to exactly one page, even across a resize.
  while(units[end]===" ")end++;
  lines.push({start,end,text:units.slice(start,end).join("")});start=end
 }
 const total=Math.ceil(lines.length/limit),pages=[];
 for(let i=0,at=0;i<total;i++){
  const count=Math.ceil((lines.length-at)/(total-i));
  const group=lines.slice(at,at+count);
  pages.push({number:i+1,total,start:group[0].start,end:group.at(-1).end,
   text:group.map(l=>l.text).join(""),lines:group.map(l=>l.text.trimEnd())});
  at+=count
 }
 return pages
}
const summaryFont=compact=>"500 "+(compact?50:37)+"px "+normal;
function readPages(c,item,compact){
 c.font=summaryFont(compact);
 return paragraphs(synopsisOf(item),compact,l=>c.measureText(l).width)
}
function currentLeaf(pages,anchor=0){
 return pages.find(p=>p.end>anchor)||pages.at(-1)
}
function titleAndMeta(a){
 const eps=+a.total>0?"全 "+a.total+" 集":"";
 return [a.year,a.mediaFormat||a.animeType,eps,+a.publicScore>0?"★ "+Number(a.publicScore).toFixed(1):""].filter(Boolean).join("   ·   ")
}
function paintInk(c,s,compact=false){
 const size=c.canvas.width;
 c.setTransform(size/1000,0,0,size/1000,0,0);c.clearRect(0,0,1000,1000);
 c.textBaseline="middle";c.textAlign="center";c.lineCap="round";c.lineJoin="round";
 const set=(px,face=normal,weight=500)=>c.font=weight+" "+px+"px "+face;
 function print(txt,y,color="#f7ffff",w=710){
  c.save();c.shadowColor="#001738dc";c.shadowOffsetY=1.7;
  c.shadowBlur=6;c.fillStyle=color;c.fillText(txt,500,y,w);c.restore()
 }
 const measure=a=>c.measureText(a).width;
 function title(text,y,width,maxSize){
  const {size:fs,rows}=fitHeading(text,width,maxSize,measure,px=>set(px,serif,700));
  rows.forEach((r,i)=>print(r,y+(i-(rows.length-1)/2)*fs*1.19,"#fcffff",width))
 }
 const gold="#ffe5a2",mint="#bff5ff";
 function rule(y,n=112){
  c.lineWidth=2.1;c.strokeStyle="#a4faff94";c.beginPath();
  c.moveTo(500-n,y);c.lineTo(481,y);c.moveTo(519,y);c.lineTo(500+n,y);c.stroke();
  c.beginPath();c.moveTo(500,y-7);c.lineTo(507,y);c.lineTo(500,y+7);c.lineTo(493,y);c.closePath();
  c.fillStyle=gold;c.fill()
 }
 function ripple(y){
  c.save();c.translate(500,y);c.strokeStyle="#c5faff";c.lineWidth=5;
  c.beginPath();c.moveTo(-4,-76);c.bezierCurveTo(-16,-41,-36,-35,-36,-9);
  c.bezierCurveTo(-36,30,26,33,30,-4);c.bezierCurveTo(33,-27,10,-39,8,-54);c.stroke();
  c.beginPath();c.moveTo(-20,-13);c.quadraticCurveTo(-22,2,-8,4);c.stroke();
  c.lineWidth=3.5;
  for(const [r,hh,a,b] of [[66,14,-.68,3.92],[100,23,.22,3.31],[100,23,3.93,4.28]]){
   c.beginPath();c.ellipse(0,26,r,hh,0,a,b);c.stroke()
  }
  c.fillStyle=gold;for(const [x,z,r] of [[45,-46,5],[-37,-60,3.5],[56,-60,2]]){c.beginPath();c.arc(x,z,r,0,Math.PI*2);c.fill()}
  c.restore()
 }
 const a=s.item;
 const meta=compact&&a?titleAndMeta(a).replace(/   ·   /g," · "):a?titleAndMeta(a):"";
 if(!a){
  ripple(364);
  const idle=s.kind==="idle",busy=s.kind==="search";
  title(idle?"想找哪部动画？":busy?"正在查找":s.title||"暂时没有结果",512,720,idle?75:64);
  rule(595);
  set(compact?46:34,normal,500);
  const desc=linesFor(s.message||"输入番名，或按标签探索",595,3,measure);
  desc.forEach((row,i)=>print(row,658+i*(compact?52:46),mint,606));return
 }
 // A long description keeps both navigation targets available while
 // the result of a collection or source action replaces the counter.
 const paged=s.detail&&s.leaf?.total>1;
 if(paged&&s.message){
  const px=compact?38:31;
  set(px,normal,600);
  const note=linesFor(s.message,445,2,measure);
  note.forEach((txt,i)=>print(txt,166+(i-(note.length-1)/2)*px*1.09,"#ffecbc",445))
 }else{
  set(compact?42:32,normal,600);
  print(s.counter||"",170,"#e3faff",424)
 }
 if(s.detail){
  title(a.title,269,602,55);
  set(compact?41:32);print(meta,367,gold,675);
  rule(418);
  const leaf=s.leaf||readPages(c,a,compact)[0];
  c.font=summaryFont(compact);
  leaf?.lines.forEach((v,i)=>print(v,478+i*(compact?59:46),"#f1fbff",650));
  if(s.message&&!paged){
   set(compact?39:31,normal,600);print(s.message,803,"#ffecbc",483)
  }else if(leaf?.total>1){
   set(compact?41:32,normal,600);
   print((leaf.number>1?"‹ 上页":"‹ 封面")+"    "+leaf.number+" / "+leaf.total+"    "+(leaf.number===leaf.total?"封面 ›":"下页 ›"),803,mint,468)
  }
  return
 }
 if(s.image){
  const img=s.image,w=252,h=342,x=500-w/2,y=214;
  c.save();c.beginPath();c.roundRect(x,y,w,h,15);
  c.shadowColor="#011639";c.shadowBlur=32;c.shadowOffsetY=13;c.fillStyle="#112443";c.fill();
  c.shadowBlur=c.shadowOffsetY=0;c.strokeStyle="#a9efff9b";c.lineWidth=4;c.stroke();c.clip();
  const ratio=Math.max(w/img.width,h/img.height);
  c.drawImage(img,500-img.width*ratio/2,y+(h-img.height*ratio)*.37,img.width*ratio,img.height*ratio);
  c.restore();
 }else{
  ripple(348);
  set(31);print((a.tags||[]).slice(0,3).join("   ·   ")||a.studio||"Bangumi",488,mint,635);
 }
 title(a.title,640,673,compact?65:58);
 set(compact?41:35,normal,600);print(meta,752,gold,569);
 if(s.message){
  set(compact?40:30);print(s.message,812,"#e4fbff",439)
 }
}

function createInscription(){
 const pages=[0,1].map(()=>{
  const c=document.createElement("canvas");c.width=c.height=1024;
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;
  return {c:c.getContext("2d"),texture}
 });
 let index=0,phase=1,pending=null,sign=0,first=true,compact=false;
 function update(p,s){
  p.state=s;paintInk(p.c,s,compact);p.texture.needsUpdate=true
 }
 function begin(s){
  index=1-index;phase=first?1:0;first=false;
  update(pages[index],s);sign=s.direction||0
 }
 return {
  change(s){
   if(phase<1)pending=s;else begin(s)
  },
  tick(dt,u,profile,radius){
   // Change font metrics only across a size boundary. Both ink buffers
   // may still be visible during a ripple, including while resizing.
   if(compact!==(radius<197)){
    compact=radius<197;
    for(const p of pages)if(p.state)update(p,p.state)
   }
   phase=profile.reduced?1:Math.min(1,phase+dt/(pending?.kind==="search"||profile.level==="light" ? .16 : pending ? .245 : .41));
   if(pending&&phase>=1){const next=pending;pending=null;begin(next);if(profile.reduced)phase=1}
   u.movingDir.value=sign;u.ink.value=phase;
   u.previous.value=pages[1-index].texture;u.letter.value=pages[index].texture
  },
  get changing(){return !!pending||phase<1},
  clear(){
   first=true;phase=1;pending=null;
   for(const p of pages){
    p.state=null;p.c.setTransform(1,0,0,1,0,0);p.c.clearRect(0,0,1024,1024);p.texture.needsUpdate=true
   }
  },
  dispose(){pending=null;for(const p of pages)p.texture.dispose()}
 }
}
module.exports={createInscription,linesFor,fitHeading,titleAndMeta,paintInk,paragraphs,synopsisOf,readPages,currentLeaf};
