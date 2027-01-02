"use strict";
module.exports=`
.bm-orrery.orr-light{background:#f4f5f7;--gap:clamp(20px,4.1vw,104px);--rail:clamp(126px,17vh,188px)}
.bm-orrery .orr-wash{transition:background-color .45s}
.bm-orrery.orr-light[data-scene=ready]:not(.orr-table,.orr-playing,.orr-reading) .orr-wash{
 background:linear-gradient(90deg,#111c31df 0%,#1d293e91 29%,transparent 45%),
 linear-gradient(180deg,#17182ab0,transparent 16%,transparent calc(100% - var(--rail) - 7vh),#12172769 calc(100% - var(--rail) + 2vh),#101625 100%)}
.bm-orrery.orr-light[data-scene=loading]:not(.orr-playing){background:linear-gradient(165deg,#fffdf7,#e8eef7);color:#263852}
.bm-orrery.orr-light.orr-night[data-scene=loading]:not(.orr-playing){background:linear-gradient(165deg,#252a46,#11182a);color:#fff0d6}
.bm-orrery.orr-light[data-scene=loading]:not(.orr-playing) :is(.orr-blurb,.orr-bar,.orr-tools,.orr-wash){visibility:hidden}
.bm-orrery.orr-light[data-scene=loading]:not(.orr-playing) .orr-status{display:flex;align-items:center;gap:12px;background:none;color:inherit;top:50%;left:50%;right:auto;translate:-50% -50%;white-space:nowrap;letter-spacing:.08em}
.bm-orrery.orr-light[data-scene=loading]:not(.orr-playing) .orr-status svg{order:-1;width:27px;height:27px;color:#ae874e;stroke-width:1}
.bm-orrery.orr-light.orr-table:not(.orr-night) .orr-wash{background:linear-gradient(180deg,#fffdfa87 0%,#fffefa00 19%,transparent 70%,#f4f6fbac 83%,#f8f8f9fa 100%)}
.bm-orrery.orr-light:not(.orr-night) .orr-top{color:#243451;border-color:#53688724;background:linear-gradient(105deg,#ffffffab,#fffcf6af);backdrop-filter:blur(18px)}
.bm-orrery.orr-light:not(.orr-night) .orr-brand svg{color:#9c7133}
.bm-orrery.orr-light:not(.orr-night) .orr-search{background:#fcfdff80;border:1px solid #53678332;border-radius:5px;color:#273750}
.bm-orrery.orr-light:not(.orr-night) input::placeholder{color:#63708a}
.bm-orrery.orr-light:not(.orr-night) .orr-top button:hover{color:#162a4e;background:#49659914}
.bm-orrery.orr-light:not(.orr-night) .orr-top button[aria-pressed=true]{background:#223753!important;color:#fff!important}
.bm-orrery.orr-light:not(.orr-night).orr-table .orr-blurb{color:#1f3047}
.bm-orrery.orr-light:not(.orr-night).orr-table .orr-title{color:#1f3047;text-shadow:none}
.bm-orrery.orr-light:not(.orr-night).orr-table .orr-info{color:#52607b}
.bm-orrery.orr-light:not(.orr-night).orr-table .orr-key{color:#87612d}
.bm-orrery.orr-light:not(.orr-night).orr-table .orr-actions button{color:#203453;background:#fcfdff76;border:1px solid #23375259}
.bm-orrery.orr-light:not(.orr-night).orr-table .orr-actions .orr-primary{background:#253953;color:#fffaf3;border:1px solid #304665}
.bm-orrery.orr-light.orr-table .orr-layers{background:transparent;border:0;padding:0;gap:clamp(12px,2.2vw,39px)}
.bm-orrery.orr-light.orr-table:not(.orr-night) .orr-layers{color:#26354c}
.bm-orrery.orr-light.orr-table .orr-layers button{font-size:15px;min-height:32px;padding:5px 0;position:relative;letter-spacing:.06em}
.bm-orrery.orr-light.orr-table .orr-layers button[aria-pressed=true]{background:transparent!important;color:inherit!important;font-weight:700}
.bm-orrery.orr-light.orr-table .orr-layers button[aria-pressed=true]:after{content:"";position:absolute;left:0;right:0;height:2px;bottom:-2px;background:#b88b4a}
.bm-orrery.orr-light.orr-table:not(.orr-night) .orr-layers button:hover{color:#875c21}
.bm-orrery.orr-light.orr-table .orr-layers small{font-size:13px;letter-spacing:.035em;font-weight:500;background:none;padding:6px 0}
.bm-orrery.orr-light.orr-table:not(.orr-night) .orr-layers small{color:#34435c;text-shadow:0 0 4px #fff,0 0 9px #fff}
.bm-orrery.orr-light.orr-table .orr-blurb{grid-template-columns:minmax(0,46%) 1fr auto;bottom:3.6vh;gap:5px 16px}
.bm-orrery.orr-light.orr-table .orr-title{font-size:clamp(23px,2.35vw,47px);max-width:100%}
.bm-orrery.orr-light.orr-table .orr-pager{left:54%;transform:translateX(-50%);bottom:calc(3.6vh + 21px);gap:16px}
.bm-orrery.orr-light:not(.orr-night).orr-table .orr-pager{color:#24334c}
.bm-orrery.orr-light:not(.orr-night).orr-table .orr-pager button{border-color:#2e476d52;background:#ffffff55}
.bm-orrery.orr-light:not(.orr-night).orr-table .orr-pager button:hover{color:#875c21;border-color:#875c2180}
.bm-orrery.orr-light.orr-table .orr-pager span{font:500 17px Georgia,serif;font-variant-numeric:tabular-nums;letter-spacing:.08em}
.bm-orrery.orr-light.orr-playing .orr-wash{background:linear-gradient(90deg,#23345452,transparent 56%)}
.bm-orrery.orr-light.orr-table.orr-night .orr-wash{background:linear-gradient(transparent 70%,#141730f7)}
@media(max-width:1050px){
 .bm-orrery.orr-light.orr-table .orr-blurb{grid-template-columns:minmax(0,40%) 1fr auto}
 .bm-orrery.orr-light.orr-table .orr-pager{gap:5px;left:50%}
 .bm-orrery.orr-light.orr-table .orr-actions button{padding:9px}
}
@media(max-width:880px){
 .bm-orrery.orr-light.orr-table .orr-pager{bottom:max(18vh,86px);left:auto;right:var(--gap);transform:none}
 .bm-orrery.orr-light.orr-table:not(.orr-night) .orr-pager{background:#ffffffbd;backdrop-filter:blur(18px)}
 .bm-orrery.orr-light.orr-table .orr-blurb{grid-template-columns:minmax(0,1fr) auto}
 .bm-orrery.orr-light.orr-table .orr-actions{grid-column:2}
}
@media(max-width:530px){
 .bm-orrery.orr-light.orr-table .orr-pager{bottom:calc(3.6vh + 1px);background:transparent!important;backdrop-filter:none!important;padding:0;gap:0}
 .bm-orrery.orr-light.orr-table .orr-pager span{min-width:48px;font-size:13px}
 .bm-orrery.orr-light.orr-table .orr-pager button{padding:2px;min-width:30px;min-height:33px;border:0}
 .bm-orrery.orr-light.orr-table .orr-actions{grid-column:1;gap:5px}
 .bm-orrery.orr-light.orr-table .orr-title{font-size:20px}
 .bm-orrery.orr-light.orr-table .orr-actions button{min-height:36px;padding:6px 7px;font-size:13px}
 .bm-orrery.orr-light.orr-table .orr-layers{gap:18px;top:calc(var(--bar) + 9px)}
 .bm-orrery.orr-light.orr-table .orr-layers button{font-size:13px}
}
@media(max-height:640px){
 .bm-orrery.orr-light.orr-table .orr-title{font-size:20px}
 .bm-orrery.orr-light.orr-table .orr-layers small,.bm-orrery.orr-light.orr-table .orr-info{display:none}
 .bm-orrery.orr-light.orr-table .orr-layers{top:calc(var(--bar) + 4px)}
}
@media(min-width:881px) and (max-height:640px){
 .bm-orrery.orr-light.orr-table .orr-pager{bottom:3.6vh}
}
`;
