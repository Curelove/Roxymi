"use strict";
// All resources are bundled. The browser opens only on explicit activation.
const url = "https://afdian.com/order/create?plan_id=6227a234042011f2946b525400c8052f&product_type=0";
const { drawCode } = require("./mobile-episode-share");
const { cabinet, charm }=require("./support-art");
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
.rx-support .rx-plan{font-size:13px;text-align:left;text-wrap:pretty}
.rx-support .rx-qr{background:white;width:100%;max-width:246px;height:auto;image-rendering:pixelated;border-radius:12px;box-shadow:0 8px 36px #2c194915;display:block;margin:0 auto 18px}
.rx-support .rx-plan{margin:12px auto 0;max-width:30em;line-height:1.7}
.rx-support .rx-scan h3{font-size:16px;color:inherit;margin:0 0 10px}
.rx-support .rx-guide{border-left:2px solid #8295bd;padding:0 0 0 12px;margin:9px 0 14px;font-size:13px}
.rx-support .rx-guide summary{cursor:pointer;font-weight:600}
.rx-support .rx-guide p{margin:.25em 0 .6em}
.rx-support .rx-guide details{margin:.4em 0}
.rx-support .rx-guide button{font-size:13px;padding:4px 10px}
.rx-support .rx-action{white-space:normal;line-height:1.45;overflow-wrap:anywhere;max-width:100%}
.rx-support .rx-scan{align-self:start;padding-top:8px}
.rx-support .rx-scan .rx-plan strong{color:var(--bm7-ink,var(--text-normal))}
.rx-support .rx-code-row .rx-code{padding-inline:5px;max-width:100%;min-width:0}
.rx-support .rx-actions{display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:8px}
.rx-support button.rx-item{position:absolute;left:50%;top:65%;padding:0!important;border:none!important;min-width:0;min-height:0;height:auto!important;width:28%;background:none!important;box-shadow:none!important;cursor:grab;transform:translate(-50%,-50%) rotate(var(--tilt));touch-action:none;filter:drop-shadow(0 3px 2px #170b2388)}
.rx-support .rx-item:focus-visible{outline:2px solid #ffbe74}
.rx-support .rx-action{padding:7px 16px;height:auto;border-radius:9px;font-size:14px;cursor:pointer}
.rx-support .rx-link{background:#415782!important;color:#fff!important;border:1px solid #a9b9d9!important}
.rx-support [hidden]{display:none!important}
.rx-support .rx-layout>*{min-width:0}
.rx-support .rx-claim-sheet{text-align:left;line-height:1.62;overflow-wrap:anywhere}
.rx-support .rx-claim-sheet h3{margin:.25em 0;font-size:17px;color:inherit}
.rx-support .rx-claim-sheet p{margin:.68em 0}
.rx-support .rx-claim-sheet .rx-note{font-size:13px}
.rx-support .rx-code-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.rx-support .rx-code-row .rx-code,.rx-support .rx-proof{min-width:0;box-sizing:border-box;width:100%;font:13px/1.5 Consolas,monospace;letter-spacing:0;border-radius:8px;color:inherit;background:color-mix(in srgb,currentColor 4%,transparent);border:1px solid color-mix(in srgb,currentColor 20%,transparent);padding:8px;user-select:text}
.rx-support .rx-code-row .rx-code{flex:1 1 235px;height:36px}
.rx-support .rx-proof{display:block;resize:vertical;min-height:85px;overflow-wrap:anywhere;word-break:break-all}
.rx-support .rx-claim-sheet .rx-actions{justify-content:flex-start}
.rx-support .rx-claim-sheet [role=status]{min-height:20px}
.rx-support .rx-mark{min-height:26px;text-align:center;font-size:13px}
.rx-support .rx-undo{border:none!important;color:inherit!important;box-shadow:none!important;background:none!important;text-decoration:underline;cursor:pointer}
@container(max-width:540px){.rx-support .rx-layout{grid-template-columns:1fr}.rx-support .rx-scene{max-width:250px}.rx-support .rx-qr{max-width:246px}}
`);
 el(body,"h2","","支持作者");
 el(body,"p","","追番、收藏与同步等功能免费。如果你喜欢洛琪米，欢迎支持我继续维护它。想领取像素纪念，可以先取码再赞助。");
 const row=el(body,"div","rx-layout"),left=el(row,"div"),scene=el(left,"div","rx-scene");
 const art=el(scene,"img");art.src=cabinet;art.alt="御神体神龛";
 const label=el(left,"div","rx-mark");label.setAttribute("aria-live","polite");
 const controls=el(left,"div","rx-actions");
 const btn=(parent,c,t,fn)=>{const b=el(parent,"button",c,t);b.type="button";b.onclick=fn;return b};
 const right=el(row,"div","rx-scan"),caption=el(right,"h3");
 const card=el(right,"canvas","rx-qr");
 const purpose=el(right,"p","rx-note");
 const scanActions=el(right,"div","rx-actions");
 const toPlan=btn(scanActions,"rx-action rx-link","打开 Roxymi赞助 ↗",()=>open(url));
 const phone=btn(scanActions,"rx-action rx-phone","手机取码",()=>{
  if(phone.getAttribute("aria-pressed")==="true"){showPlan();return}
  const value=form.querySelector(".rx-code")?.value;
  if(!/^RX1-[0-9A-F]{24}$/.test(value))return;
  drawCode(card,value);
  caption.textContent="手机取码 · 纯文字";
  card.setAttribute("aria-label","本机领取码二维码");
  purpose.textContent="扫一扫后复制文字，再切回方案码。此码不会付款，请勿公开。";
  toPlan.hidden=true;phone.textContent="切回方案码";phone.setAttribute("aria-pressed","true");
  caption.scrollIntoView({block:"nearest"});
 });
 const plan=el(right,"p","rx-plan");
 el(plan,"strong","","Roxymi赞助 · 5 元/月");
 el(plan,"br");
 plan.appendChild(doc.createTextNode("这是洛琪米的专用入口。若出现多个金额或咖啡选项，请先退出，再从这里进入。已付款请勿重复支付。"));
 function showPlan(){
  drawCode(card,url);
  caption.textContent="扫码支持洛琪米";
  purpose.textContent="扫码直达爱发电，仅限本项目。";
  card.setAttribute("aria-label","Roxymi赞助 · 爱发电专属订单二维码");
  toPlan.hidden=false;phone.textContent="手机取码";phone.setAttribute("aria-pressed","false");
 }
 const receipt=require("./support-receipt");
 const note=el(body,"p","rx-note");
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
 let revision=0;
 const form=el(left,"div","rx-claim-sheet");
 const status=el(form,"p","rx-note");
 status.setAttribute("role","status");
 function panel(active){
  scene.hidden=label.hidden=controls.hidden=active;
  form.hidden=!active;
  phone.hidden=!active;
  showPlan();
 }
 function render(earned){
  revision++;
  panel(false);
  controls.replaceChildren();
  form.replaceChildren();
  scene.querySelectorAll("button").forEach(n=>n.remove());
  label.textContent=earned?"已领取 · 像素纪念":"像素纪念";
  note.textContent=earned
   ?"展开二维馆右下角的内置像素看板娘，开启完整动效，快速轻点五下试试。"
   :"「Roxymi赞助」实付核验后可领取纪念。若误付为自选金额，请先联系作者。";
  if(!earned){
   btn(controls,"rx-action rx-claim rx-link","领取赞助纪念",showForm);
   return;
  }
  place(0,true);
  btn(controls,"rx-action rx-undo","移除本机回执",()=>{
   controls.replaceChildren();
   label.textContent="移除后，需重新粘贴原回执。";
   btn(controls,"rx-action","取消",()=>render(true));
   const remove=btn(controls,"rx-action rx-remove","确认移除",async()=>{
    remove.disabled=true;
    try{await receipt.remove(win);render(false)}
    catch{label.textContent="未能移除，请重试。";remove.disabled=false}
   });
  });
 }
 async function showForm(){
  const rev=++revision;
  form.replaceChildren();
  panel(true);
  el(form,"h3","","领取赞助纪念");
  el(form,"p","rx-note","先复制本机领取码。用手机操作时，可选「手机取码」。");
  const line=el(form,"div","rx-code-row");
  const code=el(line,"input","rx-code");
  code.readOnly=true;code.setAttribute("aria-label","本机领取码");code.placeholder="正在准备…";
  const copy=btn(line,"rx-action rx-copy","复制",async()=>{
   try{await win.navigator.clipboard.writeText(code.value);status.textContent="已复制。付款前可粘贴到留言，付款后可发给作者。"}
   catch{code.select();status.textContent="已选中领取码，请手动复制。"}
  });
  status.textContent="";
  copy.disabled=phone.disabled=true;
  const guide=el(form,"div","rx-guide");
  el(guide,"strong","","还没付款");
  el(guide,"p","","从「Roxymi赞助」进入，把领取码粘贴到付款页的「留言」。只填一个码。");
  el(guide,"strong","","已经付款");
  el(guide,"p","","在「发电成功」页，点金额下方、分享右边的「私信」。没留言就用付款账号把领取码发给作者，已留下领取码就等作者回复。");
  const mistaken=el(guide,"details","rx-mistake");
  el(mistaken,"summary","","付成自选金额怎么办？");
  el(mistaken,"p","","不用再付。单笔实付满 5 元的自选金额，可用付款账号私信 Curelove，说明原本想支持洛琪米，附订单号和领取码。作者核对后可以补发纪念。咖啡和其他方案不适用。");
  const help=el(guide,"details");
  el(help,"summary","","关掉了成功页，或发不出私信？");
  el(help,"p","","用同一个付款账号登录，查看与 Curelove 的会话。首次发信如提示绑定手机或邮箱，请在爱发电完成绑定后再发。选错方案请先联系作者，无需重复付款。");
  btn(guide,"rx-action rx-inbox","打开爱发电私信 ↗",()=>open("https://afdian.com/message"));
  el(form,"strong","","收到作者回复后");
  el(form,"p","rx-note","把 RXM1. 开头的完整回执粘贴到这里。不要填写订单号、密码或验证码。");
  const box=el(form,"textarea","rx-proof");
  box.maxLength=180;box.rows=3;box.autocomplete="off";box.spellcheck=false;
  box.placeholder="粘贴以 RXM1. 开头的回执";box.setAttribute("aria-label","赞助回执");
  el(form,"p","rx-note","一笔订单对应当前应用的一份纪念。桌面版和插件分开保存，领取后离线可用。");
  const row=el(form,"div","rx-actions");
  btn(row,"rx-action rx-cancel","返回",()=>{render(false);controls.querySelector("button")?.focus()});
  const submit=btn(row,"rx-action rx-link rx-apply","验证回执",async()=>{
   if(!box.value.trim()){status.textContent="请先粘贴作者私信回复的 RXM1. 回执。";box.focus();return}
   if(/^RX1-/i.test(box.value.trim())){status.textContent="这是发给作者的领取码。请等作者回复 RXM1. 回执后再验证。";return}
   submit.disabled=true;status.textContent="正在本机核对…";
   try{
    const ok=await receipt.redeem(win,box.value);
    if(rev!==revision)return;
    if(ok){
     box.value="";render(true);
     scene.querySelector("button")?.focus({preventScroll:true});
    } else status.textContent="未通过。请核对回执是否完整，并在生成领取码的应用里领取。";
   }catch{status.textContent="本机存储暂时不可用，请保留回执后重试。"}
   finally{submit.disabled=false}
  });
  submit.disabled=true;
  form.appendChild(status);status.textContent="";
  try{
   const request=await receipt.requestCode(win);
   if(rev!==revision)return;
   code.value=request;copy.disabled=submit.disabled=phone.disabled=false;
   code.focus({preventScroll:true});
  }catch{code.placeholder="暂不可用";status.textContent="当前窗口无法保存纪念，请用桌面版或主窗口打开。"}
 }
 panel(false);
 label.textContent="正在查看本机纪念…";
 receipt.verified(win).then(render);
}
module.exports={renderSupport};
