"use strict";
const style=require("./reading-motion-style.js");
const SVG="http://www.w3.org/2000/svg";
const order=["auto","light","standard","high"];
const labels={auto:"自动",light:"轻量",standard:"标准",high:"精细"};
const ease="cubic-bezier(.19,.76,.24,1)";
const lift="cubic-bezier(.45,.01,.16,1)";
const release="cubic-bezier(.45,0,.83,.58)";
let instance=0;

// A conservative default. Report the actual choice, not an invented GPU score.
function motionProfile(value,device={},reduced=false) {
 const requested=order.includes(value)?value:"auto";
 const small=[device.hardwareConcurrency,device.deviceMemory].some(n=>Number.isFinite(n)&&n>0&&n<=4);
 const level=reduced?"light":requested==="auto"?(small?"light":"standard"):requested;
 return {requested,level,reduced:!!reduced}
}
function element(parent,tag,cls,value) {
 const node=parent.ownerDocument.createElement(tag);
 if(cls)node.className=cls;
 if(value!=null)node.textContent=value;
 parent.append(node);return node
}
function vector(parent,viewBox="0 0 24 24") {
 const node=parent.ownerDocument.createElementNS(SVG,"svg");
 node.setAttribute("viewBox",viewBox);node.setAttribute("aria-hidden","true");
 parent.append(node);return node
}
function stroke(svg,d,cls) {
 const p=svg.ownerDocument.createElementNS(SVG,"path");
 p.setAttribute("d",d);p.setAttribute("pathLength","100");
 if(cls)p.setAttribute("class",cls);
 svg.append(p);return p
}
function stop(group) {
 for(const a of group)a.cancel();
 group.clear()
}
function animate(group,node,frames,duration,easing=ease,delay=0,hold=false) {
 if(!duration||!node?.animate)return Promise.resolve();
 let a;
 try{a=node.animate(frames,{duration,delay,easing,fill:hold?"both":"backwards"})}
 catch(_){return Promise.resolve()}
 group.add(a);
 const done=()=>{group.delete(a)};
 return a.finished.then(done,done)
}

// Reassemble the same 24-unit emblem used on the archive's title bar. Each
// arc and each point is a separate stroke, with direction and timing of its own.
function emblem(parent) {
 const svg=vector(parent,"-4 -4 32 32"),pieces=[];
 const add=(d,cls,delay,time,transform,noDash=false)=>{
  const path=stroke(svg,d,cls);
  pieces.push({path,delay,time,transform,noDash})
 };
 const circle=["M12 3a9 9 0 0 1 9 9","M12 21a9 9 0 0 1-9-9","M3 12a9 9 0 0 1 9-9","M21 12a9 9 0 0 1-9 9"];
 const star=["M9 9 12 1 15 9","M15 15 12 23 9 15","M15 9 23 12 15 15","M9 15 1 12 9 9"];
 const spines=["M12 12 22 3","M12 12 2 21","M12 12 2 3","M12 12 22 21"];
 const shifts=["0 -2.7","0 2.7","2.7 0","-2.7 0"];
 for(let i=0;i<4;i++){
  add(circle[i],"rim",i*53,540,"rotate(-42deg) scale(1.37)");
  add(spines[i],"axis",125+i*43,410,"rotate(17deg) scale(.46)");
  const [x,y]=shifts[i].split(" ");
  add(star[i],"ray",264+i*52,465,"translate("+x+"px,"+y+"px) rotate(-9deg)")
 }
 add("M12 11.25 12.75 12 12 12.75 11.25 12Z","pin",0,307,"rotate(-92deg) scale(.24)",true);
 return pieces
}
// Cold WebGL initialization can block a frame for longer than the drawing.
// Advance just this emblem on the paint clock, capping a single missed step.
// Keep the browser's Bézier interpolation, and leave paused timelines alone.
function paceDrawing(token) {
 const win=token.status.ownerDocument.defaultView;
 if(!win?.requestAnimationFrame)return;
 const tracks=[...token.group].filter(a=>a.playState==="running"&&a.effect?.getComputedTiming)
  .map(a=>[a,a.effect.getComputedTiming().endTime]);
 if(!tracks.length)return;
 for(const [a] of tracks){a.pause();a.currentTime=0}
 let time=0,last=win.performance.now();
 function paint(now) {
  token.frame=0;
  time+=Math.min(75,Math.max(0,now-last));last=Math.max(now,last);
  let pending=false;
  for(const [a,end] of tracks){
   if(!token.group.has(a))continue;
   if(time>=end)a.finish();
   else{a.currentTime=time;pending=true}
  }
  if(pending)token.frame=win.requestAnimationFrame(paint)
 }
 token.frame=win.requestAnimationFrame(paint)
}
function assemble(status,profile,token) {
 const group=token.group;
 const body=element(status,"div","orr-assembly");
 const pieces=emblem(body);
 const title=element(body,"div","orr-seal-name","星穹档案馆");
 const message=element(body,"small","orr-seal-note","正在打开…");
 if(profile.reduced)return Promise.resolve();
 if(profile.level==="light"){
  return animate(group,body,[{opacity:0},{opacity:1}],154)
 }
 const scale=profile.level==="high"?1:.83;
 const jobs=pieces.map(({path,delay,time,transform,noDash})=>{
  const a={transform,opacity:noDash ? .3 : 0},b={transform:"none",opacity:1};
  if(!noDash){a.strokeDashoffset="100";b.strokeDashoffset="0"}
  return animate(group,path,[a,{offset:.4,opacity:1},b],time*scale,lift,delay*scale)
 });
 jobs.push(animate(group,title,[{opacity:0,translate:"0 7px"},{opacity:1,translate:"0 0"}],420*scale,ease,407*scale));
 paceDrawing(token);
 // The note is for a slow load. A ready stage never waits for this line.
 animate(group,message,[{opacity:0},{opacity:1}],310,ease,1050);
 return Promise.all(jobs)
}

// A panel can be destroyed synchronously on click. Keep a short-lived,
// non-interactive print of its old face for the outgoing half of a high-tier
// transition. Never re-request posters, copy a WebGL canvas or duplicate IDs.
function printPanel(node) {
 let budget=215;
 function copy(n) {
  if(n.nodeType===3)return n.cloneNode();
  if(n.nodeType!==1||--budget<0||n.hidden)return;
  if(n.localName==="img"){
   if(!n.complete||!n.naturalWidth)return;
   const c=n.ownerDocument.createElement("canvas");
   const limit=n.closest(".orr-quiz")?1152:390;
   const ratio=Math.min(1,limit/Math.max(n.naturalWidth,n.naturalHeight));
   c.width=Math.max(1,Math.round(n.naturalWidth*ratio));c.height=Math.max(1,Math.round(n.naturalHeight*ratio));
   const ctx=c.getContext("2d");if(!ctx)return;
   ctx.drawImage(n,0,0,c.width,c.height);
   const css=n.ownerDocument.defaultView.getComputedStyle(n);
   for(const k of ["position","width","height","inset","maxWidth","maxHeight","objectFit","objectPosition","filter","transformOrigin","transform","imageRendering"])c.style[k]=css[k];
   return c
  }
  const search=n.localName==="input"&&n.type==="search",picker=n.localName==="select";
  if(!search&&!picker&&!/^(div|label|span|strong|small|em|b|i|button|section|form|p|h[1-6]|a|svg|g|path|circle|rect|line|polyline|br)$/.test(n.localName))return;
  const out=n.cloneNode(false);
  for(const k of ["id","href","name","form","autofocus","action"])out.removeAttribute(k);
  if(search||picker||n.localName==="form")out.autocomplete="off";
  if(search){out.value=n.value;out.readOnly=true;out.tabIndex=-1}
  if(picker){
   // Preserve only the displayed caption and the natural width of the menu.
   // The print has no form association, focus or changes to feed back.
   element(out,"option",null,n.selectedOptions[0]?.label||"").selected=true;
   out.style.width=n.getBoundingClientRect().width+"px";out.tabIndex=-1;return out
  }
  for(const kid of n.childNodes){
   if(budget<0)break;
   const value=copy(kid);if(value)out.append(value)
  }
  return out
 }
 const copyRoot=copy(node);
 return budget<0?null:copyRoot
}
const panels=".orr-blurb,.orr-layers,.orr-pager,.orr-tools,.orr-bar,.orr-quiz,.orr-volume,.orr-shelf,[data-orr-panel]";
function visiblePanels(root,print) {
 const map=new Map();
 for(const node of root.querySelectorAll(panels)){
  if(node.hidden||node.closest("[hidden]")||node.parentElement.closest(panels))continue;
  const box=node.getBoundingClientRect();
  if(!box.width||!box.height||root.ownerDocument.defaultView.getComputedStyle(node).visibility==="hidden")continue;
  const key=node.getAttribute("aria-label")||"";
  let printout;
  if(print)try{printout=printPanel(node)}catch(_){}
  map.set(node,{key,box,printout,scroll:node.scrollTop})
 }
 return map
}
function changed(a,b) {
 return !b||a.key!==b.key||Math.abs(a.box.y-b.box.y)>32||Math.abs(a.box.x-b.box.x)>32
}
function fly(group,node,high,enter,delay=0) {
 if(node.classList.contains("orr-volume")){
  return Promise.all([...node.querySelectorAll(".orr-vbar,.orr-vfoot")].map(n=>fly(group,n,high,enter,delay)))
 }
 const offset=node.matches(".orr-quiz,.orr-shelf,[data-orr-panel]")?"-24px 0":node.matches(".orr-layers,.orr-vbar")?"0 -16px":"0 18px";
 const clear={opacity:0},solid={opacity:1};
 if(high){clear.translate=offset;solid.translate="0 0"}
 return animate(group,node,enter?[clear,solid]:[solid,clear],high?(enter?315:182):168,enter?ease:release,delay,!enter)
}
function transitions(root,signal,profile) {
 const group=new Set();
 let detached,nested=false;
 function clear(){
  stop(group);detached?.remove();detached=null
 }
 function enter(){
  const mode=profile();
  if(mode.reduced||mode.level==="light")return;
  const high=mode.level==="high";
  let i=0;
  for(const node of visiblePanels(root,false).keys())fly(group,node,high,true,high?i++*33:0)
 }
 function swap(fn) {
  const mode=profile();
  if(signal.aborted)return;
  if(nested||root.dataset.scene!=="ready"||mode.reduced||mode.level==="light")return fn();
  clear();
  const high=mode.level==="high",oldClass=root.className;
  const wasReading=root.classList.contains("orr-reading");
  const wash=high&&!wasReading?root.querySelector(":scope>.orr-wash"):null;
  const prior=wash&&root.ownerDocument.defaultView.getComputedStyle(wash).backgroundImage;
  const before=visiblePanels(root,high);
  nested=true;
  let value;
  try{value=fn()}finally{nested=false}
  if(signal.aborted)return value;
  const after=visiblePanels(root,false);
  // The book already takes over the original cover. Don't create a second
  // copy behind its material transition, even for a single frame.
  const outgoing=[...before].filter(([node,old])=>old.printout&&changed(old,after.get(node)));
  if(outgoing.length&&!root.classList.contains("orr-reading")){
   const holder=detached=element(root,"div","orr-echo");
   holder.inert=true;holder.setAttribute("aria-hidden","true");
   const shadow=holder.attachShadow({mode:"closed"});
   const css=[...root.querySelectorAll(":scope > style")].map(n=>n.textContent).join("\n");
   const inner=element(shadow,"div",oldClass);
   inner.dataset.scene="ready";inner.dataset.orrMotion=mode.level;
   element(shadow,"style",null,css+require("./reading-quiz-style.js")+
    ".bm-orrery{position:absolute!important;background:none!important}.bm-orrery,.bm-orrery *{transition:none!important;animation:none!important;pointer-events:none!important;-webkit-app-region:no-drag!important}");
   if(wash&&prior!==root.ownerDocument.defaultView.getComputedStyle(wash).backgroundImage){
    const previous=element(inner,"div","orr-wash");previous.style.backgroundImage=prior;
    animate(group,previous,[{opacity:1},{opacity:0}],182,release,0,true);
    animate(group,wash,[{opacity:0},{opacity:1}],225,ease,66)
   }
   Promise.all(outgoing.map(([,old])=>{
    inner.append(old.printout);old.printout.scrollTop=old.scroll;
    return fly(group,old.printout,true,false)
   })).then(()=>{holder.remove();if(detached===holder)detached=null})
  }
  // Keep two lines of legible text out of the same space. On a book return
  // the running title and page buttons occupy the incoming controls' bounds.
  if(wasReading&&high&&!root.classList.contains("orr-reading")){
   animate(group,root.querySelector(".orr-top"),[{opacity:0},{opacity:1}],182,ease,151)
  }
  let i=0;
  for(const [node,state] of after)if(changed(state,before.get(node))){
   const r=state.box;
   const overlap=outgoing.some(([,o])=>o.box.x<r.right&&o.box.right>r.x&&o.box.y<r.bottom&&o.box.bottom>r.y);
   const delay=overlap||node.matches(".orr-volume")?163:40;
   fly(group,node,high,true,high?delay+i++*18:0)
  }
  return value
 }
 return {clear,swap,enter}
}

// A window can move to a monitor with a different pixel density while
// keeping the same CSS dimensions. A ResizeObserver alone misses that.
function followDensity(win,signal,refresh){
 if(signal.aborted)return;
 let query,density;
 function listen(){
  density=win.devicePixelRatio||1;
  query=win.matchMedia("(resolution: "+density+"dppx)");
  query.addEventListener("change",sync)
 }
 function sync(){
  if(signal.aborted||(win.devicePixelRatio||1)===density)return;
  query.removeEventListener("change",sync);
  listen();
  refresh()
 }
 listen();
 win.addEventListener("resize",sync,{signal});
 signal.addEventListener("abort",()=>query.removeEventListener("change",sync),{once:true})
}

function mountMotion({root,top,theme,read,write,signal,onChange}) {
 const doc=root.ownerDocument,win=doc.defaultView;
 const media=win.matchMedia("(prefers-reduced-motion: reduce)");
 const settings=element(root,"style",null,style);
 let profile=motionProfile(read("motion"),win.navigator,media.matches);
 let seal=null,leaving=false,menuEpoch=0,remember=true;
 const change=transitions(root,signal,()=>profile);
 const menuGroup=new Set(),outGroup=new Set();
 const trigger=element(top,"button","orr-motion-toggle");top.insertBefore(trigger,theme);
 trigger.type="button";trigger.dataset.act="motion";trigger.setAttribute("aria-label","动效");
 trigger.setAttribute("aria-haspopup","menu");
 trigger.setAttribute("aria-expanded","false");
 stroke(vector(trigger),"M2.5 17a10 10 0 1 1 19 0 M5.5 9l1.4 1.3 M12 6.5V9 M12 15l6-5 M12 13.5a1.5 1.5 0 1 0 .01 0");
 element(trigger,"span",null,"动效");
 const menu=element(root,"div","orr-motion-menu");menu.hidden=true;menu.inert=true;
 menu.id="orr-motion-"+(++instance);menu.setAttribute("role","menu");menu.setAttribute("aria-label","动效档位");
 trigger.setAttribute("aria-controls",menu.id);
 const head=element(menu,"div","orr-motion-head");element(head,"strong",null,"动效");
 const actual=element(head,"small");
 const help={auto:"按设备配置选择",light:"简化水流和转场",standard:"兼顾流畅与细节",high:"丰富水花和界面动效"};
 const choices=order.map(id=>{
  const b=element(menu,"button");b.type="button";b.tabIndex=-1;b.dataset.motion=id;
  b.setAttribute("role","menuitemradio");
  element(b,"span",null,labels[id]);element(b,"small",null,help[id]);
  stroke(vector(b),"M4 12l5 5L20 6");
  b.addEventListener("click",()=>{
   if(menu.inert)return;
   if(id!==profile.requested){
    write("motion",id);remember=read("motion")===id;update(id)
   }
   dismiss(true)
  },{signal});
  return b
 });
 function sync() {
  const label=labels[profile.requested],current=labels[profile.level];
  root.dataset.orrMotion=profile.level;
  root.toggleAttribute("data-orr-reduced",profile.reduced);
  const note=!remember?"仅本次生效":profile.reduced?"已按系统减少动态":"当前使用"+current;
  actual.textContent=note;
  trigger.title="动效 · "+label+"（"+note+"）";
  choices.forEach((b,i)=>b.setAttribute("aria-checked",String(order[i]===profile.requested)));
  choices[0].querySelector("small").textContent=profile.reduced?"跟随系统减少动态":help.auto
 }
 function update(id) {
  profile=motionProfile(id,win.navigator,media.matches);
  sync();change.clear();
  if(profile.reduced){
   if(seal)stop(seal.group);
   stop(menuGroup);stop(outGroup)
  }
  onChange?.(profile)
 }
 function selected(){return choices[order.indexOf(profile.requested)]}
 function open() {
  if(leaving||seal?.pending)return;
  ++menuEpoch;stop(menuGroup);menu.hidden=false;menu.inert=false;menu.removeAttribute("aria-hidden");
  trigger.setAttribute("aria-expanded","true");
  selected().focus({preventScroll:true});
  if(!profile.reduced&&profile.level!=="light")animate(menuGroup,menu,
   [{opacity:0,translate:"0 -8px"},{opacity:1,translate:"0 0"}],profile.level==="high"?238:158)
 }
 function dismiss(focus) {
  if(menu.inert)return;
  const epoch=++menuEpoch;
  stop(menuGroup);
  trigger.setAttribute("aria-expanded","false");
  if(focus)trigger.focus({preventScroll:true});
  menu.inert=true;menu.setAttribute("aria-hidden","true");
  if(profile.reduced||profile.level==="light"){menu.hidden=true;return}
  animate(menuGroup,menu,[{opacity:1,translate:"0 0"},{opacity:0,translate:"0 -6px"}],132,release).then(()=>{
   if(epoch===menuEpoch)menu.hidden=true
  })
 }
 trigger.addEventListener("click",()=>menu.inert?open():dismiss(true),{signal});
 const outside=e=>{if(!menu.inert&&!menu.contains(e.target)&&!trigger.contains(e.target))dismiss(false)};
 doc.addEventListener("pointerdown",outside,{capture:true,signal});
 doc.addEventListener("focusin",outside,{capture:true,signal});
 win.addEventListener("blur",()=>dismiss(false),{signal});
 media.addEventListener("change",()=>update(profile.requested),{signal});
 followDensity(win,signal,()=>onChange?.(profile));
 sync();
 function key(e) {
  if(e.isComposing)return false;
  const handled=()=>{e.preventDefault();e.stopImmediatePropagation();return true};
  if(leaving)return handled();
  if(seal?.pending){
   if(["Escape","F10"].includes(e.key)||e.target?.closest?.(".orr-window-strip"))return false;
   if(e.key==="Tab")top.querySelector("[data-act=exit]")?.focus({preventScroll:true});
   if(e.target?.closest?.("[data-act=exit]")&&["Enter"," "].includes(e.key))return false;
   return handled()
  }
  if(menu.inert){
   if(e.target===trigger&&["ArrowDown","ArrowUp"].includes(e.key)){open();return handled()}
   return false
  }
  if(e.key==="Escape"){dismiss(true);return handled()}
  if(e.key==="Tab"){dismiss(true);return false}
  const i=choices.indexOf(doc.activeElement);
  if(e.key==="Enter"||e.key===" "){(choices[i]||selected()).click();return handled()}
  const offset={ArrowLeft:-1,ArrowUp:-1,ArrowDown:1,ArrowRight:1}[e.key];
  const target=e.key==="Home"?0:e.key==="End"?choices.length-1:offset?(i+offset+choices.length)%choices.length:-1;
  if(target>=0){choices[target].focus({preventScroll:true});return handled()}
  // Suppress archive shortcuts while choosing, keeping the browser's own controls.
  return !e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key!=="F10"?handled():false
 }

 function unlock(token){
  for(const node of token.locked)node.inert=false;
  token.locked.length=0;
  root.removeAttribute("aria-busy");delete root.dataset.orrOpening
 }
 function fail(){
  if(!seal)return;
  const token=seal;seal=null;
  if(token.frame)win.cancelAnimationFrame(token.frame);
  token.finish?.();stop(token.group);unlock(token);
  token.status.classList.remove("orr-seal","orr-lifting");token.status.replaceChildren();token.status.hidden=true
 }
 function intro(status) {
  fail();dismiss(false);change.clear();
  const token=seal={status,pending:true,group:new Set(),locked:[]};
  root.dataset.orrOpening="true";root.setAttribute("aria-busy","true");
  for(const node of [...root.children,...top.children]){
   if(node===top||node===status||node.inert||node.matches("style,.orr-window-strip,.orr-window-edge,[data-act=exit]"))continue;
   token.locked.push(node);node.inert=true
  }
  status.hidden=false;status.classList.add("orr-seal");status.replaceChildren();
  if(profile.reduced||!win.requestAnimationFrame)return assemble(status,profile,token);
  // WebGL context creation can take longer than the emblem itself. Start
  // the clock on a rendered frame, not in the click task before that work.
  return new Promise(resolve=>{
   token.finish=resolve;
   token.frame=win.requestAnimationFrame(()=>{
    token.frame=0;
    if(token!==seal)return resolve();
    assemble(status,profile,token).then(resolve,resolve)
   })
  })
 }
 function reveal() {
  if(!seal||!seal.pending||signal.aborted)return;
  const token=seal;token.pending=false;
  unlock(token);change.enter();
  const high=profile.level==="high";
  if(profile.reduced||profile.level==="light"){fail();return}
  const body=token.status.querySelector(".orr-assembly");
  token.status.classList.add("orr-lifting");
  animate(token.group,body,[{opacity:1,scale:1},{opacity:0,scale:high?1.12:1.04}],high?230:156,lift,0,true);
  animate(token.group,token.status,[{opacity:1},{opacity:0}],high?262:215,ease).then(()=>{
   if(seal===token)fail()
  })
 }
 function exit(close) {
  if(leaving||signal.aborted)return;
  if(doc.hidden||profile.reduced||profile.level==="light"||seal?.pending)return close();
  leaving=true;root.dataset.orrLeaving="true";
  dismiss(false);change.clear();
  const high=profile.level==="high";
  if(high)for(const node of visiblePanels(root,false).keys())fly(outGroup,node,true,false);
  doc.addEventListener("visibilitychange",()=>{if(doc.hidden)stop(outGroup)},{signal});
  animate(outGroup,root,[{opacity:1},{opacity:0}],high?235:135,release).then(()=>{
   if(!signal.aborted)close()
  })
 }
 signal.addEventListener("abort",()=>{
  ++menuEpoch;
  fail();stop(menuGroup);stop(outGroup);change.clear();
  menu.remove();trigger.remove();settings.remove();
  delete root.dataset.orrMotion;delete root.dataset.orrLeaving;root.removeAttribute("data-orr-reduced")
 },{once:true});
 return {get profile(){return profile},key,intro,reveal,fail,swap:change.swap,exit}
}
module.exports={motionProfile,mountMotion,followDensity};
