"use strict";
// All resources are bundled. The browser opens only on explicit activation.
const url = "https://afdian.com/a/curelove";
const storageKey = "roxymi:shrine:local:v1";
const QR = require("../assets/support/curelove.png");
const icon = s => "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(s);
const cabinet = icon(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 276">
<defs><linearGradient id="wall" x2=".13" y2="1"><stop stop-color="#190f18"/><stop offset="1" stop-color="#542e25"/></linearGradient>
<linearGradient id="wood"><stop stop-color="#6f3e30"/><stop offset=".18" stop-color="#a35c38"/><stop offset=".8" stop-color="#7f422d"/><stop offset="1" stop-color="#512a28"/></linearGradient>
<linearGradient id="roof" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#905537"/><stop offset="1" stop-color="#422431"/></linearGradient>
<radialGradient id="light"><stop stop-color="#ffbd63" stop-opacity=".84"/><stop offset="1" stop-color="#f47921" stop-opacity="0"/></radialGradient>
<g id="post" stroke="#3f2321" fill="url(#wood)" stroke-width="2">
<path d="M57 52h25v166H57z"/><path fill="#552c27" d="M52 53h36v14H52zM52 193h36v14H52z"/>
<path stroke="#efb66b" d="M60 69v121M54 63h31M54 197h31"/><path stroke="#542a22" stroke-width=".8" d="M74 75q-6 43-1 64t-1 48M69 86l-2 53"/>
<path fill="#d59959" d="M70 112l5 10-5 10-5-10z"/></g></defs>
<ellipse cx="150" cy="251" rx="144" ry="20" opacity=".24" fill="#211221"/>
<g stroke="#361f21" stroke-width="2.6" stroke-linejoin="round">
<path d="M54 44h192v166H54z" fill="url(#wall)"/>
<path d="M76 193h148l15 19H61z" fill="#9d5833"/>
<ellipse cx="150" cy="184" rx="82" ry="50" fill="url(#light)" stroke="none"/>
<path d="M84 64h132v125H84z" fill="none" stroke="#ae6d38" stroke-width="1"/>
<path d="M91 89q20 0 20-19m78 0q0 19 20 19" stroke="#ce8a50" fill="none"/>
<use href="#post"/><use href="#post" transform="translate(300 0)scale(-1 1)"/>
<path d="M37 42h226v12H37zM49 55h202v7H49zM38 210h224v37H38z" fill="url(#wood)"/>
<path d="M24 41Q56 24 67 12h166q11 12 43 29zM22 40h256v9H22zM56 8h188v7H56zM26 205h248v10H26zM28 242h244v11H28z" fill="url(#roof)"/>
<path d="M26 42h248M31 207h238M59 10h182M32 244h236M45 220h210v16H45z" stroke-width="1.3" stroke="#efbd76" fill="none"/>
<path d="M106 16L85 39M194 16l21 23M150 16v22" stroke="#452929" stroke-width="1.4"/>
<path d="M150 32l6 11 10 5-10 5-6 11-6-11-10-5 10-5z" fill="#ebb772"/>
<path d="M150 37l4 11-4 11-4-11z" fill="#6bc2c6" stroke-width="1.3"/>
</g><g fill="#ffdf9d"><path d="M150 80l3 12 8 3-8 3-3 12-3-12-8-3 8-3z"/><circle cx="119" cy="124" r="1.5"/><circle cx="183" cy="114" r="2"/><circle cx="170" cy="134" r="1"/><circle cx="131" cy="107" r="1.3"/></g></svg>`);
const charm = icon(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 48">
<path d="M3 5Q42 10 81 5L79 21Q61 21 52 42Q42 46 32 42Q23 21 5 21Z" fill="#fffcf2" stroke="#876356" stroke-width="2"/>
<path d="M5 10Q42 16 79 10M8 17Q27 18 34 41M76 17Q57 18 50 41" stroke="#d6c8bf" stroke-width="2.5" fill="none"/>
<path d="M42 12Q26 1 34 17L41 14L38 21H40L42 15L45 21H47L43 14L50 17Q57 1 42 12Z" fill="#393344"/></svg>`);
function renderSupport(root,open) {
 if (root.querySelector(".rx-support")) return;
 const doc=root.ownerDocument, win=doc.defaultView;
 const el=(parent,tag,cls,text)=>{
  const elem=doc.createElement(tag);if(cls)elem.className=cls;
  if(text)elem.textContent=text;parent.appendChild(elem);return elem;
 };
 const body=el(root,"section","rx-support");
 el(body,"style","",`
.rx-support{container-type:inline-size;width:100%;min-width:0;color:var(--bm7-ink,var(--text-normal));max-width:840px;margin:0 auto;line-height:1.65;font-size:14px}
.rx-support .rx-layout{display:grid;grid-template-columns:minmax(220px,1fr) minmax(210px,282px);gap:clamp(18px,4cqw,44px);align-items:center;padding-block:14px}
.rx-support .rx-scene{position:relative;max-width:380px;margin:0 auto;isolation:isolate;background:radial-gradient(ellipse,#f7bd7748,transparent 68%);aspect-ratio:300/276}
.rx-support .rx-scene img{width:100%;display:block;pointer-events:none;user-select:none}
.rx-support h2{font-size:23px;margin:0 0 10px;color:inherit}
.rx-support p{margin:4px 0 10px;line-height:1.7}
.rx-support .rx-note{font-size:13px;color:var(--bm7-ink-2,var(--text-muted))}
.rx-support .rx-scan{text-align:center}
.rx-support .rx-qr{background:white;width:100%;max-width:270px;border-radius:16px;box-shadow:0 8px 36px #2c194915;display:block;margin:0 auto 18px}
.rx-support .rx-actions{display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:8px}
.rx-support button.rx-item{position:absolute;left:50%;top:65%;padding:0!important;border:none!important;min-width:0;min-height:0;height:auto!important;width:28%;background:none!important;box-shadow:none!important;cursor:grab;transform:translate(-50%,-50%) rotate(var(--tilt));touch-action:none;filter:drop-shadow(0 3px 2px #170b2388)}
.rx-support .rx-item:focus-visible{outline:2px solid #ffbe74}
.rx-support .rx-action{padding:7px 16px;height:auto;border-radius:9px;font-size:14px;cursor:pointer}
.rx-support .rx-link{background:#415782!important;color:#fff!important;border:1px solid #a9b9d9!important}
.rx-support .rx-mark{min-height:26px;text-align:center;font-size:13px}
.rx-support .rx-undo{border:none!important;color:inherit!important;box-shadow:none!important;background:none!important;text-decoration:underline;cursor:pointer}
@container(max-width:540px){.rx-support .rx-layout{grid-template-columns:1fr}.rx-support .rx-scene{max-width:250px}.rx-support .rx-qr{max-width:242px}}
`);
 el(body,"h2","","支持作者");
 el(body,"p","","如果你喜欢用洛琪米整理收藏，欢迎支持我继续维护它。谢谢你把喜欢的作品留在这里。");
 const row=el(body,"div","rx-layout"),left=el(row,"div"),scene=el(left,"div","rx-scene");
 const art=el(scene,"img");art.src=cabinet;art.alt="御神体神龛";
 const label=el(left,"div","rx-mark");label.setAttribute("aria-live","polite");
 const controls=el(left,"div","rx-actions");
 const btn=(parent,c,t,fn)=>{const b=el(parent,"button",c,t);b.type="button";b.onclick=fn;return b};
 const right=el(row,"div","rx-scan"),card=el(right,"img","rx-qr");
 card.src=QR;card.alt="微信或支付宝扫一扫，打开 Curelove 的爱发电主页";
 btn(right,"rx-action rx-link","前往爱发电 ↗",()=>open(url));
 el(right,"p","rx-note","微信 / 支付宝扫码 · 完全自愿");
 const note=el(body,"p","rx-note","所有功能均免费。赞助后，可以往御神体神龛里投入一条胖次，留作纪念。次数只保存在这台设备上，不会扣款或核验订单。");
 let count=0n,canSave=true;
 try{const v=win.localStorage.getItem(storageKey);if(/^\d+$/.test(v))count=BigInt(v)}catch{canSave=false}
 const reduced=()=>win.matchMedia("(prefers-reduced-motion: reduce)").matches||!!root.closest('[data-bm7-motion="off"],[data-bm7-motion="none"]');
 function place(i,animate){
  const item=btn(scene,"rx-item","",()=>{if(!moved)home(true)});
  item.setAttribute("aria-label","放回神龛");
  const pic=el(item,"img");pic.src=charm;pic.alt="";
  const x=50+(i?Math.sin(i*2.4)*Math.min(32,9+i*1.4):0),y=65-i*1.93;
  item.style.setProperty("--tilt",Math.round(Math.sin(i*7)*15)+"deg");
  let moved=false,drag=null;
  function home(fx){
   const a=item.getBoundingClientRect();
   item.style.left=x+"%";item.style.top=y+"%";
   const b=item.getBoundingClientRect();
   if(fx&&!reduced()){
    item.animate([{translate:(a.left-b.left)+"px "+(a.top-b.top)+"px"},{translate:"0 -6px",offset:.82},{translate:"0 0"}],{duration:415,easing:"ease-out"});
    art.animate([{filter:"brightness(1)"},{filter:"brightness(1.36)"},{filter:"brightness(1)"}],{duration:570});
   }
  }
  if(animate)item.style.top="10%";home(animate);
  item.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   item.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];moved=false;
   item.getAnimations().forEach(a=>a.cancel());item.style.zIndex="3";
  };
  item.onpointermove=e=>{
   if(!drag||!item.hasPointerCapture(e.pointerId))return;
   if(Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<3&&!moved)return;
   moved=true;const r=scene.getBoundingClientRect();
   item.style.left=Math.max(14,Math.min(86,(e.clientX-r.left)*100/r.width))+"%";
   item.style.top=Math.max(10,Math.min(91,(e.clientY-r.top)*100/r.height))+"%";
  };
  item.onlostpointercapture=()=>{drag=null;item.style.zIndex="";if(moved&&Math.abs(parseFloat(item.style.left)-50)<21&&Math.abs(parseFloat(item.style.top)-61)<25)home(true)};
  item.onkeydown=e=>{if(e.key==="Enter"||e.key===" ")moved=false};
 }
 function paint(fx){
  scene.querySelectorAll("button").forEach(n=>n.remove());
  const n=Number(count>24n?24n:count);
  for(let i=0;i<n;i++)place(i,fx&&i===n-1);
  undo.disabled=!count;
  label.textContent=(canSave?"本机纪念":"本次纪念")+" · "+count+" 条"+(count>24n?"（展示最近 24 条）":"");
  if(!canSave)note.textContent="存储不可用，纪念只在当前页面保留。完全自愿，不会扣款或核验订单。";
 }
 function change(step){
  if(count+step<0n)return;count+=step;
  try{win.localStorage.setItem(storageKey,String(count))}catch{canSave=false}
  paint(step>0n);
 }
 btn(controls,"rx-action","投入一条胖次",()=>change(1n));
 const undo=btn(controls,"rx-undo","撤回一条",()=>change(-1n));
 paint(false);
}
module.exports={renderSupport};
