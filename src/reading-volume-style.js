"use strict";
module.exports=`
.bm-orrery .orr-volume{display:none}
.bm-orrery.orr-reading>:not(canvas):not(.orr-volume):not(style){visibility:hidden;opacity:0!important;pointer-events:none!important;transition:opacity .24s ease,visibility 0s linear .24s}
.bm-orrery.orr-reading .orr-blurb .orr-book{opacity:0!important}
.bm-orrery.orr-reading .orr-volume{animation:orr-vol-enter .34s ease-out both}
.bm-orrery.orr-returning .orr-blurb .orr-book{animation:orr-vol-return .52s ease both}
@keyframes orr-vol-return{0%,73%{opacity:0}100%{opacity:1}}
@keyframes orr-vol-enter{from{opacity:0}to{opacity:1}}
@media(prefers-reduced-motion:reduce){.bm-orrery .orr-volume{animation:none!important}}
.bm-orrery.orr-reading .orr-volume{display:flex;position:absolute;inset:0;flex-direction:column;justify-content:space-between;align-items:center;pointer-events:none}
.bm-orrery.orr-reading canvas{cursor:pointer}
.bm-orrery :is(.orr-vbar,.orr-vfoot){display:flex;align-items:center;gap:16px;pointer-events:auto;background:#142038ec;color:#fff4d9;border:1px solid #b59a673d}
.bm-orrery .orr-vbar{width:100%;justify-content:space-between;padding:10px var(--gap)}
.bm-orrery .orr-vbar strong{min-width:0;white-space:nowrap;font:600 19px "SimSun";overflow:hidden;text-overflow:ellipsis}
.bm-orrery .orr-vfoot{border-radius:6px;padding:3px;margin-bottom:12px;font-variant-numeric:tabular-nums}
.bm-orrery :is(.orr-vbar,.orr-vfoot) button{color:#ffefcf;white-space:nowrap;flex-shrink:0}
.bm-orrery .orr-alt{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
@media(max-width:700px){.bm-orrery .orr-vbar{gap:3px;padding:9px 6px}.bm-orrery .orr-vbar strong{font-size:15px}.bm-orrery :is(.orr-vbar,.orr-vfoot) button{padding:7px;font-size:14px}.bm-orrery .orr-views button{font-size:13px;padding:7px}}
@media(max-width:484px){.bm-orrery.orr-table .orr-views{top:calc(var(--bar) + 69px)}.bm-orrery.orr-table .orr-layers small{display:none}}
`;
