"use strict";
module.exports=`
.rx-arrival{position:fixed;z-index:10020;display:flex;align-items:center;gap:13px;box-sizing:border-box;padding:10px 12px 10px 10px;min-height:94px;isolation:isolate;box-shadow:0 14px 46px #27190e36,0 2px 5px #24100022;color:#342e25;background:#fffaef;border:1px solid #d6c29f;border-radius:5px;font-size:13px;line-height:1.3}
.rx-arrival .rx-print{width:51px;height:73px;background:#464960;color:#ffedbf;position:relative;display:grid;place-items:center;font:700 23px serif;border-radius:2px;overflow:hidden;flex-shrink:0}
.rx-arrival .rx-poster{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.rx-arrival .rx-paper{flex:1;min-width:0;padding:0 8px 0 0}
.rx-arrival .rx-title{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:17px;margin:4px 0}
.rx-arrival .rx-slot{color:#76664e;font-size:12px}
.rx-arrival .rx-stamp{font:700 18px serif;letter-spacing:.12em;transform:rotate(-12deg);padding:5px 6px;color:#a1432f;border:3px double currentColor;border-radius:3px;flex-shrink:0;margin:0 14px 0 10px}
.rx-arrival .rx-stamp:before{content:"";position:absolute;top:-39px;left:-19px;height:92px;border-left:1px dashed #cebfa5;transform:rotate(12deg)}
.rx-arrival button.rx-close,.rx-arrival button.rx-original{background:none!important;color:#424771!important;box-shadow:none!important;border:none!important;cursor:pointer;height:auto!important;font-size:13px!important;padding:0!important}
.rx-arrival button.rx-original:hover{text-decoration:underline}
.rx-arrival button.rx-close{position:absolute;right:3px;top:3px;width:24px;height:24px!important;font-size:17px!important;color:#655846!important}
.curator-desk-root .curator-mount-catalog{--rx-ink:var(--bm7-text,var(--text-normal));--rx-dim:var(--bm7-text-dim,var(--text-muted));--rx-rule:var(--bm7-border,var(--background-modifier-border));--rx-spot:var(--bm7-accent,var(--interactive-accent));gap:0!important}
.curator-desk-root .curator-mount-catalog :is(.curator-catalog-header,.curator-catalog-toolbar,.curator-catalog-tagbar){background:none!important;box-shadow:none!important;border:0!important;border-radius:0!important;padding:0!important;min-width:0}
.curator-desk-root .curator-mount-catalog .curator-catalog-header{margin:0 0 12px!important;gap:9px!important}
.curator-desk-root .curator-mount-catalog .curator-catalog-header .curator-section-title{font-family:"Source Han Serif SC","Songti SC","SimSun",serif;font-size:24px!important;letter-spacing:.05em!important}
.curator-desk-root .curator-mount-catalog .curator-section-badge{font-variant-numeric:tabular-nums;background:none!important;border:0!important;color:var(--rx-dim)!important;padding:0!important;font-size:13px!important}
.curator-desk-root .curator-mount-catalog .curator-catalog-toolbar{gap:8px!important;margin:0 0 12px!important}
.curator-desk-root .curator-mount-catalog .curator-catalog-tagbar{flex-wrap:wrap!important;gap:5px!important;margin:0!important}
.curator-desk-root .curator-mount-catalog .curator-catalog-reset-btn[hidden]{display:none!important}
.curator-desk-root .curator-mount-catalog .curator-gallery-grid{gap:24px 17px!important;grid-template-columns:repeat(auto-fill,minmax(min(100%,178px),1fr))!important}
.curator-desk-root .curator-mount-catalog .curator-gallery-card{min-width:0!important;background:none!important;box-shadow:none!important;border:0!important;border-radius:0!important;overflow:visible!important}
.curator-desk-root .curator-mount-catalog .curator-gallery-poster-wrap{border-radius:4px 8px 8px 4px!important;box-shadow:0 5px 10px -4px #16122b55,0 1px 2px #0002!important;overflow:hidden!important}
.curator-desk-root .curator-mount-catalog .curator-gallery-poster-wrap:after{content:"";pointer-events:none;position:absolute;inset:0;background:linear-gradient(90deg,#0003 0,transparent 3%,#fff4 4%,#0003 5%,transparent 7%);z-index:1}
.curator-desk-root .curator-mount-catalog .curator-gallery-info{padding:10px 0 0!important;display:flex!important;gap:3px!important}
.curator-desk-root .curator-mount-catalog .curator-gallery-title{font-size:14px!important;line-height:1.36!important;height:2.72em!important;min-height:2.72em!important;max-height:2.72em!important}
.curator-desk-root .curator-mount-catalog :is(.curator-gallery-meta,.curator-gallery-distinguisher,.curator-gallery-tag-chip,.curator-gallery-add-tag){font-size:12px!important}
.curator-desk-root .curator-mount-catalog .curator-gallery-footer{padding-top:0!important;margin-top:2px!important;border:0!important;gap:6px!important}
.curator-desk-root .curator-mount-catalog .curator-gallery-quiet-actions{border-top:1px solid var(--rx-rule);padding-top:5px!important;opacity:1!important;gap:4px!important}
.curator-desk-root .curator-mount-catalog button.curator-gallery-quiet-link{padding:2px!important;min-height:26px!important;color:var(--rx-ink)!important;font-size:12px!important;opacity:1!important}
.curator-desk-root .curator-mount-catalog button.rx-online,.curator-desk-root .curator-mount-catalog button.curator-gallery-quiet-link.is-play{color:var(--rx-spot)!important;font-weight:650!important;cursor:pointer}
.curator-desk-root .curator-mount-catalog button.rx-online:before{content:"";display:inline-block;border-left:7px solid currentColor;border-top:5px solid transparent;border-bottom:5px solid transparent;margin-right:5px}
.curator-desk-root .curator-mount-catalog .col-title button.rx-online{display:inline-flex!important;align-items:center!important;margin:4px 0 0!important;padding:2px 0!important;min-height:24px!important;background:none!important;box-shadow:none!important;border:none!important;font-size:12px!important}
.curator-desk-root .rx-years{display:flex;align-items:flex-end;gap:4px;flex-wrap:wrap;border-bottom:1px solid var(--rx-rule);margin:4px 0 15px;padding-bottom:5px}
.curator-desk-root .rx-years[hidden]{display:none!important}
.curator-desk-root .rx-years button.rx-year{display:flex;align-items:flex-end;justify-content:center;gap:5px;background:none!important;border:0!important;box-shadow:none!important;padding:4px 8px!important;color:var(--rx-dim)!important;font:500 13px/1.1 var(--font-interface,sans-serif)!important;cursor:pointer;height:32px!important;min-width:0;white-space:nowrap;font-variant-numeric:tabular-nums!important;border-radius:3px!important}
.curator-desk-root .rx-years button.rx-year:hover,.curator-desk-root .rx-years button.rx-year[aria-pressed=true]{background:color-mix(in srgb,var(--rx-spot) 10%,transparent)!important;color:var(--rx-ink)!important}
.curator-desk-root .rx-year i{width:4px;background:var(--rx-spot);border-radius:1px;opacity:.58}
.curator-desk-root .rx-year[aria-pressed=true] i{opacity:1}
@container curator-desk (max-width:640px){
.curator-desk-root .curator-mount-catalog .curator-gallery-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:18px 12px!important}
.curator-desk-root .curator-mount-catalog .curator-catalog-header-controls{gap:5px!important;flex-wrap:wrap!important}
.curator-desk-root .curator-mount-catalog .curator-gallery-quiet-actions{flex-wrap:wrap!important;justify-content:flex-start!important}
.curator-desk-root .curator-mount-catalog .curator-gallery-quiet-actions .is-more-btn{margin-left:auto!important}
.curator-desk-root .rx-years button.rx-year{padding:3px 5px!important}
}
`;
