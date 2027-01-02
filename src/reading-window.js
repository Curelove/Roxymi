"use strict";
// The gallery covers the normal desktop title bar. Retain the existing
// window bridge so maximize respects the taskbar and restores normal bounds.
function windowControls(root,signal){
 const bridge=globalThis.__BANGUMI_STANDALONE_BRIDGE__;
 if(!bridge?.toggleMaximizeWindow)return;
 // Electron consumes pointer events inside a native caption. Reserve a thin
 // client band below the resize border for revealing the window controls.
 const edge=document.createElement('div');
 edge.className='orr-window-edge';edge.setAttribute('aria-hidden','true');
 root.querySelector('.orr-top').append(edge);
 const strip=document.createElement('div');
 strip.className='orr-window-strip';strip.setAttribute('role','group');strip.setAttribute('aria-label','窗口操作');
 // Native hit regions use layout boxes. Never slide this surface from
 // offscreen with a transform or it can keep the old caption rectangle.
 const css=document.createElement('style');
 css.textContent=`
 .bm-orrery .orr-window-edge{position:absolute;inset:0 0 auto;height:14px;pointer-events:none;-webkit-app-region:no-drag;app-region:no-drag}
 .bm-orrery .orr-window-strip{position:absolute;inset:0 0 auto;z-index:9000;background:#fbfaf7;color:#26354a;display:none;align-items:center;justify-content:end;box-shadow:0 3px 13px #13233625;height:36px;padding:0 8px;gap:4px}
 .bm-orrery.orr-night .orr-window-strip{background:#222a3d;color:#ede7dc}
 .bm-orrery .orr-window-strip.visible{display:flex;-webkit-app-region:drag;app-region:drag}
 .bm-orrery .orr-window-strip div{font-size:13px;letter-spacing:.05em;line-height:34px;flex:1;margin-left:15px}
 .bm-orrery .orr-window-strip button{display:flex;gap:7px;align-items:center;justify-content:center;font-size:13px;line-height:1;color:inherit;outline-offset:-2px;min-width:60px;padding:0 12px;height:30px;min-height:30px;background:none;border:0;border-radius:4px;-webkit-app-region:no-drag;app-region:no-drag}
 .bm-orrery .orr-window-strip button:hover,.bm-orrery .orr-window-strip button:focus-visible{background:#869fbb40}
 @media(prefers-reduced-motion:no-preference){
  .bm-orrery .orr-window-strip.visible{animation:orr-strip-in .13s ease-out}
  @keyframes orr-strip-in{from{opacity:0}to{opacity:1}}
 }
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
 function show(){clearTimeout(timer);clearTimeout(delay);delay=0;strip.classList.add('visible')}
 function hide(){clearTimeout(timer);timer=setTimeout(()=>{if(!strip.matches(':hover')&&!(keyboard&&strip.matches(':focus-within')))strip.classList.remove('visible')},225)}
 function move(e){
  if(e.buttons||e.pointerType==='touch')return;
  keyboard=false;
  if(e.clientY<14&&!strip.classList.contains('visible')){if(!delay)delay=setTimeout(show,95)}
  else{clearTimeout(delay);delay=0}
  if(e.clientY<38)clearTimeout(timer);else if(strip.classList.contains('visible'))hide()
 }
 root.addEventListener('pointermove',move,{signal});
 // Entering a draggable rectangle can also dispatch pointerleave.
 root.addEventListener('pointerleave',()=>{clearTimeout(delay);delay=0},{signal});
 window.addEventListener('blur',hide,{signal});
 strip.addEventListener('pointerenter',show,{signal});
 strip.addEventListener('focusout',hide,{signal});
 window.addEventListener('keydown',e=>{
  if(e.key==='F10'&&!e.shiftKey&&!e.ctrlKey&&!e.altKey){e.preventDefault();keyboard=true;show();expand.focus()}
  if(e.key==='Escape'&&strip.classList.contains('visible')){e.preventDefault();e.stopImmediatePropagation();root.focus();strip.classList.remove("visible")}
 },{capture:true,signal});
 signal.addEventListener('abort',()=>{clearTimeout(delay);clearTimeout(timer);off?.()},{once:true})
}
module.exports={windowControls};
