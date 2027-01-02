"use strict";
const T=require('three');
const PI=Math.PI,clamp=x=>Math.min(1,Math.max(0,x)),ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const pageW=.77,pageH=1;
function wrap(c,text,max) {
 const lines=[];
 for(const para of String(text||"").trim().split(/\r?\n/)){
  let line="";
  for(const ch of Array.from(para)){
   if(line&&c.measureText(line+ch).width>max){lines.push(line);line=""}
   line+=ch
  }
  lines.push(line)
 }
 return lines
}
const color={ink:"#2d2941",warm:"#97552f",dim:"#685b54",line:"#c7a87a",paper:"#fff8e6"};
function describe(item){
 const a=item;
 const text=[a.year,a.season,a.mediaFormat,a.animeType].filter(Boolean).join("　");
 return [
  ["观看状态",a.status],["进度",(a.progress||0)+" / "+(a.total||"待定")+" 集"],
  ["我的评分",a.score?a.score+" 分":"未评分"],["大众评分",a.publicScore?a.publicScore+" 分":"暂无"],
  ["首播",a.airDate||text],["制作",a.studio],["监督",a.director],["题材",a.tags?.join("、")]
 ].filter(pair=>pair[1])
}
function sections(a,text){
 const pages=[{heading:"作品档案",kind:"cover"},{heading:"观看记录",kind:"record",rows:describe(a)}];
 let body=(text||"").replace(/^\uFEFF?---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\n|$)/,"").replace(/<!--[\s\S]*?-->/g,"").replace(/\!\[\[[^\]]+\]\]/g,"").replace(/!?\[([^\]]*)\]\([^)]*\)/g,"$1").replace(/https?:\/\/\S+/g,"");
 body=body.split(/\r?\n/).map(t=>t.trim()).filter(t=>t&&!/^(?:\||---|\*\*已观看集数|#*\s*观片手札|\[!|>\s*\[!|\x60\x60\x60)/.test(t))
 .map(t=>t.replace(/^[#>]+\s*/,'').replace(/[*_\x60]/g,"").replace(/\[\[(.*?)\]\]/g,'$1')).filter(t=>t&&t!==a.title&&!/^[a-zA-Z]:[\\/]/.test(t)).join("\n");
 const notes=(a.reviews||[]).filter(r=>r.text).map(r=>String(r.text).trim()).filter(Boolean);
 for(const n of notes)body=body.replace(n,"");
 const blocks=[];
 if(a.synopsis&&!body.includes(a.synopsis))blocks.push(["剧情简介",a.synopsis]);
 if(body.trim())blocks.push(["笔记正文",body.trim()]);
 for(const note of notes)blocks.push(["观片手札",note]);
 if(!blocks.length)blocks.push(["观片手札","这部作品还没有留下文字记录。"]);
 return {pages,blocks}
}
function createReader(art,dispose,wake,reduced){
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(28,1,.01,16);
 const book=new T.Group(),left=new T.Group(),right=new T.Group(),ray=new T.Raycaster();
 book.add(left,right);scene.add(book);
 const plane=new T.PlaneGeometry(),box=new T.BoxGeometry();
 function mat(color,opts){return new T.MeshBasicMaterial({color,...opts})}
 const skin=mat(0x344664),foil=mat(0xcc9950),pages=mat(0xe4cba3);
 function add(parent,geom,material,x,y,z,w,h,d){
  const m=new T.Mesh(geom,material);m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m
 }
 const screen=add(scene,plane,mat(0x101628,{transparent:true,opacity:0,depthWrite:false}),0,0,-3,45,30,1);
 screen.renderOrder=-10;
 const paper=()=>art(1232,1600,()=>{});
 const maps=Array.from({length:5},paper);
 const pageSurfaces=[];
 for(const [i,side] of [left,right].entries()){
  const sign=i?1:-1;
  for(const [z,w,h,d,m] of [[-.062,.803,1.054,.014,skin],[-.051,.795,1.04,.008,foil],[-.028,.778,1.009,.043,pages]]){
   add(side,box,m,sign*w*.5,0,z,w,h,d)
  }
  const surface=add(side,plane,mat(0xffffff,{map:maps[i]}),sign*pageW*.5,0,0,pageW,pageH,1);
  pageSurfaces.push(surface);
  for(let k=0;k<4;k++)add(side,box,foil,sign*.779,.445-k*.296,-.03,.003,.012,.044)
 }
 const cover=add(left,plane,mat(0xffffff,{map:maps[4]}),-.4,0,-.071,.791,1.04,1);cover.rotation.y=PI;
 add(book,box,skin,0,0,-.033,.04,1.05,.067);
 const sheet=new T.PlaneGeometry(pageW,pageH,28,1);sheet.translate(pageW*.5,0,0);
 const flip=new T.Group();book.add(flip);
 const first=add(flip,sheet,mat(0xffffff,{map:maps[2]}),0,0,0,1,1,1);
 const back=sheet.clone();for(let i=0;i<back.attributes.uv.count;i++)back.attributes.uv.setX(i,1-back.attributes.uv.getX(i));
 const second=add(flip,back,mat(0xffffff,{map:maps[3],side:T.BackSide}),0,0,0,1,1,1);
 const serif='"Source Han Serif SC","SimSun",serif',sans='"Microsoft YaHei",sans-serif';
 let source=null,closing=false;
 let bookItem,content=[],index=0,pending=0,open=0,progress=0,direction=0,onInfo=null,serial=0,coverImage=null,single=false,visible=false;
 const state=()=>({index,total:content.length,single,description:content.slice(index,index+(single?1:2)).map(p=>[p.heading,...(p.lines||[]),...(p.rows||[]).map(r=>r.join(" "))].join("\n")).join("\n")});
 function draw(map,idx){
  const c=map.image.getContext('2d'),a=bookItem,p=content[idx]||{heading:"",lines:[]};
  const W=1232,H=1600;
  c.textAlign="left";c.fillStyle=color.paper;c.fillRect(0,0,W,H);
  const g=c.createLinearGradient(idx%2===0?W:0,0,idx%2===0?0:W,0);
  g.addColorStop(0,"#56391a50");g.addColorStop(.034,"#b780482e");g.addColorStop(.17,"#d2a16209");g.addColorStop(.86,"#fff6dd04");g.addColorStop(1,"#c9a56e23");
  c.fillStyle=g;c.fillRect(0,0,W,H);
  function rule(y,x=103,w=1026){c.fillStyle=color.line;c.fillRect(x,y,w,2)}
  function text(t,x,y,size,col=color.ink,weight=500,font=sans,max=1026){
   c.font=weight+" "+size+"px "+font;c.fillStyle=col;c.fillText(String(t),x,y,max)
  }
  if(idx<0){
   const img=coverImage||source?.img;
   if(img?.width){
    const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
    const k=Math.max(W/iw,H/ih);
    c.drawImage(img,(W-iw*k)/2,(H-ih*k)/2,iw*k,ih*k);
    const g=c.createLinearGradient(0,0,W,0);
    g.addColorStop(0,"#14111a99");g.addColorStop(.046,"#f5d7b33b");g.addColorStop(.24,"#fff5d300");
    c.fillStyle=g;c.fillRect(0,0,W,H);c.strokeStyle="#ffedba99";c.lineWidth=7;c.strokeRect(5,5,W-10,H-10);
    map.needsUpdate=true;wake();return
   }
   c.fillStyle="#263953";c.fillRect(0,0,W,H);c.strokeStyle="#dfbe84";c.lineWidth=6;c.strokeRect(58,58,W-116,H-116);
   c.textAlign="center";text(a.title,W/2,765,69,"#ffe9bf",700,serif,1050);text("星 穹 档 案 馆",616,1430,35,"#dfbe84");
  }else{
   if(idx>=content.length){
    c.textAlign="center";
    rule(684,400,432);rule(916,400,432);
    text("✦",616,787,60,color.warm,400,serif);
    text("星穹档案馆",616,866,39,color.dim,500,serif);
    map.needsUpdate=true;wake();return
   }
   text(p.heading||"藏书",106,116,41,color.warm,700,serif);c.textAlign="right";text(a.title,W-103,116,31,color.dim,500,sans,735);rule(160);
   if(p.kind==="cover"){
    c.textAlign="center";
    if(coverImage){
     const f=Math.min(851/coverImage.width,889/coverImage.height),w=coverImage.width*f,h=coverImage.height*f;
     c.save();c.shadowColor="#49332242";c.shadowBlur=33;c.shadowOffsetY=15;c.drawImage(coverImage,616-w/2,665-h/2,w,h);c.restore();
     c.strokeStyle=color.line;c.lineWidth=3;c.strokeRect(603-w/2,652-h/2,w+26,h+26)
    }else{
     c.strokeStyle=color.line;c.lineWidth=3;c.strokeRect(325,260,582,796);
     text(a.year||"✧",616,693,92,color.warm,600,serif)
    }
    c.font="700 63px "+serif;
    const title=wrap(c,a.title,997);
    title.slice(0,3).forEach((line,i)=>text(line,616,1221+i*78,63,color.ink,700,serif));
    if(a.original&&a.original!==a.title&&title.length<3)text(a.original,616,1409,37,color.dim)
   }else if(p.kind==="record"){
    c.textAlign="left";let y=292;
    for(const [key,val] of p.rows){
     text(key,108,y,39,color.dim,500,sans,225);
     text(val,395,y,48,key.includes("评分")?color.warm:color.ink,600,serif,724);rule(y+53);y+=142
    }
    if(a.total){c.fillStyle="#e5d7bc";c.fillRect(107,1411,1018,11);c.fillStyle="#a9753a";c.fillRect(107,1411,1018*clamp(a.progress/a.total),11)}
   }else{
    c.textAlign="left";(p.lines||[]).forEach((line,i)=>text(line,110,264+78*i,46,color.ink,500,sans,1006))
   }
   rule(1475);c.textAlign="center";text("—   "+(idx+1)+"   —",616,1546,36,color.warm,500,serif)
  }
  map.needsUpdate=true;wake()
 }
 function paint(){
  draw(maps[0],index);draw(maps[1],index+1);draw(maps[4],-1);onInfo?.(state())
 }
 function read(a,callback,origin=null){
  source=origin;closing=false;
  const id=++serial;bookItem=a;index=0;open=0;direction=0;visible=true;onInfo=callback;
  coverImage?.close?.();coverImage=null;
  content=sections(a,"").pages;
  content.push({heading:"笔记",lines:["正在读取…"]});paint();
  (async()=>{
   let raw="",problem=false;
   try{raw=await a.readText?.()||""}catch(_){problem=true}
   if(id!==serial)return;
   const src=sections(a,raw),ctx=maps[0].image.getContext("2d");
   ctx.font="500 46px "+sans;
   if(problem)src.blocks.push(["读取失败","笔记暂时无法读取，请合上书再试。"]);
   content=src.pages;
   for(const [heading,body] of src.blocks){
    const lines=wrap(ctx,body,1002);
    for(let k=0;k<lines.length;k+=15)content.push({heading,lines:lines.slice(k,k+15)})
   }
   direction=0;index=Math.min(index,content.length-1);paint()
  })();
  if(a.cover)(async()=>{
   try{
    let img;
    if(a.coverBytes)img=await createImageBitmap(new Blob([await a.coverBytes()]));
    else{img=new Image();img.crossOrigin="anonymous";img.src=a.cover;await img.decode()}
    if(id!==serial){img.close?.();return}
    coverImage=img;if(!direction)paint()
   }catch(_){}
  })()
 }
 function turn(sign){
  if(!visible||closing||direction!==0||!bookItem)return;
  pending=index+(single?1:2)*sign;if(pending<0||pending>=content.length)return;
  if(reduced||single){index=pending;paint();return}
  direction=sign;progress=0;
  const low=Math.min(index,pending);
  draw(maps[0],low);draw(maps[1],low+3);draw(maps[2],low+1);draw(maps[3],low+2);wake()
 }
 function hit(x,y,canvas){
  const rect=canvas.getBoundingClientRect();
  ray.setFromCamera(new T.Vector2((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2),cam);
  const p=ray.intersectObjects(single?[pageSurfaces[0]]:pageSurfaces,false)[0];if(!p)return;
  turn(single?(p.uv.x>.5?1:-1):p.object===pageSurfaces[0]?-1:1)
 }
 function render(gl,dt,w,h){
  if(!visible)return;
  const narrow=w<766||w/h<1.02;
  if(single!==narrow){single=narrow;direction=0;if(!single)index-=index%2;paint()}
  open=reduced?(closing?0:1):clamp(open+(closing?-dt*1.93:dt*1.19));
  if(!open&&closing){clear();return}
  const t=ease(open),lift=ease(open/.75);
  screen.material.opacity=.54*t;
  const span=Math.max(1.12/(1-Math.min(.53,150/h)),(single?.9:1.79)*h/w);
  cam.aspect=w/h;cam.position.set(0,0,span/(2*Math.tan(cam.fov*PI/360)));cam.updateProjectionMatrix();
  const scale=source?Math.min(.99,source.height*span/1.054):.045;
  const u=scale+(1-scale)*lift;
  const x=source?(source.x-.5)*span*cam.aspect-(single?-.39:.40)*scale:-.35;
  const y=source?(.5-source.y)*span:0;
  book.position.set(x*(1-lift)+(single?.39:0)*lift,y*(1-lift)+.046*Math.sin(lift*PI),0);
  book.rotation.set(-.03*t,.14*(1-lift),.052*(1-lift));
  book.scale.set(u*(1-.084*(1-lift)),u,u);
  const unfold=ease((open-(source?.24:.09))/(source?.76:.91));
  left.rotation.y=single?.048:(1-unfold)*(PI-.02)+.048*unfold;right.rotation.y=-.048;
  right.visible=!single;
  if(single){
   cover.rotation.y=0;cover.position.z=.008;cover.material.transparent=true;cover.material.opacity=1-ease((open-.37)/.48);
   cover.visible=!!source&&cover.material.opacity>.002
  }else{
   cover.position.z=-.071;cover.rotation.y=PI;cover.material.opacity=1;cover.material.transparent=false;cover.visible=true
  }
  if(direction){
   progress=reduced?1:Math.min(1,progress+dt*1.73);
   const f=ease(direction>0?progress:1-progress);
   flip.rotation.y=-.056-(PI-.112)*f;flip.position.z=.008;
   for(const geom of [sheet,back]){
    const p=geom.attributes.position;
    for(let i=0;i<p.count;i++){const u=p.getX(i)/pageW;p.setZ(i,Math.sin(PI*f)*Math.sin(u*PI)*.099)}
    p.needsUpdate=true
   }
   if(progress>=1){index=pending;direction=0;paint()}
  }
  flip.visible=!!direction;
  gl.clearDepth();gl.autoClear=false;gl.render(scene,cam);gl.autoClear=true
 }
 function clear(){++serial;visible=false;closing=false;source=null;coverImage?.close?.();coverImage=null;bookItem=null;content=[];onInfo=null;wake()}
 function hide(){
  if(!visible)return;
  if(reduced||!source){clear();return}
  ++serial;onInfo=null;closing=true;wake()
 }
 return {read,turn,render,hit,hide,reduceMotion(v){reduced=v},get active(){return visible&&!closing},get moving(){return visible&&(closing||direction!==0||open<1)},close(){clear();dispose(scene)}}
}
module.exports={createReader,sections,describe};
