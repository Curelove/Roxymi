"use strict";
module.exports=`
/* The same emblem and two materials as the archive, even in the old study. */
.bm-orrery[data-orr-motion]{
 --orr-sheet:#1e293e;--orr-tone:#f7ecd4;--orr-note:#c1ccdd;--orr-edge:#efc98942;
 --orr-active:#f1c986;--orr-hover:#efd49812;--orr-soft:#f2cf8216;
 --orr-halo:#87a4df16;--orr-sky:#101829;--orr-glow:#2b3351;
 --orr-line:#e8bd76;--orr-spine:#cbd9f6
}
.bm-orrery.orr-light:not(.orr-night)[data-orr-motion]{
 --orr-sheet:#fffdfa;--orr-tone:#223552;--orr-note:#5b6d84;--orr-edge:#76603833;
 --orr-active:#845719;--orr-hover:#42668b12;--orr-soft:#9f712a12;
 --orr-halo:#fef2cd38;--orr-sky:#e6edf6;--orr-glow:#fffef9;
 --orr-line:#a0773a;--orr-spine:#455e82
}
.bm-orrery[data-orr-opening] .orr-top{
 z-index:18;background:none!important;backdrop-filter:none!important;border-color:transparent!important;color:var(--orr-tone)!important
}
.bm-orrery[data-orr-opening] .orr-top>:not([data-act=exit],.orr-window-edge){visibility:hidden}
.bm-orrery[data-orr-opening] .orr-top [data-act=exit]{margin-left:auto}
.bm-orrery[data-orr-motion] .orr-status.orr-seal[role=status]{
 display:grid;place-items:center;position:absolute;inset:0;z-index:16;translate:none;
 width:auto;height:auto;padding:0;white-space:normal;letter-spacing:normal;overflow:hidden;
 background:radial-gradient(ellipse at 50% 43%,var(--orr-halo),transparent 37%),radial-gradient(ellipse at 50% 35%,var(--orr-glow) 6%,var(--orr-sky) 100%);
 color:var(--orr-tone)
}
.bm-orrery[data-orr-motion] .orr-seal.orr-lifting{pointer-events:none}
.bm-orrery[data-orr-motion] .orr-assembly{
 display:grid;place-items:center;gap:clamp(6px,1.9vh,19px);text-align:center;pointer-events:none;translate:0 -2vh
}
.bm-orrery[data-orr-motion] .orr-status.orr-seal[role=status] .orr-assembly svg{
 width:clamp(90px,min(25vh,46vw),202px);height:auto;aspect-ratio:1;display:block;overflow:visible;color:var(--orr-line);stroke-width:.285
}
.bm-orrery .orr-assembly svg path{transform-box:view-box;transform-origin:50% 50%;stroke-dasharray:100;stroke-dashoffset:0}
.bm-orrery .orr-assembly svg path.rim{stroke-width:.18}
.bm-orrery .orr-assembly svg path.axis{stroke-width:.19;stroke:var(--orr-spine)}
.bm-orrery .orr-assembly svg path.pin{fill:var(--orr-line);stroke:none}
.bm-orrery .orr-seal-name{
 display:flex;align-items:center;gap:clamp(10px,1.7vw,25px);color:var(--orr-tone);letter-spacing:.23em;text-indent:.23em;
 font:600 clamp(19px,3.1vh,29px)/1.35 "Source Han Serif SC","Noto Serif SC","SimSun",serif
}
.bm-orrery .orr-seal-name:before,.bm-orrery .orr-seal-name:after{
 content:"";width:clamp(16px,6vw,84px);height:1px;background:linear-gradient(90deg,transparent,var(--orr-line));opacity:.65
}
.bm-orrery .orr-seal-name:after{scale:-1 1}
.bm-orrery .orr-assembly .orr-seal-note{color:var(--orr-note);font:400 13px/1.65 "Microsoft YaHei UI",sans-serif;letter-spacing:.09em}
.bm-orrery[data-orr-opening]:is([data-orr-motion=standard],[data-orr-motion=high]) .orr-seal-note{
 animation:orr-beacon 2.3s ease-in-out 1.75s infinite alternate
}
@keyframes orr-beacon{from{opacity:1}to{opacity:.79}}

/* The caption stays at its native position. All controls remain no-drag. */
.bm-orrery[data-orr-motion] .orr-top button.orr-motion-toggle{
 background:none;border:none;box-shadow:none;height:38px;flex:none;cursor:pointer
}
.bm-orrery[data-orr-motion] .orr-top button.orr-motion-toggle:is([aria-expanded=true],:hover){
 color:var(--orr-active);background:var(--orr-soft)
}
.bm-orrery[data-orr-motion] .orr-motion-toggle svg{stroke-width:1.65;pointer-events:none}
.bm-orrery[data-orr-motion] .orr-motion-menu{
 position:absolute;top:calc(var(--bar) + 8px);right:var(--gap);z-index:24;
 width:min(274px,calc(100% - 2 * var(--gap)));max-height:calc(100% - var(--bar) - 18px);overflow:auto;
 color:var(--orr-tone);background:var(--orr-sheet);border:1px solid var(--orr-edge);border-radius:5px;
 padding:6px 9px 9px;box-shadow:0 7px 28px #17203722,0 1px 4px #1720370b;
 overscroll-behavior:contain;-webkit-app-region:no-drag;app-region:no-drag
}
.bm-orrery .orr-motion-head{display:flex;align-items:center;justify-content:space-between;padding:9px 10px 12px;border-bottom:1px solid var(--orr-edge);margin-bottom:5px}
.bm-orrery .orr-motion-head strong{font:600 17px/1.3 "Source Han Serif SC","SimSun",serif;letter-spacing:.11em;color:inherit}
.bm-orrery .orr-motion-menu small{font:400 12px/1.5 "Microsoft YaHei UI","Microsoft YaHei",sans-serif;color:var(--orr-note);white-space:normal}
.bm-orrery[data-orr-motion] .orr-motion-menu button{
 display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:11px;align-items:center;
 width:100%;height:auto;min-height:43px;padding:9px 10px;border:0;box-shadow:none;background:none;
 text-align:left;color:var(--orr-tone);font-size:14px;line-height:1.45;border-radius:3px
}
.bm-orrery[data-orr-motion] .orr-motion-menu button[aria-checked=true]{color:var(--orr-active);background:var(--orr-soft)}
.bm-orrery[data-orr-motion] .orr-motion-menu button[aria-checked=true] span{font-weight:700}
.bm-orrery .orr-motion-menu button svg{width:17px;height:17px;color:var(--orr-active);stroke-width:1.9;pointer-events:none}
.bm-orrery .orr-motion-menu button[aria-checked=false] svg{visibility:hidden}
.bm-orrery[data-orr-motion] .orr-motion-menu button:hover{background:var(--orr-hover);color:var(--orr-active)}
.bm-orrery[data-orr-motion] .orr-motion-menu button:focus-visible,
.bm-orrery[data-orr-motion] .orr-top button.orr-motion-toggle:focus-visible{outline:2px solid var(--orr-active);outline-offset:-2px}
.bm-orrery[data-orr-leaving] *{pointer-events:none!important;-webkit-app-region:no-drag!important}
.bm-orrery .orr-echo{pointer-events:none;position:absolute;inset:0;z-index:4;overflow:hidden}
.bm-orrery .orr-echo[inert]{pointer-events:none}
.bm-orrery[data-orr-motion] .orr-top .orr-brand{white-space:nowrap;flex-shrink:0}
.bm-orrery[data-orr-motion] .orr-top .orr-search{min-width:0}
.bm-orrery[data-orr-motion] .orr-top .orr-search input{min-width:0;max-width:100%}
@media(max-width:1300px){
 .bm-orrery[data-orr-motion] .orr-top{gap:5px}
 .bm-orrery[data-orr-motion] .orr-top button{padding-inline:9px}
 .bm-orrery[data-orr-motion] .orr-top input[type=search]{width:clamp(155px,17vw,215px)}
}
@media(max-height:560px),(max-width:344px){
 .bm-orrery .orr-assembly svg path.rim,.bm-orrery .orr-assembly svg path.axis{stroke-width:.26}
 .bm-orrery .orr-assembly svg path.ray{stroke-width:.395}
}
@media(max-width:820px){
 .bm-orrery[data-orr-motion] .orr-top{gap:3px}
 .bm-orrery[data-orr-motion] .orr-top button{padding-inline:7px}
 .bm-orrery[data-orr-motion] .orr-top input[type=search]{width:130px}
}
@media(max-width:530px){
 .bm-orrery[data-orr-motion] .orr-top .orr-local-state{margin-inline:7px}
 .bm-orrery[data-orr-motion] .orr-top{gap:1px}
 .bm-orrery[data-orr-motion] .orr-top button{padding-inline:5px;min-width:30px}
 .bm-orrery[data-orr-motion] .orr-top input[type=search]{width:100%}
 .bm-orrery[data-orr-motion] .orr-motion-menu{right:10px;width:min(274px,calc(100% - 20px))}
}
.bm-orrery[data-orr-motion=light] :is(.orr-quiz,.orr-hint,.orr-pick,.orr-volume){transition:none;animation:none}
.bm-orrery.orr-light.orr-table[data-orr-motion=high] .orr-layers button:after{
 content:"";position:absolute;inset:auto 0 -2px;height:2px;background:#b88b4a;
 opacity:0;scale:0 1;transition:scale .33s cubic-bezier(.18,.77,.2,1),opacity .21s
}
.bm-orrery.orr-light.orr-table[data-orr-motion=high] .orr-layers button[aria-pressed=true]:after{opacity:1;scale:1 1}
.bm-orrery[data-orr-motion=high] .orr-top button svg{transition:scale .26s cubic-bezier(.26,.84,.24,1.4),rotate .29s ease}
.bm-orrery[data-orr-motion=high] .orr-top button:hover svg{scale:1.08}
.bm-orrery[data-orr-motion=high] .orr-top button:active svg{scale:.92}
.bm-orrery[data-orr-motion=high] .orr-top button[data-act=theme]:hover svg{rotate:-13deg}
.bm-orrery[data-orr-motion=high] .orr-top button[data-act=exit]:hover svg{rotate:8deg}
.bm-orrery.orr-reading[data-orr-motion=high] .orr-volume{animation:none}
.bm-orrery[data-orr-motion=high]:not(.orr-divining) .orr-top :is(.orr-search,[data-act=index],[data-act=table]){
 transition:opacity .17s ease,color .21s ease,background-color .21s ease,display .18s allow-discrete
}
.bm-orrery.orr-playing[data-orr-motion=high] .orr-top :is(.orr-search,[data-act=index],[data-act=table]){
 opacity:0;pointer-events:none
}
.bm-orrery[data-orr-motion=high] :is(.orr-hint,.orr-pick){
 translate:0 0;opacity:1;
 transition:opacity .18s ease,translate .22s cubic-bezier(.16,.78,.24,1),display .22s allow-discrete
}
.bm-orrery[data-orr-motion=high] :is(.orr-hint,.orr-pick)[hidden]{opacity:0;translate:0 12px;pointer-events:none!important}
@starting-style{
 .bm-orrery[data-orr-motion=high]:not(.orr-playing,.orr-divining) .orr-top :is(.orr-search,[data-act=index],[data-act=table]){opacity:0}
 .bm-orrery[data-orr-motion=high] :is(.orr-hint,.orr-pick):not([hidden]){opacity:0;translate:0 12px}
}
@media(prefers-reduced-motion:reduce){
 .bm-orrery[data-orr-motion] *,.bm-orrery[data-orr-motion] *:after{animation:none!important;transition:none!important}
}
`;
