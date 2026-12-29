"use strict";
module.exports=`
.bm-orrery :is(.orr-layers,.orr-pager){display:none}
.bm-orrery.orr-table :is(.orr-tools,.orr-book,.orr-bar),.bm-orrery.orr-playing button[data-act=table]{display:none!important}
.bm-orrery.orr-table .orr-wash{background:linear-gradient(180deg,#1a1d3080,transparent 30%,transparent 68%,#0e112571 79%,#0f1427f8 99%),linear-gradient(90deg,#1820354a,transparent 37%)}
.bm-orrery.orr-table .orr-blurb{top:auto;bottom:3vh;left:var(--gap);right:var(--gap);width:auto;display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:6px 26px;align-items:center}
.bm-orrery.orr-table .orr-title{grid-column:1;grid-row:2;font-size:clamp(19px,2vw,35px);white-space:nowrap;display:block;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.bm-orrery.orr-table .orr-key{grid-column:1;grid-row:1;letter-spacing:.06em}
.bm-orrery.orr-table .orr-info{grid-column:1;grid-row:3;max-width:100%;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.bm-orrery.orr-table .orr-actions{grid-column:3;grid-row:1/4;pointer-events:auto;flex-wrap:nowrap}
.bm-orrery.orr-table .orr-layers,.bm-orrery.orr-table .orr-pager{position:absolute;display:flex;align-items:center}
.bm-orrery.orr-table .orr-layers{top:calc(var(--bar) + 20px);left:var(--gap);background:#172239db;border:1px solid #efc78955;border-radius:6px;padding:3px}
.bm-orrery .orr-layers small{position:absolute;top:calc(100% + 9px);left:0;white-space:nowrap;color:#fff9e9;text-shadow:0 1px 4px #131221,0 0 8px #101427;font-size:13px}
.bm-orrery.orr-table .orr-pager{bottom:calc(3vh + 20px);left:49%;gap:9px;font-variant-numeric:tabular-nums}
.bm-orrery .orr-pager button{border:1px solid #ffe9b755;border-radius:50%;padding:9px}
.bm-orrery .orr-pager span{min-width:73px;text-align:center}
.bm-orrery :is(.orr-top,.orr-score-tabs,.orr-layers) button[aria-pressed=true]{background:#f4d999!important;color:#282441!important;border-radius:4px}
.bm-orrery.orr-table .orr-hint{bottom:21vh}
.bm-orrery.orr-table .orr-pager{pointer-events:auto}
.bm-orrery.orr-table .orr-layers button:hover{background:#f8dfad25}
.bm-orrery.orr-table .orr-title{text-shadow:0 1px 8px #111525}
.bm-orrery.orr-table .orr-quiz[hidden]{display:none!important}
.bm-orrery.orr-table .orr-pick{bottom:18vh}
.bm-orrery.orr-table .orr-key{color:#ffdfa4}
.bm-orrery.orr-table .orr-layers small{padding:4px 7px;background:#171d32a1;border-radius:3px}
.bm-orrery.orr-table .orr-pager{transform:translateX(-20%)}
@media(max-width:880px){.bm-orrery.orr-table .orr-pager{transform:none}}
.bm-orrery .orr-quiz.orr-scoring{width:clamp(415px,43vw,650px)}
.bm-orrery .orr-score-tabs,.bm-orrery .orr-score-end{display:flex;align-items:center;gap:10px;justify-content:space-between;margin-top:12px}
.bm-orrery .orr-score-tabs{justify-content:start;border-block:1px solid #eacb8f35;padding:7px 0}
.bm-orrery .orr-score-tabs button,.bm-orrery .orr-layers button{padding:7px 13px;font-size:14px}
.bm-orrery .orr-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.bm-orrery .orr-pair button{width:100%;height:auto;display:flex;white-space:normal;align-self:stretch;justify-content:start;position:relative;flex-direction:column;gap:12px;padding:8px;background:#10182c77;border:1px solid #ddd4ad3b}
.bm-orrery .orr-pair button:is(:hover,.is-correct){border-color:#f3cf81;background:#ffe49214}
.bm-orrery .orr-pair button span{font:600 16px/1.45 "Microsoft YaHei";overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.bm-orrery .orr-pair-cover{height:clamp(126px,31vh,340px);width:100%;background:linear-gradient(140deg,#665252,#232947);border-radius:2px}
.bm-orrery .orr-pair-cover img{width:100%;height:100%;display:block;object-fit:contain}
.bm-orrery .orr-pair b{position:absolute;top:16px;left:0;background:#111f38;color:#fff;padding:5px 16px;font:700 23px Georgia}
.bm-orrery .orr-pair .is-correct b,.bm-orrery .orr-score-end button{color:#352634;background:#fee09d}
.bm-orrery .orr-credit{display:block;margin-top:15px;color:#bcc0ca;font-size:12px}
.bm-orrery .orr-credit a{color:#f0d299;text-decoration:underline;text-underline-offset:3px}
@media(max-width:1190px){.bm-orrery .orr-top{gap:4px}.bm-orrery .orr-top button{padding-inline:8px}.bm-orrery .orr-brand{font-size:17px}.bm-orrery .orr-top input[type=search]{width:165px}}
@media(max-width:1060px){.bm-orrery .orr-top button span{display:none}.bm-orrery .orr-top button[data-act=table] span{display:inline}.bm-orrery .orr-brand{font-size:16px;letter-spacing:.03em}.bm-orrery.orr-table .orr-pager{left:44%}.bm-orrery.orr-table .orr-blurb{grid-template-columns:39% 1fr auto}}
@media(max-width:880px){.bm-orrery.orr-table .orr-pager{bottom:17vh;left:auto;right:var(--gap);background:#10192da1;border-radius:6px;padding:2px}.bm-orrery.orr-table .orr-blurb{grid-template-columns:minmax(0,1fr) auto}.bm-orrery.orr-table .orr-actions{grid-column:2}}
@media(max-width:745px){.bm-orrery .orr-top button[data-act=table] span{display:none}.bm-orrery .orr-top input[type=search]{width:125px}.bm-orrery .orr-top{gap:2px}.bm-orrery .orr-brand{font-size:0;gap:0}}
@media(max-width:530px){.bm-orrery .orr-top{padding-inline:7px}.bm-orrery .orr-brand,.bm-orrery .orr-search svg{display:none}.bm-orrery .orr-top .orr-search{padding-left:0;flex:1;min-width:42px}.bm-orrery .orr-top input[type=search]{width:100%;min-width:0}.bm-orrery .orr-top button{padding-inline:5px;min-width:29px}.bm-orrery.orr-table .orr-actions{grid-column:1;grid-row:4}.bm-orrery.orr-table .orr-pager{bottom:3vh}.bm-orrery.orr-table .orr-info{display:none}.bm-orrery .orr-layers button{padding:7px}.bm-orrery .orr-pager span{min-width:42px}.bm-orrery.orr-table .orr-pager{gap:1px}}
`;
