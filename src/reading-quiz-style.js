"use strict";
module.exports=`
.bm-orrery .orr-quiz.rq{
 top:calc(var(--bar) + clamp(10px,3vh,32px));left:var(--gap);
 width:clamp(398px,39.5vw,605px);max-width:calc(100% - 2 * var(--gap));max-height:calc(100% - var(--bar) - clamp(20px,6vh,64px));
 padding:clamp(15px,2.3vh,26px) clamp(17px,2vw,34px);
 border-block:1px solid #e1ba72bf;box-shadow:0 16px 52px #0b193459;
 background:linear-gradient(120deg,#15253bfa,#1a2031f5);color:#fbf4de;
 font:15px/1.5 "Microsoft YaHei",sans-serif;overscroll-behavior:contain;scrollbar-width:thin
}
.bm-orrery .rq :is(.rq-actions,.rq-tabs,.rq-nav,.rq-end,.rq-summary,.rq-run){display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.bm-orrery .rq :is(.rq-tabs,.rq-actions){gap:4px}
.bm-orrery .rq .orr-head strong{font:700 clamp(17px,1.36vw,23px)/1.35 "Source Han Serif SC",SimSun,serif}
.bm-orrery .rq .orr-head button{font-size:14px;padding:4px 8px;color:#e9dfc5;min-height:31px}
.bm-orrery .rq .rq-nav{margin-top:12px;border-bottom:1px solid #f3cd8d42;justify-content:space-between}
.bm-orrery .rq .rq-nav button{border-radius:0;min-height:35px;padding:6px 8px;font-size:14px;color:#b6c4d1;border-bottom:2px solid transparent}
.bm-orrery .rq .rq-nav button[aria-pressed=true]{color:#ffe1a7;border-color:#efc174}
.bm-orrery .rq .rq-nav button[data-act=challenge]{font-variant-numeric:tabular-nums;text-decoration:underline;text-underline-offset:4px}
.bm-orrery .rq .rq-summary{margin:12px 0 14px;justify-content:space-between;color:#b7c1ce;font-size:13px;line-height:1.6}
.bm-orrery .rq .rq-summary b{font:600 16px/1.2 Georgia,serif;color:#fce4ad}
.bm-orrery .rq .orr-question{font-size:17px;line-height:1.48;margin:9px 0 12px}
.bm-orrery .rq .orr-crop{height:clamp(130px,29vh,345px)}
.bm-orrery .rq .orr-options{margin-top:10px;gap:6px}
.bm-orrery .rq .orr-options button{padding:6px 12px;min-height:37px}
.bm-orrery .rq .orr-pair-cover{height:clamp(120px,27vh,311px)}
.bm-orrery .rq .orr-pair button{gap:8px;padding:7px}
.bm-orrery .rq .orr-pair button:disabled{opacity:1}
.bm-orrery .rq .orr-pair button span{white-space:normal;overflow-wrap:anywhere;font-size:15px}
.bm-orrery .rq .rq-end{margin-top:12px}
.bm-orrery .rq .rq-end button,.bm-orrery .rq .rq-run button{border:1px solid #f7d79662;min-height:36px;font-size:14px;padding:6px 12px;border-radius:4px}
.bm-orrery .rq .rq-end button:first-child{background:#f2d398;color:#1d2335;font-weight:600}
.bm-orrery .rq .rq-end button:first-child:hover{background:#ffe2ac}
.bm-orrery .rq a{color:#f5d9a3;text-decoration:underline;text-underline-offset:4px}
.bm-orrery .rq .rq-link{font-size:14px;margin-left:5px}
.bm-orrery .rq :is(.orr-credit,.rq-source-note){display:block;margin-top:12px;color:#bfccda;font-size:12px}
.bm-orrery .rq .rq-source-note:not([hidden]) + .orr-credit{margin-top:1px}
.bm-orrery .rq .rq-history{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding-block:13px;border-block:1px solid #f5d3993b}
.bm-orrery .rq .rq-history b{display:block;font:600 18px/1.45 Georgia,serif}
.bm-orrery .rq :is(small,p){color:#c9d3de;font-size:13px;line-height:1.65;overflow-wrap:anywhere}
.bm-orrery .rq .rq-challenge{margin:14px 0 7px}
.bm-orrery .rq .rq-challenge p{margin:8px 0 12px}
.bm-orrery .rq .rq-run{margin-bottom:8px}
.bm-orrery .rq .rq-run input,.bm-orrery .rq textarea{padding:6px 10px;background:#101c31;border:1px solid #ffe4a566;color:#fff2d2;font-size:16px;letter-spacing:.04em;width:110px;min-height:37px;box-shadow:none}
.bm-orrery .rq textarea{display:block;width:100%;font-size:14px;min-height:85px}
.bm-orrery .rq .rq-message{font-size:15px;color:#f1dfbb;line-height:1.7;margin:12px 0}
@media(max-width:840px){.bm-orrery .orr-quiz.rq{width:clamp(340px,56vw,420px)}}
@media(max-width:610px){.bm-orrery .orr-quiz.rq{width:calc(100% - 2 * var(--gap));padding:13px 15px}}
@media(max-width:435px){.bm-orrery .rq .rq-nav button{padding-inline:4px;font-size:13px}.bm-orrery .rq .rq-summary{font-size:12px;gap:4px}.bm-orrery .rq .rq-summary b{font-size:14px}}
@media(max-height:745px){.bm-orrery .orr-quiz.rq{top:calc(var(--bar) + 10px);max-height:calc(100% - var(--bar) - 20px);padding-block:12px}.bm-orrery .rq .rq-nav,.bm-orrery .rq .orr-credit{margin-top:6px}.bm-orrery .rq .rq-summary,.bm-orrery .rq .orr-question{margin-block:6px}.bm-orrery .rq .orr-crop{height:25vh}.bm-orrery .rq .orr-pair-cover{height:25vh}}
@media(max-width:380px){
 .bm-orrery .rq .orr-head strong{font-size:15px}
 .bm-orrery .rq .orr-head button{padding-inline:3px;font-size:13px}
 .bm-orrery .rq .rq-tabs{gap:1px}
 .bm-orrery .rq .rq-nav button{font-size:12px;padding-inline:3px}
}
@media(max-height:600px){
 .bm-orrery .rq .orr-crop{height:19vh}
 .bm-orrery .rq .orr-pair-cover{height:20vh}
 .bm-orrery .rq .orr-options button{min-height:32px;font-size:14px;padding-block:4px}
}
`;
