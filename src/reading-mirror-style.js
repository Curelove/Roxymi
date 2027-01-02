"use strict";
module.exports=`
.bm-orrery.orr-light:not(.orr-night) :is(.orr-wave-input,.orr-top) input{color-scheme:light}
.bm-orrery.orr-night :is(.orr-wave-input,.orr-top) input{color-scheme:dark}
.bm-orrery.orr-divining :is(.orr-blurb,.orr-bar,.orr-tools,.orr-pager,.orr-layers,.orr-hint,.orr-pick,.orr-search,.orr-local-state,[data-act=table],[data-act=quiz],[data-act=compare]){display:none!important}
.bm-orrery.orr-divining .orr-top [data-act=index] span{display:inline}
.bm-orrery.orr-divining .orr-top [data-act=index]{margin-inline-start:auto}
.bm-orrery.orr-divining .orr-wash{background:linear-gradient(0deg,#0a1929f5,transparent 32%)!important}
.bm-orrery.orr-divining.orr-light .orr-wash{background:none!important}
.bm-orrery.orr-divining.orr-light[data-scene=failed] .orr-wash{background:var(--background-primary,#152542)!important}
.bm-orrery.orr-divining [data-act=reload]{position:relative;z-index:3}
.bm-orrery .orr-shelf.orr-mirror{
 --wave-ink:#e9f7ff;--wave-paper:#11263be0;--wave-rule:#b2d5ed55;--wave-accent:#9eefff;--wave-solid:#caf6ff;--wave-type:#0b334f;
 position:absolute;inset:0;width:auto;height:auto;z-index:3;border:0;background:none;box-shadow:none;
 backdrop-filter:none;color:var(--wave-ink);outline:none;overflow:hidden;display:block;touch-action:none;
 padding:0;user-select:none;animation:none;cursor:default;isolation:isolate
}
.bm-orrery.orr-light:not(.orr-night) .orr-shelf.orr-mirror{
 --wave-ink:#132f4c;--wave-paper:#fffefaf0;--wave-rule:#1c497744;--wave-accent:#02688f;--wave-solid:#1d3c5e;--wave-type:#fffefa;
}
.bm-orrery .orr-current{
 position:absolute;left:clamp(min(41%,343px),var(--mirror-cx,50%),100% - min(42%,342px));
 bottom:clamp(14px,2.87vh,45px);margin:0;display:flex;flex-direction:column;align-items:center;gap:9px;
 translate:-50% 0;width:min(642px,calc(100% - 32px));color:var(--wave-ink);border:none;background:none
}
.bm-orrery .orr-wave-input{
 display:flex;align-items:center;gap:10px;width:100%;min-height:52px;padding:6px 7px 6px 17px;
 background:var(--wave-paper);border:1px solid var(--wave-rule);border-radius:7px;
 box-shadow:0 6px 28px #0e2c5221;backdrop-filter:blur(14px);transition:box-shadow .22s,border-color .28s;
}
.bm-orrery .orr-wave-input:focus-within{border-color:var(--wave-accent);box-shadow:0 5px 25px #145c8029}
.bm-orrery .orr-wave-input>svg{color:var(--wave-accent);width:21px;height:21px}
.bm-orrery .orr-mirror .orr-wave-input input[type=search]{
 width:0;min-width:32px;flex:1;cursor:text;display:block;color:var(--wave-ink);padding:4px;outline:none;
 font:500 16px/1.4 "Microsoft YaHei UI",sans-serif;background:none;box-shadow:none;min-height:36px;border:0
}
.bm-orrery .orr-mirror input[type=search]::placeholder{color:currentColor;opacity:.67}
.bm-orrery :is(.orr-wave-input,.orr-local-state) select{
 appearance:auto;-webkit-appearance:auto;max-width:92px;padding:2px 3px;font:inherit;font-size:14px;cursor:pointer;
 margin:0;background:none;border:none;border-radius:0;box-shadow:none;color:inherit;min-height:32px;text-align:center;
 text-align-last:center;-webkit-app-region:no-drag;app-region:no-drag
}
.bm-orrery :is(.orr-wave-input,.orr-local-state) option{color:#132f4c;background:#fbfdff}
.bm-orrery .orr-wave-input select:first-of-type{border-left:1px solid var(--wave-rule);padding-left:10px}
.bm-orrery .orr-shelf.orr-mirror button{font-size:15px;min-height:34px;padding:6px 14px;border:none;border-radius:4px;
 color:var(--wave-ink);background:transparent;transition:color .2s,background-color .2s,scale .28s cubic-bezier(.2,.61,.2,1),translate .16s}
.bm-orrery .orr-mirror button:not(:disabled):hover{background:var(--wave-paper);color:var(--wave-accent);translate:0 -2px}
.bm-orrery .orr-mirror button:not(:disabled):active{scale:.96;translate:0 0}
.bm-orrery .orr-mirror .orr-wave-input button[data-act=onlineSearch]{
 color:var(--wave-type);background:var(--wave-solid);min-height:38px;min-width:4.92em;font-weight:600
}
.bm-orrery .orr-mirror .orr-wave-input button:hover{filter:brightness(1.12)}
.bm-orrery .orr-wave-acts{display:flex;justify-content:center;gap:14px;min-height:35px;align-items:center;position:relative;isolation:isolate}
.bm-orrery .orr-wave-acts:before{
 content:"";position:absolute;inset:-4px -22px;z-index:-1;pointer-events:none;
 background:color-mix(in srgb,var(--wave-paper) 45%,transparent);
 mask-image:linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent);backdrop-filter:blur(8px)
}
.bm-orrery .orr-wave-acts button svg{width:15px;height:15px}
.bm-orrery .orr-wave-acts [data-act=onlineCollect]{font-weight:700;color:var(--wave-accent)!important;border-bottom:1px solid currentColor!important;border-radius:0!important}
.bm-orrery .orr-wave-hint{font-size:13px;letter-spacing:.025em;opacity:.84;text-align:center}
.bm-orrery .orr-shelf.orr-mirror :is([data-act=onlinePrev],[data-act=onlineNext]){
 position:absolute;top:calc(var(--mirror-cy) + var(--mirror-r) * .51);width:43px;height:43px;min-height:36px;border-radius:50%;padding:0;translate:-50% -50%;
 background:var(--wave-paper);border:1px solid var(--wave-rule);box-shadow:0 3px 12px #11315514;backdrop-filter:blur(12px)
}
.bm-orrery .orr-shelf.orr-mirror [data-act=onlinePrev]{left:max(26px,calc(var(--mirror-cx) - var(--mirror-r) * 1.25 - 31px))}
.bm-orrery .orr-shelf.orr-mirror [data-act=onlineNext]{left:min(100% - 26px,calc(var(--mirror-cx) + var(--mirror-r) * 1.25 + 31px))}
.bm-orrery .orr-shelf.orr-mirror :is([data-act=onlinePrev],[data-act=onlineNext]):not(:disabled):hover{translate:-50% -50%;scale:1.13}
.bm-orrery .orr-wave-reader{position:absolute!important;width:1px;height:1px;overflow:hidden;white-space:nowrap;clip-path:inset(100%)}
.bm-orrery .orr-online-plain{
 position:absolute;left:var(--mirror-cx);top:var(--mirror-cy);translate:-50% -50%;padding:1.45em;
 display:flex;align-items:center;flex-direction:column;gap:12px;background:var(--wave-paper);text-align:center;
 backdrop-filter:blur(22px);border:1px solid var(--wave-rule);border-radius:9px;
 width:min(490px,calc(100% - 114px),var(--mirror-r)*2.2);max-height:calc(100% - var(--bar) - 154px);
 overflow:auto;user-select:text;touch-action:pan-y;box-shadow:0 8px 60px #1426551f
}
.bm-orrery .orr-online-plain img{max-height:27vh;max-width:72%;object-fit:contain}
.bm-orrery .orr-online-plain strong{font-size:clamp(18px,2.5vw,31px);font-family:"Source Han Serif SC",SimSun,serif}
.bm-orrery .orr-online-plain p{margin:0;line-height:1.8;white-space:pre-line}
.bm-orrery .orr-top .orr-local-state{display:flex;align-items:center;margin-left:-4px;margin-right:2px;position:relative;-webkit-app-region:no-drag;app-region:no-drag}
.bm-orrery .orr-local-state select{font-size:13px}
.bm-orrery .orr-local-state svg{display:none}
.bm-orrery .orr-local-state:focus-within{outline:1px solid var(--gold);outline-offset:2px}
@media(max-width:1370px){
 .bm-orrery .orr-local-state svg{display:block;width:16px}
 .bm-orrery .orr-local-state select{width:28px;position:absolute;inset-inline:-6px;opacity:0}
 .bm-orrery .orr-top .orr-local-state{margin:0 4px}
 .bm-orrery .orr-top .orr-local-state.orr-filtered{color:var(--gold);border-bottom:2px solid currentColor}
}
@media(max-width:600px){
 .bm-orrery .orr-current{left:50%;width:calc(100% - 18px)}
 .bm-orrery .orr-wave-input{padding:4px 5px 4px 10px;gap:4px}
 .bm-orrery .orr-wave-input>svg{display:none}
 .bm-orrery .orr-mirror .orr-wave-input input[type=search]{font-size:14px;padding-inline:0}
 .bm-orrery .orr-mirror .orr-wave-input button[data-act=onlineSearch]{font-size:14px;min-width:56px;padding-inline:9px}
 .bm-orrery .orr-wave-input select,.bm-orrery .orr-wave-input select:first-of-type{padding:0;font-size:13px}
 .bm-orrery .orr-wave-acts{gap:3px}
 .bm-orrery .orr-shelf.orr-mirror .orr-wave-acts button{font-size:14px;padding-inline:8px;gap:5px}
 .bm-orrery .orr-shelf.orr-mirror :is([data-act=onlinePrev],[data-act=onlineNext]){width:35px;height:35px}
 .bm-orrery .orr-wave-hint{font-size:12px}
 .bm-orrery .orr-online-plain{width:calc(100% - 88px);padding:12px;gap:8px}
 .bm-orrery .orr-online-plain p{font-size:14px;line-height:1.55}
}
@media(max-height:680px){
 .bm-orrery .orr-current{bottom:7px;gap:4px}
 .bm-orrery .orr-wave-input{min-height:41px;padding-block:4px}
 .bm-orrery .orr-wave-acts{min-height:32px}
}
@media(max-width:440px){
 .bm-orrery .orr-wave-acts button svg{display:none}
 .bm-orrery[data-orr-motion] .orr-top .orr-local-state{margin-inline:5px}
 .bm-orrery .orr-top .orr-local-state select{width:26px;inset-inline:-5px}
 .bm-orrery .orr-top .orr-search input[type=search]{padding-inline:4px}
}
.bm-orrery[data-orr-motion=high] .orr-mirror :is(.orr-wave-acts>*,[data-act=onlineNext],[data-act=onlinePrev]){
 transition:opacity .18s,scale .27s cubic-bezier(.24,.85,.28,1.12),filter .19s,display .2s allow-discrete;
}
.bm-orrery[data-orr-motion=high] .orr-mirror :is(.orr-wave-acts>*,[data-act=onlineNext],[data-act=onlinePrev])[hidden]{
 opacity:0;pointer-events:none;scale:.91;filter:blur(3px)
}
.bm-orrery .orr-mirror .orr-wave-acts{display:grid;grid-template:1fr/auto auto auto;position:relative;width:100%}
.bm-orrery .orr-mirror .orr-wave-hint{position:absolute;inset-inline:0;top:50%;translate:0 -50%;text-align:center;pointer-events:none}
.bm-orrery[data-orr-motion=high] .orr-mirror .orr-wave-input:focus-within{box-shadow:0 8px 45px #0e51832d,0 0 0 2px #77cfea45}
@starting-style{
 .bm-orrery[data-orr-motion=high] .orr-mirror :is(.orr-wave-acts>*,[data-act=onlineNext],[data-act=onlinePrev]):not([hidden]){
  opacity:0;scale:.95;filter:blur(2px)
 }
}
@media(max-width:365px){
 .bm-orrery.orr-table .orr-blurb .orr-actions [data-act=detail] span{display:none}
 .bm-orrery.orr-table .orr-blurb .orr-actions button{padding-inline:8px}
 .bm-orrery.orr-table .orr-blurb .orr-actions [data-act=play]{max-width:calc(100vw - 186px)}
 .bm-orrery.orr-table .orr-blurb .orr-actions [data-act=play] span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
}
.bm-orrery:is(.orr-playing,.orr-reading) .orr-top .orr-local-state{display:none}
`;
