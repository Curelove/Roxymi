"use strict";
const key="roxymi:opening:v1";
function enabled(){
 try{return localStorage.getItem(key)!=="off"}catch{return false}
}
function setOpening(value){
 try{localStorage.setItem(key,value?"on":"off");return true}catch{return false}
}
function playOpening(root,ctrl){
 if(!enabled()||ctrl?.appConfig?.startInTray||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches||
    root.querySelector('[data-bm7-motion="off"],[data-bm7-motion="none"]')||
    ctrl?.plugin?.settings?.archiveAppearance?.motion===false || ctrl?.plugin?.settings?.archiveAppearance?.motionLevel==="off")return;
 const doc=root.ownerDocument;
 const make=(parent,css)=>{
  const d=doc.createElement("div");d.style.cssText=css;parent.appendChild(d);return d;
 };
 const scene=make(root,"position:fixed;inset:0;pointer-events:none;z-index:100020;overflow:hidden;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 64%,#6f91ad 0,#355377 38%,#172839 88%);color:#fff5db");
 scene.className="rx-opening";scene.setAttribute("aria-hidden","true");
 const done=()=>{scene.remove();window.removeEventListener("keydown",done,true);window.removeEventListener("pointerdown",done,true)};
 window.addEventListener("pointerdown",done,true);window.addEventListener("keydown",done,true);
 setTimeout(done,1050);
 if(typeof scene.animate!=="function"){done();return}
 const motion=(node,frames,delay=0,ms=780)=>node.animate(frames,{delay,duration:ms,fill:"both",easing:"cubic-bezier(.38,0,.18,1)"});
 const border="1px solid #ffe6ab83";
 for(let i=0;i<4;i++){
  const arch=make(scene,"grid-area:1/1;width:52vh;height:82vh;align-self:end;border:"+border+";border-bottom:none;border-radius:27vh 27vh 0 0;box-shadow:0 0 0 6px #2f4c6930,0 0 0 7px #e7cd922f,0 -30px 120px #2331497d");
  const start=.54+i*.49;
  motion(arch,[{transform:"scale("+start+")",opacity:.1},{opacity:.8,offset:.26},{transform:"scale("+start*3.6+")",opacity:0}],0,760);
 }
 for(let i=0;i<16;i++){
  const star=make(scene,"position:absolute;width:"+(i%3?4:9)+"px;aspect-ratio:1;clip-path:polygon(50% 0,62% 40%,100% 50%,62% 60%,50% 100%,38% 60%,0 50%,38% 40%);background:#ffe4ab");
  const angle=i*2.4,x=Math.cos(angle)*(9+i*1.15),y=Math.sin(angle)*(14+i*.97);
  const pos=a=>"translate("+x*a+"vw,"+y*a+"vh) scale("+a+")";
  motion(star,[{transform:pos(.42),opacity:0},{opacity:.98,offset:.32},{transform:pos(2.3),opacity:0}],i*5,710);
 }
 const name=make(scene,"grid-area:1/1;z-index:1;letter-spacing:.28em;text-indent:.28em;font:600 36px/1.5 serif;text-align:center;text-shadow:0 2px 18px #ffebcf77");
 name.textContent="洛琪米";
 make(name,"font:500 10px/1.7 system-ui;letter-spacing:.52em;text-indent:.52em").textContent="ROXYMI";
 motion(name,[{opacity:0,transform:"translateY(6px) scale(.84)"},{opacity:1,transform:"scale(1)",offset:.34},{opacity:1,offset:.64},{opacity:0,transform:"scale(1.19)"}],0,695);
 motion(scene,[{opacity:1},{opacity:1,offset:.44},{opacity:0}],0,810).onfinish=done;
}
module.exports={playOpening,enabled,setOpening};
