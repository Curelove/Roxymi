"use strict";
// The gallery covers the normal desktop title bar. Retain the existing
// window bridge so maximize respects the taskbar and restores normal bounds.
function windowControls(root,signal){
 const bridge=globalThis.__BANGUMI_STANDALONE_BRIDGE__;
 if(!bridge?.toggleMaximizeWindow)return;
 const strip=document.createElement('div');
 strip.className='orr-window-strip';strip.setAttribute('role','group');strip.setAttribute('aria-label','窗口操作');
 const css=document.createElement('style');
 css.textContent=`
 .bm-orrery .orr-window-strip{position:absolute;inset:0 0 auto;z-index:9000;background:#fbfaf7;color:#26354a;display:flex;align-items:center;justify-content:end;box-shadow:0 3px 13px #13233625;transform:translateY(-110%);visibility:hidden;transition:transform .2s ease,visibility .2s;height:36px;padding:0 8px;gap:4px}
 .bm-orrery.orr-night .orr-window-strip{background:#222a3d;color:#ede7dc}
 .bm-orrery .orr-window-strip.visible{transform:translateY(0);visibility:visible}
 .bm-orrery .orr-window-strip div{font-size:13px;letter-spacing:.05em;line-height:34px;flex:1;margin-left:15px;app-region:drag;-webkit-app-region:drag}
 .bm-orrery .orr-window-strip button{display:flex;gap:7px;align-items:center;justify-content:center;font-size:13px;line-height:1;color:inherit;outline-offset:-2px;min-width:60px;padding:0 12px;height:30px;background:none;border:0;border-radius:4px;-webkit-app-region:no-drag}
 .bm-orrery .orr-window-strip button:hover,.bm-orrery .orr-window-strip button:focus-visible{background:#869fbb40}
 @media(prefers-reduced-motion:reduce){.bm-orrery .orr-window-strip{transition:none}}
 `;
 const grip=document.createElement('div');grip.textContent='Bangumi Manager';strip.append(css,grip);
 function button(text,fn){
  const el=document.createElement('button');el.type='button';el.textContent=text;el.onclick=fn;strip.append(el);return el
 }
 let max=false,busy=false,timer,delay,keyboard=false;
 const reflect=state=>{
  if(signal.aborted||typeof state?.isMaximized!=='boolean')return;
  max=state.isMaximized;
  expand.textContent=max?'还原窗口':'最大化窗口';
  expand.setAttribute('aria-label',expand.textContent)
 };
 button('最小化',()=>bridge.minimizeWindow?.());
 const expand=button('最大化窗口',async()=>{
  if(busy)return;busy=true;
  try{await bridge.toggleMaximizeWindow();reflect(await bridge.getWindowState())}
  finally{busy=false}
 });
 expand.dataset.act='window-size';
 const off=bridge.onWindowStateChange?.(reflect);
 bridge.getWindowState?.().then(reflect).catch(()=>{});
 root.append(strip);
 function show(){clearTimeout(timer);strip.classList.add('visible')}
 function hide(){clearTimeout(timer);timer=setTimeout(()=>{if(!strip.matches(':hover')&&!(keyboard&&strip.matches(':focus-within')))strip.classList.remove('visible')},225)}
 function move(e){
  if(e.buttons||e.pointerType==='touch')return;
  keyboard=false;
  if(e.clientY<=9){if(!delay)delay=setTimeout(show,95)}
  else{clearTimeout(delay);delay=0}
  if(e.clientY<38)clearTimeout(timer);else if(strip.classList.contains('visible'))hide()
 }
 root.addEventListener('pointermove',move,{signal});
 root.addEventListener('pointerleave',()=>{clearTimeout(delay);delay=0;hide()},{signal});
 strip.addEventListener('pointerenter',show,{signal});
 strip.addEventListener('pointerleave',hide,{signal});
 strip.addEventListener('focusout',hide,{signal});
 window.addEventListener('keydown',e=>{
  if(e.key==='F10'&&!e.shiftKey&&!e.ctrlKey&&!e.altKey){e.preventDefault();keyboard=true;show();expand.focus()}
  if(e.key==='Escape'&&strip.classList.contains('visible')){e.preventDefault();e.stopImmediatePropagation();root.focus();strip.classList.remove("visible")}
 },{capture:true,signal});
 signal.addEventListener('abort',()=>{clearTimeout(delay);clearTimeout(timer);off?.()},{once:true})
}
module.exports={windowControls};
