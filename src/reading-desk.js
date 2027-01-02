"use strict";
const {getShelf}=require("./reading-desk-source.js");
const {matchesTitle}=require("./animation-title-search.js");
const {createStage}=require("./reading-stage.js");
const {mountQuiz}=require("./reading-quiz.js");
const {topTitles}=require("./reading-score.js");
const styles=require("./reading-style.js")+require("./reading-extra.js")+require("./reading-volume-style.js")+require("./reading-light-style.js");
const glyphs={
 table:'M2 18h20M4 18v4m16-4v4M4 4l8 2 8-2v10l-8 2-8-2zM12 6v10',
 scores:'M3 18h6v3H3zM9 10h6v11H9zM15 14h6v7h-6zM12 1l1 2 2 .4-1.6 1.5.4 2.1L12 6l-2 1 .4-2.1L9 3.4l2-.4z',
 emblem:'M12 1l3 8 8 3-8 3-3 8-3-8-8-3 8-3z M2 3l20 18 M22 3 2 21 M12 3a9 9 0 1 1-.01 0',
 water:'M12 2C10 6 5 10 5 14a7 7 0 0 0 14 0c0-4-5-8-7-12zM8 14c0 2 1.5 3.5 3.5 3.5M2 21q10 3 20 0',funnel:'M3 5h18l-7 8v5l-4 2v-7z',
 exit:'M5 5l14 14M5 19 19 5',index:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
 search:'M11 3a8 8 0 1 1-.01 0 M17 17l5 5',wide:'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6',
 moon:'M20 16A9 9 0 0 1 8 3a9.5 9.5 0 1 0 12 13z',sun:'M12 7a5 5 0 1 1-.01 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M19 5l-1 1M6 18l-1 1',
 prev:'M15 4l-8 8 8 8',next:'M9 4l8 8-8 8',home:'M3 12a9 9 0 1 1 4 7.5M3 5v7h7',
 play:'M6 3v18l14-9z',detail:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 draw:'M4 21l11-11M7 18l-1-1M16 2l1.5 4.5L22 8l-4.5 1.5L16 14l-1.5-4.5L10 8l4.5-1.5zM5 3v6M2 6h6m10 10v6m-3-3h6'
};
function el(parent,tag,cls,txt){
 const o=document.createElement(tag);if(cls)o.className=cls;if(txt!=null)o.textContent=txt;parent.append(o);return o
}
function icon(parent,k){
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
 svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
 const path=document.createElementNS(svg.namespaceURI,"path");path.setAttribute("d",glyphs[k]);svg.append(path);parent.append(svg)
}
const norm=s=>String(s||"").normalize("NFKC").toLowerCase().replace(/[\s·・]/gu,"");
function createReadingRoom(plugin,onClose){
 const prev=document.activeElement,abort=new AbortController(),signal=abort.signal;
 const root=el(document.body,"div","bm-orrery");root.tabIndex=-1;root.setAttribute("role","dialog");root.setAttribute("aria-modal","true");root.setAttribute("aria-label","三维档案馆");
 let reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
 let stage,closed=false,loaded=false,all=[],items=[],pos=0,filter="全部",wide=false,night=false,toastTimer,drag,lastWheel=0,choiceBag=new Set(),pageCount=0;
 let tableMode=false,order="",quizType="",leaveQuiz,reading=false,orbit=0,lift=0,remote=false;
 const storage="reading08:"+String(plugin.app.vault.getName?.()||"local");
 const read=k=>{try{return localStorage.getItem(storage+":"+k)}catch(_){}};
 const write=(k,v)=>{try{localStorage.setItem(storage+":"+k,v)}catch(_){}};
 const light=read("environment")!=="room";
 let watch=false,zoom=0,arrange=false,restoreTable=false;
 night=read(light?"white-night":"night")==="1";
 if(light)root.classList.add("orr-light");
 root.classList.toggle("orr-night",night);
 function lookAtCharacter(v){
  watch=!!v;root.classList.toggle("orr-watch",watch);stage?.focusCharacter(+watch)
 }
 function dolly(z){
  zoom=Math.max(0,Math.min(1,z));stage?.back(zoom);
  remote=zoom>.53;root.classList.toggle("orr-browse",remote)
 }
 function resetView(){
  orbit=lift=0;stage?.orbit(0,0);dolly(0);lookAtCharacter(false)
 }
 function btn(parent,key,label,ico,fn,hideText=false){
  const b=el(parent,"button");b.type="button";b.dataset.act=key;b.title=label;b.setAttribute("aria-label",label);
  if(ico)icon(b,ico);if(!hideText)el(b,"span","",label);b.onclick=fn;return b
 }
 el(root,"style",null,styles);el(root,"div","orr-wash");
 const top=el(root,"div","orr-top"),brand=el(top,"div","orr-brand");icon(brand,"emblem");el(brand,"span",null,"星穹档案馆");
 const search=el(top,"label","orr-search");icon(search,"search");
 const input=el(search,"input");input.type="search";input.placeholder="搜馆藏";input.title="可搜馆藏番名、年份、制作方或标签";input.setAttribute("aria-label","搜索番剧");input.autocomplete="off";input.spellcheck=false;
 const filterLabel=el(top,"div","orr-local-state");icon(filterLabel,"funnel");
 const states=el(filterLabel,"select");states.setAttribute("aria-label","按观看状态筛选馆藏");
 for(const name of ["全部","在看","想看","看过","搁置","抛弃","未设置"])el(states,"option",null,name).value=name;
 states.onchange=()=>{filter=states.value;refresh()};
 const ix=btn(top,"index","水镜搜番","water",()=>toggle(shelf.hidden));
 const theme=btn(top,"theme","切换昼夜",night?"sun":"moon",()=>{night=!night;write(light?"white-night":"night",night?"1":"0");root.classList.toggle("orr-night",night);stage?.mode(night);theme.replaceChildren();icon(theme,night?"sun":"moon");theme.title=night?"切换日光":"切换夜景"},true);
 btn(top,"exit","返回档案馆","exit",()=>motion.exit(close),true);
 const main=el(root,"section","orr-blurb"),book=el(main,"div","orr-book"),key=el(main,"div","orr-key"),title=el(main,"div","orr-title","正在翻阅馆藏…"),info=el(main,"div","orr-info"),actions=el(main,"div","orr-actions");
 title.setAttribute("aria-live","polite");book.title="打开档案";book.onclick=()=>open("detail");
 const play=btn(actions,"play","继续看","play",()=>open("play"));play.className="orr-primary";
 const detail=btn(actions,"detail","打开档案","detail",()=>open("detail"));
 const reset=btn(actions,"reset","查看全部","index",()=>{input.value="";filter="全部";refresh()});
 const retry=btn(actions,"retry","重新读取","home",load);
 const tools=el(root,"div","orr-tools");
 const draw=btn(tools,"draw","让洛琪希挑一部","draw",()=>recommend("pick"));
 const lens=btn(tools,"wide","全景","wide",()=>{
  wide=!wide;hint.hidden=true;stage?.wide(+wide);lens.querySelector("span").textContent=wide?"近景":"全景";lens.setAttribute("aria-pressed",String(wide));lens.title=wide?"切换近景":"切换全景";menu.hidden=true
 });
 btn(tools,"home","回正","home",()=>{stage?.rotate(0);stage?.glance(0)},true);
 const bar=el(root,"div","orr-bar");bar.setAttribute("aria-label","相邻馆藏");
 const left=btn(bar,"prev","上一部","prev",()=>step(-1),true),track=el(bar,"div","orr-track"),right=btn(bar,"next","下一部","next",()=>step(1),true),count=el(bar,"div","orr-pagination");
 const hint=el(root,"div","orr-hint");hint.hidden=true;hint.setAttribute("role","status");
 const menu=el(root,"div","orr-pick");menu.hidden=true;
 const shelf=el(root,"section","orr-shelf");shelf.hidden=true;
 const status=el(root,"div","orr-status");status.setAttribute("role","status");
 const deskButton=btn(top,"table",light?"立体翻阅":"书桌视角","table",()=>setTable(!tableMode));
 top.insertBefore(deskButton,ix);
 const layers=el(root,"div","orr-layers");
 const changeOrder=(value)=>{
  const next=value===order?"":value;
  if(next&&!topTitles(all,next).length){notify((next==="score"?"我的评分":"大众评分")+"里还没有 8 分以上的作品。");return}
  if(order===next)return;
  order=next;input.value="";filter="全部";arrange=true;lookAtCharacter(false);stage?.invoke(next);refresh();toggle(false)
 };
 for(const [value,label] of [["","全部作品"],["score","我的高分"],["publicScore","大众高分"]]){
  const b=btn(layers,"rank-"+value,label,null,()=>changeOrder(value));b.dataset.order=value;b.title=value?label+" · 8 分及以上，按分数排序":label
 }
 const instruction=el(layers,"small",null,"");
 function tips(){
  instruction.textContent=light?(watch?"点档案重新对焦":remote&&light?"金色为我的评分，蓝色为大众评分　·　点封面靠近":"拖动换书　·　滚轮拉远　·　点背景对焦"):"拖书翻阅　·　滚轮拉远　·　拖背景环看"
 }
 tips();
 const controls=el(root,"div","orr-volume");
 const vbar=el(controls,"div","orr-vbar");
 btn(vbar,"putBack","合上书","detail",leaveBook);
 const vname=el(vbar,"strong");
 btn(vbar,"sourceNote","打开原笔记","wide",()=>open("source"));
 const vfoot=el(controls,"div","orr-vfoot");
 const vprev=btn(vfoot,"pageBefore","上一页","prev",()=>readerStep(-1));
 const vcount=el(vfoot,"span");vcount.setAttribute("aria-live","polite");
 const vnext=btn(vfoot,"pageAfter","下一页","next",()=>readerStep(1));
 const alt=el(controls,"div","orr-alt");
 function readerStep(d){if(reading)stage?.reader.turn(d)}
 function leaveBook(){return motion.swap(putBookBack)}
 function putBookBack(){
  if(!reading)return;
  if(!reduced&&!tableMode){
   root.classList.add("orr-returning");
   setTimeout(()=>root.classList.remove("orr-returning"),525)
  }
  reading=false;stage?.reader.hide();root.classList.remove("orr-reading");alt.textContent="";drag=null;detail.focus({preventScroll:true})
 }
 function readBook(a){return motion.swap(()=>showVolume(a))}
 function showVolume(a){
  if(root.dataset.scene==="failed"){open("source");return}
  if(root.dataset.scene!=="ready"){notify("三维书页尚未就绪，请稍后再试。");return}
  const from=!tableMode&&!book.hidden?book.getBoundingClientRect():null,rect=root.getBoundingClientRect();
  const image=book.querySelector("img");
  const origin=from&&from.width?{x:(from.left+from.width*.5-rect.left)/rect.width,y:(from.top+from.height*.5-rect.top)/rect.height,height:from.height/rect.height,width:from.width/rect.width,img:image?.naturalWidth?image:null}:null;
  stage.glance(-.93);stage.acknowledge();
  root.classList.remove("orr-returning");reading=true;drag=null;toggle(false);root.classList.add("orr-reading");vname.textContent=a.title;
  stage.reader.read(a,({index,total,single,description})=>{
   vprev.disabled=index===0;vnext.disabled=index+(single?1:2)>=total;
   vcount.textContent=(index+1)+(single||index+1>=total?"":" – "+(index+2))+" / "+total;
   alt.textContent=description
  },origin);vbar.querySelector("button").focus({preventScroll:true})
 }
 const pager=el(root,"div","orr-pager");
 btn(pager,"tablePrev","上一部","prev",()=>step(-1),true);
 const position=el(pager,"span");
 btn(pager,"tableNext","下一部","next",()=>step(1),true);
 function setTable(on,instant=false){return motion.swap(()=>changeTable(on,instant))}
 function changeTable(on,instant){
  if(on&&!instant&&root.dataset.scene!=="ready"){notify("请等待三维场景加载完成。");return}
  const id=items[pos]?.id;
  arrange=false;
  resetView();tableMode=on;drag=null;stage?.drop();stage?.desk(+on,instant);tips();toggle(false);
  root.classList.toggle("orr-table",on);
  deskButton.setAttribute("aria-pressed",String(on));
  const label=on?"快速翻阅":light?"立体翻阅":"书桌视角";
  deskButton.querySelector("span").textContent=label;deskButton.title=label;deskButton.setAttribute("aria-label",label);
  if(!on){order="";const cv=root.querySelector("canvas");if(cv)cv.style.cursor=""}
  refresh(id)
 }
 const quiz=el(root,"section","orr-quiz");quiz.hidden=true;quiz.setAttribute("aria-label","封面猜番");
 const game=btn(top,"quiz","封面猜番","emblem",()=>playGame("cover"));
 top.insertBefore(game,theme);
 const compare=btn(top,"compare","猜评分","scores",()=>playGame("score"));
 top.insertBefore(compare,theme);
 const motion=require("./reading-motion.js").mountMotion({root,top,theme,read,write,signal,
  onChange:profile=>{reduced=profile.reduced;stage?.motion(profile)}});
 const mirror=require("./reading-mirror.js").mountMirror({
  root,shelf,plugin,signal,el,btn,icon,top,trigger:ix,stage:()=>stage,motion,
  locate:async(id,stillActive)=>{
   if(!all.some(a=>a.id===id))await pullLibrary();
   if(closed||!stillActive()||!all.some(a=>a.id===id))return false;
   input.value="";filter="全部";order="";resetView();refresh(id);return true
  },
  refreshLibrary:async()=>{try{await pullLibrary();if(!closed)refresh(items[pos]?.id)}catch(_){if(!closed)notify("请重新打开馆藏以查看新作品。")}}
 });
 function playGame(type){return motion.swap(()=>showQuiz(type))}
 function showQuiz(type){
  if(!quiz.hidden){const same=type===quizType;stopQuiz();if(same)return}
  restoreTable=tableMode;if(tableMode)setTable(false);
  quizType=type;
  toggle(false);hint.hidden=true;
  quiz.hidden=false;quiz.classList.toggle("orr-scoring",type==="score");quiz.setAttribute("aria-label",type==="score"?"猜评分":"封面猜番");
  (type==="score"?compare:game).setAttribute("aria-pressed","true");root.classList.add("orr-playing");stage?.page(null);
  leaveQuiz=mountQuiz({type,quiz,all,plugin,el,btn,read,write,stop:stopQuiz,
   react:hit=>stage?.react(hit),
   select:item=>{stopQuiz();input.value="";filter="全部";refresh(item.id)}
  })
 }
 function stopQuiz(){return motion.swap(dismissQuiz)}
 function dismissQuiz(){
  leaveQuiz?.();leaveQuiz=null;quizType="";quiz.classList.remove("orr-scoring");compare.setAttribute("aria-pressed","false");
  quiz.hidden=true;root.classList.remove("orr-playing");stage?.page(items[pos]);stage?.resetReaction();if(restoreTable&&root.dataset.scene==="ready")setTable(true);restoreTable=false;game.setAttribute("aria-pressed","false");quiz.replaceChildren();root.focus({preventScroll:true})
 }
 function close(){
  if(closed)return;closed=true;leaveQuiz?.();clearTimeout(toastTimer);abort.abort();size.disconnect();
  try{stage?.close()}finally{root.remove();onClose?.();if(prev?.isConnected)prev.focus({preventScroll:true})}
 }
 function notify(txt,ms=4200){clearTimeout(toastTimer);hint.hidden=false;hint.textContent=txt;toastTimer=setTimeout(()=>hint.hidden=true,ms)}
 async function open(op){
  if(op==="detail"&&items[pos])return readBook(items[pos]);
  if(op==="source")op="detail";
  const item=items[pos];if(!item?.[op])return;
  close();
  try{await item[op]()}catch(e){const {Notice}=require("obsidian");new Notice(op==="play"?"未能启动播放，请在档案中检查片源。":"未能打开档案，请检查笔记路径。")}
 }
 function cover(parent,a,lazy=false){
  const c=el(parent,"span","orr-cover");const text=el(c,"em",null,a.title);
  if(a.cover){const img=el(c,"img");img.alt="";img.draggable=false;img.decoding="async";if(lazy)img.loading="lazy";img.onerror=()=>img.remove();img.onload=()=>text.hidden=true;img.src=a.cover}
 }
 function thumb(parent,a,i){
  const b=btn(parent,"select",a.title,null,()=>{const delta=Math.sign(i-pos);pos=i;paint(delta);toggle(false);stage?.glance(-.8)},true);
  b.setAttribute("aria-current",String(i===pos));cover(b,a);el(b,"span","orr-label",a.title);
  b.onpointerenter=()=>stage?.glance(Math.min(.3,(i-pos)/5-.6))
 }
 // Do not decode the same covers again for the hidden quick-view strip.
 // Both paint() and the resize observer can reach this path during startup.
 function openingTable(){return light&&root.dataset.scene==="loading"}
 function rail(){
  if(tableMode||openingTable())return;
  const n=Math.min(items.length,Math.max(1,Math.min(12,Math.floor(track.clientWidth/Math.max(82,bar.clientHeight*.62)))));
  pageCount=n;track.replaceChildren();const start=Math.min(items.length-n,Math.max(0,pos-Math.floor(n/2)));
  for(let i=start;i<start+n;i++)thumb(track,items[i],i);
  count.textContent=items.length?(pos+1)+"  /  "+items.length:"";
  left.disabled=right.disabled=items.length<2
 }
 function toggle(show){
  menu.hidden=true;hint.hidden=true;
  if(show){
   if(root.dataset.scene==="loading")return;
   drag=null;stage?.cancelPick();mirror.show()
  }else if(mirror.visible)mirror.hide();else root.focus({preventScroll:true})
 }
 function paint(d=0){
  if(tableMode){stage?.books(items,pos,d,arrange);arrange=false;tips()}
  // Prime the same bounded set of slots while the actor loads. Missing or
  // slow art must never hold up the scene or run a second catalogue query.
  else if(openingTable()&&loaded&&quiz.hidden)stage?.books(items,pos,0);
  for(const b of layers.querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.order===order));
  position.textContent=items.length?(pos+1)+" / "+items.length:"0 / 0";
  for(const b of pager.querySelectorAll("button"))b.disabled=items.length<2;
  const a=items[pos];stage?.page(a,d);menu.hidden=true;book.replaceChildren();book.hidden=!a||tableMode;key.hidden=!a;
  reset.hidden=!!a||!all.length;retry.hidden=!!a||!!all.length||!loaded;play.hidden=!a?.play;detail.hidden=!a;
  draw.disabled=!all.length;
  if(a){
   write("last",a.id);if(!tableMode&&!openingTable())cover(book,a);title.textContent=a.title;title.title=a.title;
   key.textContent=[a.status,a.year,order==="publicScore"&&a.publicScore?"大众评分 "+Number(a.publicScore).toFixed(1):a.score?"我的评分 "+Number(a.score).toFixed(1):""].filter(Boolean).join("　·　");
   const progress=a.status==="看过"?"已看完":a.progress?"看到第 "+a.progress+" 集":"尚未开始";
   info.textContent=[progress,a.total?"共 "+a.total+" 集":"",a.studio||a.tags?.slice(0,2).join(" / ")].filter(Boolean).join("　·　");info.title=info.textContent;
   play.querySelector("span").textContent=(a.progress?"续看":"看")+"第 "+(a.progress+1)+" 集";play.setAttribute("aria-label",play.textContent);
   detail.classList.toggle("orr-primary",!a.play);
   if(!reduced&&!tableMode&&!openingTable()&&!stage?.choosing)book.animate([{opacity:.53,transform:"perspective(900px) rotateY(34deg) translateX(16px)"},{opacity:1,transform:"perspective(1000px) rotateY(12deg) rotateZ(-3deg)"}],{duration:295,easing:"ease-out"})
  }else{
   title.textContent=!loaded?"正在翻阅馆藏…":all.length?"没有匹配的番剧":"馆藏还是空的";
   info.textContent=all.length?"试试原名、年份或较短的关键词。":loaded?"用上方的水镜搜番，找到第一部想看的作品。":""
  }
  if(!tableMode)rail()
 }
 function refresh(id){
  const q=norm(input.value);
  states.value=filter;states.title="观看状态 · "+filter;filterLabel.classList.toggle("orr-filtered",filter!=="全部");
  items=(order?topTitles(all,order):all).filter(a=>(filter==="全部"||a.status===filter)&&(!q||a.match.includes(q)||matchesTitle(a,input.value)));
  pos=Math.max(0,items.findIndex(a=>a.id===id));paint()
 }
 function step(d){
  if(items.length<2)return;
  if(watch)lookAtCharacter(false);pos=((pos+d)%items.length+items.length)%items.length;paint(d);stage?.glance(d<0?-.9:-.44)
 }
 function recommend(kind){
  if(!all.length)return;
  const current=items[pos],pool=all.filter(a=>a.id!==current?.id);
  let arr,why;
  if(kind==="same"){
   const tags=new Set(current?.tags||[]);
   const list=pool.map(a=>[a,(a.tags||[]).filter(t=>tags.has(t)),!!current?.studio&&a.studio===current.studio]);
   const best=list.filter(([,tags,s])=>tags.length||s).sort((x,y)=>y[1].length+Number(y[2])-x[1].length-Number(x[2]));
   if(!best.length){menu.hidden=true;notify("还没有同标签或同制作公司的其他作品。");return}
   const [a,common,s]=best.find(([a])=>!choiceBag.has(a.id))||best[0];arr=[a];why="和《"+current.title+"》"+(s?"同为 "+a.studio+" 制作":"都带有「"+common[0]+"」标签")
  }else if(kind==="finish"){
   arr=pool.filter(a=>a.status==="在看"&&a.total>a.progress&&a.total-a.progress<=3).sort((a,b)=>(a.total-a.progress)-(b.total-b.progress));
   if(!arr.length){menu.hidden=true;notify("在看清单里暂时没有其他只剩一至三集的作品。");return}
   why="再看 "+(arr[0].total-arr[0].progress)+" 集就能看完了。";arr=arr.slice(0,1)
  }else{
   arr=pool.filter(a=>a.status==="想看");why="从你的想看清单里挑了一部。";
   if(!arr.length){arr=pool.filter(a=>a.status==="在看");why="从正在追的作品里挑了一部。"}
   if(!arr.length){arr=pool.filter(a=>a.status!=="抛弃");why="从馆藏里翻出了一部。"}
  }
  if(!arr.length){notify("没有其他可选作品了。");return}
  let fresh=arr.filter(a=>!choiceBag.has(a.id));if(!fresh.length){choiceBag.clear();fresh=arr}
  const a=fresh[Math.floor(Math.random()*fresh.length)];
  toggle(false);
  function reveal(){
   if(closed||reading||!quiz.hidden||mirror.visible||items[pos]!==current)return;
   choiceBag.add(a.id);order="";input.value="";filter="全部";refresh(a.id);
   stage?.glance(-.8);notify((stage?.hasActor?"洛琪希　":"")+why)
  }
  if(!stage||!stage.hasActor||reduced||tableMode){reveal();return}
  if(stage.choosing)return;
  draw.disabled=true;
  stage.pick(a,reveal,()=>{draw.disabled=!all.length})
 }
 function showPicks(){
  if(!all.length)return;
  menu.hidden=!menu.hidden;hint.hidden=true;if(menu.hidden)return;
  menu.replaceChildren();el(menu,"strong",null,"今晚想看哪一部？");
  for(const [id,text,mark] of [["pick","替我挑一部","优先想看"],["finish","今天就看完","剩下 1–3 集"],["same","找相似的","标签与制作公司"]]){
   const b=btn(menu,id,text,null,()=>recommend(id));el(b,"span","orr-mark",mark)
  }
 }
 let librarySeq=0;
 async function pullLibrary(){
  const id=++librarySeq,data=await getShelf(plugin);if(closed||id!==librarySeq)return false;
  all=data.map(a=>({...a,match:norm([a.title,a.original,a.year,a.studio,...(a.tags||[])].join(" "))}));
  all.sort((a,b)=>Number(b.status==="在看")-Number(a.status==="在看")||(b.updated||0)-(a.updated||0));
  loaded=true;return true
 }
 async function load(){
  loaded=false;paint();
  try{if(await pullLibrary())refresh(read("last"))}
  catch(e){if(!closed){loaded=true;paint();title.textContent="馆藏读取失败";info.textContent="请重试或返回检查档案库。"}}
 }
 function fail(e){
  if(closed)return;
  motion.fail();mirror.hide();leaveBook();if(tableMode)setTable(false);
  const failed=stage;stage=null;failed?.close();
  const deferred=openingTable();
  root.dataset.scene="failed";
  if(deferred)paint();
  detail.querySelector("span").textContent="打开原笔记";detail.title="打开原笔记";status.hidden=false;status.textContent="三维场景加载失败，仍可翻阅档案。";btn(status,"reload","重试",null,boot);console.warn("Reading scene",e?.message)
 }
 function boot(){
  stage?.close();stage=null;root.dataset.scene="loading";const assembled=motion.intro(status);
  let next;
  const current=()=>!closed&&stage===next;
  const onFailure=e=>{if(current())fail(e)};
  function prepareView(){
   if(!current())return;
   next.page(quiz.hidden?items[pos]:null);next.wide(+wide);
   if(light&&quiz.hidden)setTable(true,true)
  }
  try{
   next=createStage(root,plugin,night,reduced,onFailure,light,prepareView,motion.profile,assembled);
   stage=next;
   if(light&&loaded&&quiz.hidden)next.books(items,pos,0);
   Promise.all([next.ready,assembled]).then(()=>{
    if(!current())return;
    const pickLabel=stage.hasActor?"让洛琪希挑一部":"随机挑一部";
    draw.querySelector("span").textContent=pickLabel;draw.title=pickLabel;draw.setAttribute("aria-label",pickLabel);
    root.dataset.scene="ready";
    if(light&&!tableMode)paint();
    detail.querySelector("span").textContent="打开档案";detail.title="打开档案";motion.reveal();
    if(!tableMode&&quiz.hidden&&!read("tip")&&root.clientWidth>880&&root.clientWidth/root.clientHeight>1.2){notify(stage.hasActor?"点洛琪希选番，点浮书搜在线动画。拖动可以转身。":"点击水镜搜番可查找在线动画。",5500);write("tip","1")}
   }).catch(onFailure)
  }catch(e){fail(e)}
 }
 input.oninput=()=>{refresh()};
 root.addEventListener("pointerdown",e=>{
  if(e.target.tagName!=="CANVAS"||e.button!==0)return;
  if(reading){drag=[e.clientX,e.clientY,0,null,e.pointerId];e.target.setPointerCapture(e.pointerId);return}
  if(!quiz.hidden)return;if(!shelf.hidden){toggle(false);return}
  const slot=tableMode?stage?.hit(e.clientX,e.clientY):null;
  drag=[e.clientX,e.clientY,stage?.spin||0,slot?.dx,e.pointerId,orbit,lift,zoom];e.target.setPointerCapture(e.pointerId);
  if(tableMode&&slot)menu.hidden=true;
  if(slot&&light)drag.stroke=require("./reading-stroke.js").startStroke(e.clientX,stage.spacing(),e.timeStamp,items.length);
  if(slot)stage.lift(0)
 });
 function scrub(e,finish=false){
  const {delta,offset,coast}=drag.stroke(e.clientX,e.timeStamp,finish);
  if(delta)step(delta);
  stage?.lift(offset,true);
  if(coast&&!reduced)step(coast);
 }
 root.addEventListener("pointermove",e=>{
  if(reading||mirror.visible)return;
  if(drag){
   if(drag[4]!==e.pointerId)return;
   if(!tableMode){stage?.rotate(drag[2]+(e.clientX-drag[0])*.009);return}
   if(drag.stroke){if(Math.abs(e.clientX-drag[0])>5||drag.moved){drag.moved=true;scrub(e)}}
   else if(drag[3]!=null)stage?.lift((e.clientX-drag[0])/Math.max(130,root.clientWidth*.23));
   else if(light&&Math.abs(e.clientY-drag[1])>Math.abs(e.clientX-drag[0])*1.3){
    dolly(drag[7]+(e.clientY-drag[1])/(root.clientHeight*.31));tips()
   }
   else{
    orbit=Math.max(-1,Math.min(1,drag[5]+(e.clientX-drag[0])/(root.clientWidth*.31)));
    lift=Math.max(-1,Math.min(1,drag[6]+(e.clientY-drag[1])/(root.clientHeight*.29)));
    stage?.orbit(orbit,lift)
   }
   return;
  }
  if(tableMode&&e.target.tagName==="CANVAS"){
   const slot=stage?.hit(e.clientX,e.clientY);
   stage?.hover(slot);
   e.target.style.cursor=slot?"pointer":"grab"
  }
  if(!reduced)stage?.point((e.clientX/root.clientWidth-.5)*1.4,e.clientY/root.clientHeight-.5)
 });
 root.addEventListener("pointerup",e=>{
  if(!drag||drag[4]!==e.pointerId)return;
  const dx=e.clientX-drag[0],length=Math.hypot(dx,e.clientY-drag[1]);
  if(reading){
   if(length<7)stage?.reader.hit(e.clientX,e.clientY,e.target);
   else if(Math.abs(dx)>38)readerStep(dx>0?-1:1);
   drag=null;return
  }
  if(tableMode){
   if(drag.stroke&&(drag.moved||Math.abs(dx)>6)){
    scrub(e,true);stage?.drop();drag=null;return
   }
   stage?.drop();
   if(drag[3]!=null&&Math.abs(dx)>42)step(dx>0?-1:1);
   else if(length<7){
    if(light){
     if(drag[3]==null){lookAtCharacter(!watch);menu.hidden=true;tips()}
     else if(watch){lookAtCharacter(false);tips()}
     else if(remote){if(drag[3])step(drag[3]);dolly(0);tips()}
     else if(drag[3]===0)open("detail");
     else step(drag[3])
    }
    else if(drag[3]===0)stage?.inspect();
    else if(drag[3]!=null)step(drag[3]);
    else if(e.clientX>root.clientWidth*.44)showPicks()
   }
  }else if(length<6){if(stage?.hitsBook(e.clientX,e.clientY)){toggle(true)}else{showPicks();stage?.glance(.3)}}
  drag=null
 });
 for(const event of ["keydown","pointerdown","wheel","input"])root.addEventListener(event,()=>stage?.cancelPick(),{capture:true,signal,passive:true});
 root.onpointercancel=()=>{drag=null;stage?.drop()};
 root.addEventListener("wheel",e=>{
  if((!reading&&!tableMode)||e.target.tagName!=="CANVAS"||!shelf.hidden||e.ctrlKey)return;
  e.preventDefault();
  if(tableMode&&!reading&&!e.shiftKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){
   if(watch)lookAtCharacter(false);
   dolly(zoom+Math.max(-1,Math.min(1,e.deltaY*(e.deltaMode?36:1)/265)));tips();return
  }
  if(performance.now()-lastWheel<145)return;
  lastWheel=performance.now();(reading?readerStep:step)((e.deltaX||e.deltaY)>0?1:-1)
 },{passive:false});
 bar.addEventListener("wheel",e=>{e.preventDefault();if(performance.now()-lastWheel<175)return;lastWheel=performance.now();(reading?readerStep:step)((e.deltaX||e.deltaY)>0?1:-1)},{passive:false});
 // Let Escape dismiss the window strip before the archive handles it.
 require("./reading-window.js").windowControls(root,signal);
 window.addEventListener("keydown",e=>{
  if(closed||e.isComposing||motion.key(e))return;
  if(e.key==="Tab"){
   const fs=[...root.querySelectorAll("input,select:not(:disabled),button:not(:disabled)")].filter(n=>!n.closest("[inert],[hidden]")&&!!n.getClientRects().length);
   if((!e.shiftKey&&document.activeElement===fs.at(-1))||(e.shiftKey&&(document.activeElement===fs[0]||document.activeElement===root))){e.preventDefault();fs[e.shiftKey?fs.length-1:0]?.focus()}return
  }
  if(mirror.key(e))return;
  if(e.target===states&&e.key!=="Escape"){e.stopPropagation();return}
  if(reading){
   if(e.key==="Escape")leaveBook();
   else if(["ArrowRight","PageDown"].includes(e.key))readerStep(1);
   else if(["ArrowLeft","PageUp"].includes(e.key))readerStep(-1);
   else return;
   e.preventDefault();e.stopImmediatePropagation();return
  }
  if(e.key==="Escape"){
   if(!quiz.hidden)stopQuiz();else if(!menu.hidden)menu.hidden=true;else if(!shelf.hidden)toggle(false);else if(input.value||filter!=="全部"){input.value="";filter="全部";refresh()}else if(tableMode&&(zoom||watch||orbit||lift)){resetView();tips()}else if(tableMode&&!light)setTable(false);else motion.exit(close)
  }else if(!quiz.hidden){return}else if(e.target===input){
   if(e.key!=="Enter"){e.stopPropagation();return}
   toggle(false)
  }else if(tableMode&&["ArrowUp","ArrowDown","Home"].includes(e.key)){
   if(e.key==="Home")resetView();else dolly(e.key==="ArrowDown"?1:0);tips()
  }else if(tableMode&&e.key==="Enter"&&e.target===root){open("detail")
  }else if((e.key==="/"||((e.ctrlKey||e.metaKey)&&e.key==="f")))input.focus();
  else if(e.key==="ArrowRight"||e.key==="ArrowLeft")step(e.key==="ArrowRight"?1:-1);
  else return;e.preventDefault();e.stopImmediatePropagation()
 },{capture:true,signal});
 const size=new ResizeObserver(rail);size.observe(track);
 // Start vault I/O before creating the renderer and its initial textures.
 root.focus({preventScroll:true});load();boot();
 return {close}
}
module.exports={createReadingRoom};
