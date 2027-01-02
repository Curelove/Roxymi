"use strict";
const {createReadingOnline}=require("./reading-online.js");
const {layout}=require("./reading-orb.js");
const {titleAndMeta,readPages,currentLeaf,synopsisOf}=require("./reading-inscription.js");
const css=require("./reading-mirror-style.js");
const limit=10;
function parseQuery(value,category=""){
 const parts=String(value||"").trim().replace(/＃/g,"#").split(/\s+/);
 const tags=parts.filter(s=>s.startsWith("#")&&s.length>1);
 if(tags.length>1)return {error:"每次可以按一个标签筛选。"};
 const tag=tags.length?tags[0].slice(1):category;
 const query=parts.filter(s=>!s.startsWith("#")).join(" ");
 if(parts.includes("#"))return {error:"请在 # 后填写标签。"};
 if(!tag&&!query)return {error:"请输入番名，或选择一个标签。"};
 if(tag.length>40||query.length>140)return {error:"关键词太长，请缩短一些再试。"};
 return {query,tag}
}
function screenTitle(state){
 if(!state?.item)return [state?.title,state?.message].filter(Boolean).join("，");
 const {counter,item,detail,message}=state;
 const part=state.leaf;
 const hint=part?.total>1?"简介第 "+part.number+" / "+part.total+" 页，用上下方向键翻页":"";
 return [counter,item.title,titleAndMeta(item),detail&&hint,detail&&(part?.text||item.summary),message].filter(Boolean).join("，")
}
function mountMirror({root,shelf,top,trigger,plugin,signal,el,btn,icon,stage,locate,refreshLibrary,motion,client}){
 const net=client||createReadingOnline(plugin);
 const scene=()=>stage();
 el(root,"style",null,css);
 shelf.classList.add("orr-mirror");shelf.setAttribute("aria-label","水镜搜番");shelf.setAttribute("data-orr-panel","");
 trigger.setAttribute("aria-expanded","false");
 const form=el(shelf,"form","orr-current");form.setAttribute("role","search");
 const line=el(form,"div","orr-wave-input");icon(line,"search");
 const query=el(line,"input");query.type="search";query.autocomplete="off";query.spellcheck=false;
 query.placeholder="搜番名或 #标签";query.maxLength=184;query.setAttribute("aria-label","在线搜索动画");
 function select(name,options){
  const picker=el(line,"select");picker.setAttribute("aria-label",name);picker.title=name;
  for(const [id,label] of options)el(picker,"option",null,label).value=id;
  return picker
 }
 const categories=["奇幻","冒险","日常","科幻","恋爱","治愈","音乐","悬疑","运动","搞笑","校园","战斗","剧情"];
 const tag=select("筛选标签",[["","全题材"],...categories.map(t=>[t,t])]);
 const sort=select("排序方式",[["match","综合"],["heat","热度"],["score","评分"],["rank","排名"]]);
 const search=btn(line,"onlineSearch","搜索",null,()=>{});search.type="submit";
 const actions=el(form,"div","orr-wave-acts"),helper=el(actions,"span","orr-wave-hint","在 Bangumi 搜索动画　·　输入或选择标签后搜索");
 const info=btn(actions,"onlineInfo","看简介","detail",()=>switchFace());
 const source=btn(actions,"onlineSource","查看原站","wide",()=>openSource());
 const collect=btn(actions,"onlineCollect","收录为想看",null,()=>save());
 const prev=btn(shelf,"onlinePrev","上一部在线结果","prev",()=>move(-1),true);
 const next=btn(shelf,"onlineNext","下一部在线结果","next",()=>move(1),true);
 const status=el(shelf,"div","orr-wave-reader");status.setAttribute("role","status");status.setAttribute("aria-atomic","true");
 const flat=el(shelf,"div","orr-online-plain");flat.hidden=true;
 const fallbackCover=el(flat,"img"),flatTitle=el(flat,"strong"),flatMeta=el(flat,"p"),flatMessage=el(flat,"p");
 fallbackCover.alt="";fallbackCover.hidden=true;
 let alive=true,online=false,plain=false,vis=null,index=0,detail=false,pending=false,busy=false,dirty=false;
 let seq=0,selection=0,page=null,submission=null,point=null,lastWheel=-Infinity,view=null;
 let compact=false,metrics=null;
 function measureLeaf(){
  if(!detail||plain||!view)return null;
  if(!view.pages||view.compact!==compact){
   metrics??=root.ownerDocument.createElement("canvas").getContext("2d");
   view.pages=readPages(metrics,view.item,compact);
   view.compact=compact
  }
  return currentLeaf(view.pages,view.position)
 }
 function bounds(){
  if(!online)return;
  const a=layout(root.clientWidth,root.clientHeight,top.offsetHeight||72);
  shelf.style.setProperty("--mirror-cx",a.cx+"px");shelf.style.setProperty("--mirror-cy",a.cy+"px");
  shelf.style.setProperty("--mirror-r",a.r+"px");
  if(compact!==(a.r<197)){
   compact=a.r<197;
   if(online&&!plain&&detail&&view)present(vis?.message||"",0,"image")
  }
 }
 const resize=new ResizeObserver(bounds);resize.observe(root);
 function caption(b,s){
  b.querySelector("span").textContent=s;b.title=s;b.setAttribute("aria-label",s)
 }
 function draw(state){
  if(!alive||!online)return;
  vis=state;const a=state.item;
  const current=screenTitle(state);if(current!==status.textContent)status.textContent=current;
  if(!plain)scene()?.waterText(state);
  else{
   flatTitle.textContent=a?.title||state.title;
   flatMeta.textContent=a?titleAndMeta(a):"Bangumi";
   flatMessage.textContent=state.detail?[state.message||"",synopsisOf(a)].filter(Boolean).join("\n"):state.message||state.counter||"";
   if(!state.message||state.detail)flat.scrollTop=0;
   fallbackCover.hidden=!state.image||state.detail;
   if(state.image&&!state.detail)fallbackCover.src=state.image.src;else fallbackCover.removeAttribute("src")
  }
  helper.hidden=!!a;
  helper.textContent=pending?"正在搜索 Bangumi…":state.kind==="idle"?"数据来自 Bangumi　·　也可以只选题材搜索":"可修改关键词或题材后重新搜索";
  const left=index>0||page?.page>1,right=index+1<(page?.items.length||0)||page?.hasMore;
  prev.hidden=next.hidden=!(left||right)||pending;prev.disabled=!left||busy;next.disabled=!right||busy;
  info.hidden=source.hidden=collect.hidden=!a;
  if(a){
   caption(info,detail?"看封面":"看简介");
   caption(collect,busy?"正在核对…":a.localId?"定位馆藏":"收录为想看");
   info.setAttribute("aria-pressed",String(detail));
   collect.disabled=info.disabled=source.disabled=busy
  }
  search.disabled=busy;tag.disabled=sort.disabled=busy;
  caption(search,pending?"取消":"搜索")
 }
 function present(message="",direction=0,kind="result"){
  const a=page?.items[index];if(!a)return;
  const n=(page.page-1)*limit+index+1,total=Math.max(n,page.total);
  const counter=n+"   /   "+total+(a.localId?"     ·     "+(a.status||"已收录"):"");
  draw({kind,counter,item:a,detail,leaf:measureLeaf(),image:view?.item===a?view.image:null,message,direction})
 }
 async function show(direction=0){
  const a=page?.items[index];if(!a)return;
  const token=++selection;
  detail=false;view={item:a,image:null,position:0};present("",direction);
  const valid=()=>alive&&online&&token===selection&&page?.items[index]===a;
  try{
   const url=a.cover||await net.cover(a);
   if(!valid()||!url||!/^data:image\/(?:jpeg|webp|png|gif|avif);base64,/i.test(url))return;
   const img=new Image();img.decoding="async";img.src=url;
   await img.decode();if(!valid())return;
   a.cover=url;view.image=img;if(!detail)present(vis?.message||"",0,"image")
  }catch(_){ /* Title, score and collection work independently of the poster. */ }
 }
 function switchFace(){
  if(!online||busy||!page?.items?.[index])return;
  detail=!detail;present("",detail?1:-1)
 }
 function turnLeaf(dir,edgeToCover=false){
  const leaf=vis?.leaf;
  if(!online||busy||pending||!detail||!view||!leaf||leaf.total<2)return false;
  const nextLeaf=view.pages[leaf.number-1+dir];
  if(nextLeaf){
   view.position=nextLeaf.start;present("",dir)
  }else if(edgeToCover)switchFace();
  else{
   const a=layout(root.clientWidth,root.clientHeight,top.offsetHeight||72);
   scene()?.waterMove(a.cx+dir*a.r*.25,a.cy+a.r*.63,true,.32)
  }
  return true
 }
 async function ask(q,number=1,dir=1){
  if(!alive||!online||busy||pending)return;
  const ticket=++seq;selection++;pending=true;detail=false;view=null;page=null;index=0;
  submission=q;
  draw({kind:"search",title:"正在查找",message:[q.query,q.tag&&"#"+q.tag].filter(Boolean).join(" · ")});
  let result;
  try{result=await net.search(q.query,{tag:q.tag,sort:q.sort,page:number,limit})}
  catch(_){result={status:"error",message:"网络暂时不可用，请稍后重试。"}}
  if(!alive||!online||ticket!==seq)return;
  pending=false;
  if(result.status==="cancelled"){
   draw({kind:"idle",title:"水镜搜番",message:"本次搜索已取消。"});return
  }
  if(result.status!=="ok"){
   page=result.status==="empty"?result:null;
   const names={empty:"没有找到动画",offline:"当前离线",limited:"稍后再试",timeout:"搜索超时"};
   draw({kind:"error",title:names[result.status]||"未能完成搜索",message:result.message});return
  }
  page=result;index=dir<0?page.items.length-1:0;
  query.blur();shelf.focus({preventScroll:true});show(dir)
 }
 function cancel(){
  seq++;selection++;pending=false;view=null;page=null;submission=null;
  net.cancel();draw({kind:"idle",title:"水镜搜番",message:"已取消搜索。"})
 }
 function submit(){
  if(!online||busy||pending)return;
  const q=parseQuery(query.value,tag.value);
  if(q.error){
   seq++;selection++;net.cancel();pending=false;page=null;view=null;
   draw({kind:"error",title:"换个关键词试试",message:q.error});query.focus({preventScroll:true});return
  }
  draft=false;ask({...q,sort:sort.value})
 }
 form.addEventListener("submit",e=>{e.preventDefault();submit()},{signal});
 search.onclick=e=>{if(pending){e.preventDefault();cancel();query.focus({preventScroll:true})}};
 // Changing a filter may repeat the last submitted search, but never
 // transmits an unfinished replacement query or restores stale requests.
 let draft=false;
 function filterChanged(){
  if(pending)cancel();
  scene()?.waterMove(root.clientWidth*.58,root.clientHeight*.53,true);
  if(page&&!draft&&(query.value.trim()||tag.value))submit()
 }
 tag.onchange=()=>{
  if(!draft)query.value=query.value.replace(/(?:^|\s)[#＃]\S+/g,"").trim();
  filterChanged()
 };
 sort.onchange=filterChanged;
 query.oninput=()=>{
  draft=true;if(pending)cancel();
  if(!plain){
   const {cx,cy,r}=layout(root.clientWidth,root.clientHeight,top.offsetHeight||72);
   scene()?.waterMove(cx+r*Math.sin(query.value.length*.4)*.44,cy+.77*r,true,.26)
  }
 };
 function move(d){
  if(!page||!online||busy||pending)return;
  const to=index+d;
  if(to<0&&page.page>1){ask(submission,page.page-1,-1);return}
  if(to>=page.items.length&&page.hasMore){ask(submission,page.page+1,1);return}
  if(to>=0&&to<page.items.length){index=to;show(d)}
 }
 async function openSource(){
  const a=page?.items[index],v=selection;if(!a||busy)return;
  present("正在打开 Bangumi");
  try{const opened=await net.openSource(a);if(v===selection)present(opened?"已在浏览器中打开":"未能打开原站，请重试。")}
  catch(_){if(v===selection)present("未能打开原站，请重试。")}
 }
 async function save(){
  const a=page?.items[index],v=selection;
  if(!online||!a||busy)return;
  if(a.localId){
   busy=true;present("正在定位");
   try{
    const found=await locate(a.localId,()=>v===selection&&online);
    if(v!==selection||!online)return;
    busy=false;
    if(found){dirty=false;hide()}else present("书架已变化，请重新搜索。")
   }catch(_){if(v===selection){busy=false;present("暂时无法读取馆藏。")}}
   return
  }
  busy=true;present("正在核对本地馆藏");
  let answer;
  try{answer=await net.collect(a)}catch(_){answer={status:"error",message:"请稍后在馆藏中核对。"}}
  if(!alive)return;
  if(answer.status==="created"||answer.status==="existing")dirty=true;
  if(v!==selection||!online){if(dirty&&!online){dirty=false;refreshLibrary()}return}
  busy=false;present(answer.message||"请重新搜索后核对。")
 }
 function showRoom(){
  if(!alive||online)return;
  motion.swap(()=>{
   online=true;pending=busy=detail=draft=false;
   point=null;page=null;view=null;index=0;
   const s={kind:"idle",title:"水镜搜番",message:"输入番名，或按标签探索"};
   plain=!scene()?.summon(s);flat.hidden=!plain;
   root.classList.add("orr-divining");shelf.hidden=false;shelf.tabIndex=-1;bounds();
   trigger.setAttribute("aria-expanded","true");caption(trigger,"返回馆藏");
   draw(s);
   query.focus({preventScroll:true})
  })
 }
 function hide(){
  if(!online)return;
  motion.swap(()=>{
   online=false;seq++;selection++;point=null;pending=busy=false;page=null;view=null;vis=null;submission=null;
   net.cancel();scene()?.dismissWater();root.classList.remove("orr-divining");
   shelf.hidden=true;flat.hidden=true;fallbackCover.removeAttribute("src");status.textContent="";
   query.value="";tag.value="";sort.value="match";
   trigger.setAttribute("aria-expanded","false");caption(trigger,"水镜搜番");trigger.focus({preventScroll:true});
   if(dirty){dirty=false;refreshLibrary()}
  })
 }
 function key(e){
  if(!online||e.key==="Tab")return false;
  if(e.key==="Escape")hide();
  else if(e.target===query||e.target===tag||e.target===sort){
   if(e.target===query&&e.key==="Enter")submit();else{e.stopPropagation();return true}
  }else if(["ArrowUp","ArrowDown","PageUp","PageDown"].includes(e.key)&&vis?.leaf?.total>1){
   turnLeaf(e.key.endsWith("Down")?1:-1)
  }else if(["ArrowRight","PageDown"].includes(e.key))move(1);
  else if(["ArrowLeft","PageUp"].includes(e.key))move(-1);
  else if(e.key==="/"||((e.ctrlKey||e.metaKey)&&e.key==="f"))query.focus({preventScroll:true});
  else if(e.key==="Enter"&&e.target===shelf)switchFace();
  else {e.stopPropagation();return true}
  e.preventDefault();e.stopImmediatePropagation();return true
 }
 const capture=(ev,fn,opts={})=>shelf.addEventListener(ev,fn,{signal,...opts});
 capture("pointerdown",e=>{
  if(e.button!==0||e.target.closest("button,form,select,input"))return;
  if(e.target.closest(".orr-online-plain"))return;
  point=[e.clientX,e.clientY,e.pointerId];shelf.setPointerCapture(e.pointerId);
  scene()?.waterMove(e.clientX,e.clientY,true);shelf.focus({preventScroll:true})
 });
 capture("pointermove",e=>{if(online)scene()?.waterMove(e.clientX,e.clientY,false)});
 capture("pointercancel",()=>point=null);
 capture("pointerup",e=>{
  if(!point||e.pointerId!==point[2])return;
  const dx=e.clientX-point[0],dy=e.clientY-point[1];point=null;
  const {cx,cy,r}=layout(root.clientWidth,root.clientHeight,top.offsetHeight||72);
  if(Math.abs(dx)>39&&Math.abs(dx)>Math.abs(dy)*1.2)move(dx>0?-1:1);
  else if(Math.abs(dy)>35&&Math.abs(dy)>Math.abs(dx)*1.2)turnLeaf(dy<0?1:-1);
  else if(Math.hypot(dx,dy)<6&&Math.hypot(e.clientX-cx,e.clientY-cy)<r*.93){
   // The two labels are painted on the water. Keep the rest of the body
   // free for switching between poster and text, even on a narrow display.
   const footer=e.clientY-cy>r*.515&&Math.abs(e.clientX-cx)<r*.6;
   if(!footer||!turnLeaf(e.clientX<cx?-1:1,true))switchFace()
  }
 });
 capture("wheel",e=>{
  if(e.ctrlKey||e.target.closest("form,select,.orr-online-plain")||!online)return;
  e.preventDefault();if(e.timeStamp-lastWheel<260)return;
  const d=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
  if(Math.abs(d)>.2){
   lastWheel=e.timeStamp;
   if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&turnLeaf(d>0?1:-1))return;
   move(d>0?1:-1)
  }
 },{passive:false});
 signal.addEventListener("abort",()=>{
  alive=online=false;seq++;selection++;page=null;view=null;vis=null;point=null;
  resize.disconnect();net.dispose()
 },{once:true});
 return {show:showRoom,hide,key,get visible(){return online}}
}
module.exports={mountMirror,parseQuery,screenTitle};
