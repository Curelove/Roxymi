"use strict";
const { h, icon } = require("./v07-core.js");
const { seedCatalog } = require("./random-collection.js");
const {
  currentSeason, periodOf, localTarget, requestTarget, compareOutside, fetchSeason, readSeason, rememberSeason, isFresh, readPicks, writePicks,
  switchPick, updatePicks, rankRows, visibleRows, indexLibrary, DEFAULT_MIN, MAX_SELECTIONS
} = require("./online-ratings-data.js");
const CSS = String.raw`
/* A comparison uses the current reading-room paper and ink, including the system theme. */
.bm9rc .rx-or-heading{display:flex;align-items:center;gap:8px 16px;flex-wrap:wrap;min-width:0}
.bm9rc .rx-or-heading .bm9rc-seg{width:max-content;margin:0;max-width:100%}
.bm9rc .rx-or-heading button.bm9rc-segbtn{height:29px!important;padding:0 12px}
.bm9rc .rx-or-panel{
  --ro-color:color-mix(in srgb,var(--bm7-accent) 75%,var(--bm7-ink));
  --ro-tint:color-mix(in srgb,var(--bm7-accent) 10%,transparent);
  --ro-muted:color-mix(in srgb,var(--bm7-ink-2) 90%,var(--bm7-ink));
  --ro-line:color-mix(in srgb,var(--bm7-ink) 12%,transparent);
  display:flex;flex-direction:column;gap:13px;min-width:0;color:var(--bm7-ink);font-size:14px;line-height:1.45}
.bm9rc .rx-or-panel [hidden]{display:none!important}
.bm9rc .rx-or-panel :is(button,input,select){font-family:inherit!important;min-width:0;max-width:100%;font-size:13px!important}
.bm9rc .rx-or-panel :is(button,select){margin:0;cursor:pointer;box-shadow:none!important}
.bm9rc .rx-or-panel :is(button,input,select):focus-visible{outline:2px solid var(--ro-color)!important;outline-offset:1px}
.bm9rc .rx-or-panel button{display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:0 10px;color:var(--ro-muted)!important;background:transparent!important;border:none!important;min-height:0;height:32px!important;font-weight:600;border-radius:7px;white-space:nowrap;line-height:1.2}
.bm9rc .rx-or-panel button svg{flex:none;pointer-events:none}
.bm9rc .rx-or-panel button:hover,.bm9rc .rx-or-panel button[aria-pressed="true"]{background:var(--ro-tint)!important;color:var(--ro-color)!important}
.bm9rc .rx-or-heading button.bm9rc-segbtn,.bm9rc .rx-or-panel .rx-or-seg button{color:var(--bm7-ink-2)!important}
.bm9rc .rx-or-heading button.bm9rc-segbtn.is-on,.bm9rc .rx-or-panel .rx-or-seg button[aria-pressed="true"]{color:var(--bm7-ink)!important;background:var(--bm7-seg-active-bg)!important;box-shadow:var(--bm7-seg-active-shadow)!important}
.bm9rc .rx-or-panel button:disabled{opacity:.6;cursor:default}
.bm9rc .rx-or-panel :is(input,select){margin:0;height:34px!important;border:1px solid var(--ro-line)!important;box-shadow:none!important;border-radius:8px;line-height:1.2;padding:0 9px!important;color:var(--bm7-ink)!important;background:var(--bm7-surface)!important}
.bm9rc .rx-or-panel select{appearance:auto!important;padding:0 5px!important;}
.bm9rc .rx-or-panel select option{background:var(--bm7-surface);color:var(--bm7-ink)}
.bm9rc .rx-or-panel input::placeholder{color:var(--ro-muted)!important;opacity:.88}
.bm9rc .rx-or-panel .bm9rc-title{margin:0!important;color:var(--bm7-ink)!important}
.rx-or-top,.rx-or-info,.rx-or-tools,.rx-or-group,.rx-or-meta,.rx-or-hints,.rx-or-tally{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0}
.rx-or-top,.rx-or-tally,.rx-or-hints{justify-content:space-between}
.rx-or-panel .rx-or-meta{font-size:12px;color:var(--ro-muted);gap:5px 12px;overflow-wrap:anywhere}
.rx-or-tools{align-items:center;gap:9px 16px;justify-content:space-between}
.rx-or-panel .rx-or-group{gap:7px 10px;color:var(--ro-muted);font-size:12px;font-weight:600}
.rx-or-seg{display:flex;max-width:100%;gap:2px;padding:3px;background:var(--bm7-seg-bg);border-radius:10px}
.bm9rc .rx-or-panel .rx-or-seg button{height:29px!important;padding:0 10px}
.rx-or-panel .rx-or-info{font-size:12px;color:var(--ro-muted);line-height:1.6;gap:4px 12px;overflow-wrap:anywhere}
.rx-or-panel .rx-or-info strong{font-weight:700;color:var(--ro-color)}
.bm9rc .rx-or-panel .rx-or-refresh{background:var(--ro-tint)!important;color:var(--ro-color)!important}
.bm9rc .rx-or-panel .rx-or-refresh:hover{background:color-mix(in srgb,var(--bm7-accent) 16%,transparent)!important}
.rx-or-layout{display:grid;grid-template-columns:minmax(0,1.88fr) minmax(288px,1fr);gap:18px;align-items:start;min-width:0}
.rx-or-main{display:flex;flex-direction:column;min-width:0;background:var(--bm7-panel-bg);border:1px solid var(--bm7-line);border-radius:var(--bm7-radius,16px);box-shadow:var(--bm7-shadow);overflow:hidden}
.rx-or-hints{padding:12px 16px 11px;gap:8px 12px;font-size:12px;color:var(--ro-muted);justify-content:flex-start}
.rx-or-hints .rx-or-info{margin-left:auto}
.rx-or-hints .rx-or-pinned{gap:4px}
.rx-or-period select:last-child{display:none}
.bm9rc .rx-or-panel .rx-or-more{display:flex;width:100%;height:40px!important;border-radius:0;border-top:1px solid var(--ro-line)!important;color:var(--ro-color)!important}
.bm9rc .rx-or-hints input{width:155px;flex:1 1 128px;max-width:305px}
.bm9rc .rx-or-panel .rx-or-clear{height:27px!important;font-size:12px!important;padding:0 7px;color:var(--ro-color)!important}
.rx-or-scroll{overflow-y:auto;max-height:clamp(360px,calc(100vh - 427px),860px);min-width:0;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--bm7-ink) 20%,transparent) transparent;outline-offset:-3px}
.rx-or-row{display:grid;grid-template-columns:38px minmax(0,1fr) 76px 58px 34px 34px;gap:6px;align-items:center;padding:9px 15px;min-width:0}
.rx-or-row + .rx-or-row{border-top:1px solid var(--ro-line)}
.rx-or-columns{border-block:1px solid var(--ro-line);font-size:12px;color:var(--ro-muted);background:var(--rc-faint);padding-block:7px}
.rx-or-col,.rx-or-slot{text-align:center;min-width:0}
.rx-or-row[data-pin]{background:var(--ro-tint);box-shadow:inset 3px 0 var(--ro-color)}
.rx-or-row:not(.rx-or-columns):hover{background:color-mix(in srgb,var(--bm7-accent) 6%,var(--bm7-panel-bg))}
.rx-or-panel .rx-or-target{display:flex;align-items:center;flex-wrap:wrap;gap:5px 12px;padding:8px 12px;border-inline-start:3px solid var(--ro-color);background:linear-gradient(90deg,var(--ro-tint),transparent);color:var(--ro-muted);font-size:13px}
.rx-or-target .rx-or-about{display:flex;flex:1 1 210px;min-width:0;align-items:baseline;flex-wrap:wrap;gap:2px 12px;overflow-wrap:anywhere}
.rx-or-about strong{font-size:15px;color:var(--bm7-ink)}
.rx-or-about b{font-weight:650;color:var(--ro-color)}
.rx-or-about small{font-size:12px;flex-basis:100%;display:flex;flex-wrap:wrap;gap:2px 10px}
.rx-or-about small span{max-width:100%;overflow-wrap:anywhere}
.rx-or-target .rx-or-actions{display:flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0}
.bm9rc .rx-or-panel .rx-or-target button{color:var(--ro-color)!important;height:29px!important;padding-inline:7px}
.bm9rc .rx-or-panel .rx-or-target .rx-or-alternate{background:var(--ro-tint)!important}
.bm9rc .rx-or-panel .rx-or-target .rx-or-alternate:hover{background:color-mix(in srgb,var(--ro-color) 18%,transparent)!important}
.rx-or-panel .rx-or-row[aria-current="true"]{background:color-mix(in srgb,var(--bm7-accent) 15%,var(--bm7-panel-bg));box-shadow:inset 4px 0 var(--ro-color)}
.rx-or-panel .rx-or-row[aria-current="true"] .rx-or-num,.rx-or-panel .rx-or-row .rx-or-here{color:var(--ro-color)}
.rx-or-num{font-size:16px;line-height:1.3;font-weight:700;letter-spacing:-.02em;text-align:center;color:var(--ro-muted)}
.rx-or-num[data-place]{font-size:18px;color:var(--ro-color)}
.rx-or-name{display:flex;min-width:0;flex-direction:column;align-items:flex-start;gap:3px}
.bm9rc .rx-or-panel button.rx-or-subject{display:flex;justify-content:flex-start;height:auto!important;max-width:100%;padding:2px 0;gap:4px;font-size:14px!important;font-weight:650;color:var(--bm7-ink)!important;background:none!important}
.bm9rc .rx-or-panel .rx-or-subject:hover{color:var(--ro-color)!important;text-decoration:underline}
.bm9rc .rx-or-panel .rx-or-subject svg{opacity:.7}
.rx-or-slot{display:flex;flex-direction:column;align-items:center;gap:2px;text-align:center;min-width:0;overflow-wrap:anywhere}
.rx-or-slot strong{font-size:17px!important;line-height:1.25;color:var(--ro-color);font-weight:750}
.rx-or-slot + .rx-or-slot strong,.rx-or-row[data-unranked] .rx-or-slot strong{color:var(--ro-muted);font-weight:550;font-size:14px!important}
.rx-or-slot small,.rx-or-name small,.rx-or-tip{font-size:12px!important;line-height:1.35;color:var(--ro-muted);overflow-wrap:anywhere}
.rx-or-slot small{word-break:break-all}
.rx-or-outside{font-size:12px;color:var(--ro-muted)}
.rx-or-outside summary{cursor:pointer;color:var(--ro-color);width:fit-content;font-weight:600}
.rx-or-outsider{display:flex;gap:8px;align-items:center;min-width:0;padding-block:3px}
.bm9rc .rx-or-panel button.rx-or-locate{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;text-align:left;padding:0 7px;flex:1 1 auto}
.rx-or-outsider .rx-or-flag{flex:0 0 30px}
.rx-or-out-list{max-height:160px;overflow-y:auto;scrollbar-width:thin}
.rx-or-clip{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-or-name small{max-width:100%}
.rx-or-name small b{font-weight:650;color:var(--bm7-ink)}
.rx-or-name .rx-or-own{display:none}
.bm9rc .rx-or-panel .rx-or-flag{width:32px;padding:0}
.bm9rc .rx-or-panel .rx-or-flag[aria-pressed="true"] svg{stroke-width:2px}
.bm9rc .rx-or-panel .rx-or-pin[aria-pressed="true"] svg path{fill:currentColor}
.rx-or-side{min-width:0;display:flex;flex-direction:column;gap:16px;padding:10px 5px 0 8px}
.rx-or-summary{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 11px;min-width:0;color:var(--ro-muted);font-size:13px}
.rx-or-summary strong{font-size:32px;line-height:1.1;color:var(--bm7-ink);letter-spacing:-.025em}
.rx-or-summary b{font-size:16px;color:var(--bm7-ink);font-weight:650}
.rx-or-tally{line-height:1.45;font-size:14px;gap:4px 10px}
.rx-or-tally > b{font-size:15px;font-weight:700}
.rx-or-breakdown{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:7px}
.bm9rc .rx-or-panel button.rx-or-stat{font-size:12px!important;line-height:1.4;padding:0 6px;height:25px!important;border-radius:5px}
.rx-or-caption{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px;margin-top:18px}
.rx-or-caption b{font-size:14px;color:var(--bm7-ink)}
.rx-or-caption small{font-size:12px;color:var(--ro-muted)}
.rx-or-tally small{font-size:12px;color:var(--ro-muted)}
.rx-or-graphic{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;min-width:0;margin:10px 0 0}
.bm9rc .rx-or-panel button.rx-or-band{position:relative;display:grid;grid-template-rows:minmax(0,1fr) auto;line-height:1.25;padding:0 2px 4px;height:126px!important;font-size:12px!important;font-weight:500}
.rx-or-band .rx-or-bar{display:flex;width:100%;height:100%;justify-content:flex-end;align-items:center;flex-direction:column;gap:4px;padding-bottom:6px}
.rx-or-band .rx-or-bar b{font-size:12px;font-weight:700;color:var(--bm7-ink)}
.rx-or-band .rx-or-bar i{display:block;width:64%;max-width:36px;border-radius:4px 4px 1px 1px;background:linear-gradient(180deg,color-mix(in srgb,var(--bm7-accent) 74%,transparent),color-mix(in srgb,var(--bm7-accent) 38%,transparent));min-height:2px}
.rx-or-band[aria-pressed="true"] .rx-or-bar i,.rx-or-band:hover .rx-or-bar i{background:var(--bm7-accent)}
.rx-or-band .rx-or-bar b{display:flex;align-items:center;justify-content:center;gap:1px}
.rx-or-band .rx-or-bar b svg{fill:var(--ro-color);stroke:var(--ro-color)}
.rx-or-fixed{display:flex;flex-direction:column;gap:8px;min-width:0;padding-top:12px;border-top:1px solid var(--ro-line)}
.rx-or-fixed-list{display:flex;flex-direction:column;max-height:214px;overflow-y:auto;scrollbar-width:thin;min-width:0}
.bm9rc .rx-or-panel button.rx-or-favorite{display:grid;width:100%;grid-template-columns:44px minmax(0,1fr) auto;gap:8px;padding:0 7px 0 0;text-align:left;height:35px!important}
.rx-or-favorite b{text-align:center;color:var(--ro-color)}
.rx-or-favorite small{color:var(--ro-muted);font-size:12px}
.rx-or-favorite small em{font-style:normal;color:var(--ro-color);font-weight:650}
.rx-or-empty{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:8px;text-align:center;padding:48px 18px;color:var(--ro-muted);font-size:13px;overflow-wrap:anywhere}
.rx-or-empty strong{font-size:16px;font-weight:700;color:var(--bm7-ink)}
.rx-or-help{min-width:0;font-size:12px;color:var(--ro-muted);line-height:1.7}
.rx-or-help summary{cursor:pointer;width:fit-content;color:var(--ro-color);font-weight:650;margin-bottom:4px}
.rx-or-help p{margin:5px 0;overflow-wrap:anywhere}
@container bm9rc (max-width:1000px){
 .rx-or-layout{gap:12px;grid-template-columns:minmax(0,1.72fr) minmax(270px,1fr)}
 .rx-or-row{padding-inline:9px;grid-template-columns:33px minmax(0,1fr) 66px 42px 32px 32px;gap:3px}
 .rx-or-hints{padding-inline:12px}
}
@container bm9rc (max-width:835px){
 .rx-or-layout{grid-template-columns:minmax(0,1fr)}
 .rx-or-side{grid-row:1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px 24px;padding:0 4px}
 .rx-or-fixed{padding:0;border:none}
 .rx-or-fixed-list{max-height:146px}
 .rx-or-help{grid-column:1/-1}
 .bm9rc .rx-or-panel button.rx-or-band{height:94px!important}
 .rx-or-scroll{max-height:clamp(365px,64vh,850px)}
}
@container bm9rc (max-width:550px){
 .bm9rc .rx-or-panel{gap:10px}
 .rx-or-side{display:flex;gap:8px;min-width:0;padding:0 2px}
 .rx-or-summary strong{font-size:23px}
 .rx-or-graphic{margin-top:6px}
 .rx-or-fixed{padding-top:8px;border-top:1px solid var(--ro-line);gap:4px}
 .rx-or-fixed-list{max-height:106px}
 .rx-or-group,.rx-or-tools{gap:6px}
 .rx-or-period .rx-or-seg{display:none}
 .rx-or-period select:last-child{display:inline-block}
 .rx-or-caption{margin-top:10px}
 .rx-or-breakdown{margin-top:3px}
 .rx-or-panel .rx-or-meta{gap:4px 6px;font-weight:500}
 .rx-or-panel .rx-or-top>.rx-or-group{width:100%;justify-content:space-between}
 .rx-or-panel .rx-or-top{gap:3px}
 .bm9rc .rx-or-panel .rx-or-seg button{padding:0 8px;font-size:12px!important}
 .rx-or-row{grid-template-columns:26px minmax(0,1fr) 61px 31px 31px;padding-inline:6px;gap:2px}
 .rx-or-col.rx-or-mine,.rx-or-slot.rx-or-mine{display:none}
 .rx-or-name .rx-or-own{display:inline}
 .rx-or-num,.rx-or-num[data-place]{font-size:14px}
 .rx-or-hints{padding:9px;gap:5px 6px}
 .bm9rc .rx-or-hints input{max-width:100%;flex-basis:110px}
 .bm9rc .rx-or-panel .rx-or-flag{width:30px}
 .rx-or-name small{white-space:normal;overflow-wrap:anywhere}
 .rx-or-tally > b{font-size:13px}
 .rx-or-tally small{font-size:12px}
 .bm9rc .rx-or-panel button.rx-or-band{height:74px!important;padding-inline:0}
 .bm9rc .rx-or-panel .rx-or-subject svg{width:11px;height:11px}
 .rx-or-columns .rx-or-col:first-child{margin-right:3px;white-space:nowrap}
 .rx-or-columns>span:nth-child(2){margin-left:3px}
 .bm9rc .rx-or-panel button.rx-or-subject{font-size:13px!important;white-space:normal;text-align:left}
 .rx-or-subject .rx-or-clip{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal;overflow-wrap:anywhere;line-height:1.38}
}
@container bm9rc (max-width:330px){
 .bm9rc .rx-or-panel .rx-or-seg button{padding:0 5px}
 .rx-or-row{padding-inline:2px;grid-template-columns:24px minmax(0,1fr) 55px 28px 28px}
 .rx-or-panel .rx-or-group{gap:4px}
 .bm9rc .rx-or-panel .rx-or-group select{padding:0!important}
 .bm9rc .rx-or-panel .rx-or-group :is(select,button){font-size:12px!important}
 .rx-or-panel .rx-or-meta{font-size:12px}
 .rx-or-panel .rx-or-top .rx-or-refresh{padding-inline:4px}
 .rx-or-favorite small em{display:none}
 .rx-or-panel .rx-or-hints{padding-inline:6px}
 .rx-or-graphic{gap:2px}
 .bm9rc .rx-or-panel .rx-or-flag{width:27px}
}
`;

const formatVotes = new Intl.NumberFormat("zh-CN");
const pad = n => String(n).padStart(2,"0");
const shortTime = t => {
  const date = new Date(t);
  return date.getFullYear() + "-" + pad(date.getMonth()+1) + "-" + pad(date.getDate()) +
    " " + pad(date.getHours()) + ":" + pad(date.getMinutes());
};
const score = n => n == null ? "—" : n.toFixed(1);
const errorHint = {
  limited:"Bangumi 正在限流，请稍后重试。",
  network:"未能读取 Bangumi 季度列表。",
  timeout:"Bangumi 季度列表响应超时。",
  service:"Bangumi 的季度列表暂时不可用。",
  format:"Bangumi 返回的资料不完整。",
  changed:"分页资料有变动，请稍后重试。",
  budget:"这季条目较多，暂时只列出已读部分。",
  stopped:"已停止更新。"
};
const btn = (cls, content, run, label) => h("button." + cls,
  {attr:{type:"button","aria-label":label},title:label,on:{click:run}}, content);
const pressed = (button, on) => {
  button.setAttribute("aria-pressed",String(!!on));
  button.classList.toggle("is-on",!!on);
  return button;
};

function heading(title, online, switchMode) {
  const group = h("div.bm9rc-seg",{attr:{role:"group","aria-label":"对比方式"}});
  for (const [key,name] of [["local","我的收藏"],["online","在线对比"]]) {
    const item = btn("bm9rc-b.bm9rc-segbtn",name,()=>switchMode(key === "online"));
    item.dataset.ratingMode = key;
    group.append(pressed(item, online === (key === "online")));
  }
  return h("div.rx-or-heading",[h("h2.bm9rc-title",{text:title}),group]);
}

function choice(label, options, value, onChange) {
  const el = h("select",{attr:{"aria-label":label}});
  el.addEventListener("change",()=>onChange(el.value));
  choices(el, options, value);
  return el;
}
function choices(el, options, value) {
  el.replaceChildren(...options.map(([key,text]) => h("option",{text,attr:{value:key}})));
  el.value = String(value);
}
const segment = label => h("div.rx-or-seg",{attr:{role:"group","aria-label":label}});
const tip = text => h("span.rx-or-tip",{text});
const emptyState = (title, sub, action) => h("div.rx-or-empty",[
  h("strong",{text:title}), tip(sub), action
]);

function initialState() {
  return {key:currentSeason(), minimum:DEFAULT_MIN, custom:false, format:"", query:"",
    onlyPins:false, band:-1, limit:80, scrollTop:0, target:null};
}
function fromLibrary(state, target) {
  return {...state, ...initialState(), minimum:state?.minimum || DEFAULT_MIN, key:target.key,
    target:{...target, original:target.key, locate:true}};
}

function mount(root, {plugin, items, openExternal, switchMode, state, request}) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const host = root.parentElement;
  const library = indexLibrary(items);
  const vault = plugin?.app?.vault?.getName?.() || "local";
  let storage;
  try { storage = win.localStorage; } catch (_) {}
  if (!state.key) Object.assign(state,initialState());
  if (!state.unsaved) state.selected = readPicks(storage,vault);
  let selected = state.selected;
  // Another tab can edit this vault's picks during a network request.
  // Merge just the visible action into the latest state, never stale selections.
  function latestPicks() {
    if (!state.unsaved) state.selected = selected = readPicks(storage,vault);
    return selected;
  }
  let epoch = 0, disposed = false, busy = false, progress = "", failure = "", fromCache = false;
  let noStore = false, notice = "", checking = false, checkError = "", probe = 0;
  if (state.target?.key !== state.key || state.custom) state.target = null;
  let snapshot = null, preview = null, model = null, visible = [];
  const alive = () => !disposed && host?.contains(root) && !host.classList.contains("is-workspace-pane-hidden");
  const save = () => { state.unsaved = !writePicks(storage,vault,selected); };
  const allPicks = () => [...selected.values()].filter(x => x.pick);

  const panel = h("section.rx-or-panel",{attr:{"aria-label":"在线评分对比"}});
  const title = heading("季度评分",true,switchMode);
  const metadata = h("div.rx-or-meta");
  const refresh = btn("rx-or-refresh","更新评分",()=>busy ? stop() : load(true));
  const top = h("header.rx-or-top",[title,h("div.rx-or-group",[metadata,refresh])]);
  const scope = segment("排名范围");
  const seasonTab = btn("rx-or-season","按季度",()=>setScope(false));
  const customTab = btn("rx-or-custom","自选",()=>setScope(true));
  scope.append(seasonTab,customTab);
  const newest = new Date().getFullYear()+1;
  const years = Array.from({length:newest-1899},(_,i)=>[newest-i,(newest-i)+" 年"]);
  const year = choice("首播年份",years,state.key.slice(0,4),value=>selectSeason(value+state.key.slice(4)));
  const quarter = segment("首播季度");
  for (const month of ["01","04","07","10"]) {
    const item = btn("rx-or-month",Number(month)+"–"+(Number(month)+2)+" 月",()=>selectSeason(year.value+"-"+month));
    item.dataset.month = month;
    quarter.append(item);
  }
  const compactQuarter = choice("首播月份范围",["01","04","07","10"].map(month=>[
    month,Number(month)+"–"+(Number(month)+2)+" 月"
  ]),state.key.slice(5),value=>selectSeason(year.value+"-"+value));
  const period = h("div.rx-or-group.rx-or-period",[year,quarter,compactQuarter]);
  const types = choice("动画类型",[["","全部类型"]],"",format=>{
    state.format = format; resetView(); render();
  });
  const minimum = choice("最低评分人数",[1,10,50,100,500,1000].map(n=>[n,"至少 "+n+" 人"]),state.minimum,n=>{
    state.minimum = Number(n); state.band = -1; state.limit = 80; render();
  });
  const tools = h("div.rx-or-tools",[
    h("div.rx-or-group",[scope,period]),
    h("div.rx-or-group",[types,h("label.rx-or-group",["入榜",minimum])])
  ]);
  const info = h("div.rx-or-info",{attr:{role:"status","aria-live":"polite"}});
  const goal = h("div.rx-or-target",{attr:{role:"status","aria-live":"polite",hidden:true}});
  const main = h("div.rx-or-main");
  const search = h("input",{attr:{type:"search","aria-label":"查找作品",placeholder:"番名或 Bangumi ID",maxlength:90}});
  search.value = state.query;
  search.addEventListener("input",()=>{ state.query = search.value; state.limit = 80; paintList(); });
  const filter = btn("rx-or-pinned",[icon("bookmark",14),"只看关注"],()=>{
    state.onlyPins = !state.onlyPins; state.limit = 80; paintList();
  });
  const counter = h("span",{attr:{"aria-live":"polite"}});
  const clear = btn("rx-or-clear","清除筛选",()=>{resetView();render();});
  const toolsBar = h("div.rx-or-hints",[search,filter,h("div.rx-or-info",[counter,clear])]);
  const columns = h("div.rx-or-row.rx-or-columns",[
    h("span.rx-or-col",{text:"名次"}),h("span",{text:"作品"}),h("span.rx-or-col",{text:"大众分"}),
    h("span.rx-or-col.rx-or-mine",{text:"我的"}),h("span.rx-or-col",{text:"关注"}),h("span.rx-or-col",{text:"自选"})
  ]);
  const list = h("div.rx-or-scroll",{attr:{role:"region","aria-label":"作品排名",tabindex:"0"}});
  list.addEventListener("scroll",()=>{
    if (!alive() || !list.clientHeight) return;
    // As soon as the reader scrolls away, later batches no longer own the viewport.
    if (state.target?.locate && list.scrollTop !== state.scrollTop) state.target.locate = false;
    state.scrollTop = list.scrollTop;
  });
  panel.addEventListener("input",()=>{ if (state.target) state.target.locate = false; });
  main.append(toolsBar,columns,list);
  const chart = h("section",{attr:{"aria-label":"入榜作品评分分布"}});
  const fixed = h("section.rx-or-fixed",{attr:{"aria-label":"我关注的作品"}});
  const help = h("details.rx-or-help",[
    h("summary",{text:"排名怎么算？"}),
    h("p",{text:"按 Bangumi 条目日期取连续三个月，部分剧场版按发售日归类。排除非公开、锁定、日期不明和重复条目。只比较这里的作品，名次与站内总榜不同。"}),
    h("p",{text:"按大众分从高到低排，保留一位小数。同分并列，如第 1、1、3 名。人数只决定能否入榜和并列时的显示顺序。评分或人数未知也不入榜。"}),
    h("p",{text:"调整类型、最低人数或自选范围会重新排名。查找作品、查看分数段和只看关注会保留原名次。我的评分由本地番剧 ID 匹配，只给自己看。"}),
    h("p",{text:"按月查询公开列表。读取较慢时先按季度搜索，暂列最多 20 部热门作品。月榜数据到齐后重新排名，两个来源不会混算。点「看季度排名」时，必要时还会用这部作品的编号查询 Bangumi 公开资料。只作参考的作品不计入榜单。本机保留最近 5 季的结果。自选可跨季，每部显示上次获取的分数，回到相应季度可更新。"})
  ]);
  const side = h("div.rx-or-side",[chart,fixed,help]);
  panel.append(top,tools,info,goal,h("div.rx-or-layout",[main,side]));
  root.append(panel);

  function resetView() {
    state.query = ""; search.value = ""; state.band = -1; state.onlyPins = false; state.limit = 80;
  }
  function switchPeriod() {
    probe++; checking = false; checkError = "";
    state.scrollTop = 0; list.scrollTop = 0;
    state.format = ""; resetView(); notice = ""; noStore = false;
    if (state.custom) {
      epoch++; busy = false; failure = ""; preview = null; progress = ""; render();
    } else load(false);
  }
  function setScope(custom) {
    if (state.custom === custom) return;
    state.target = null; state.custom = custom; switchPeriod();
  }
  function selectSeason(key) {
    if (!state.custom && state.key === key) return;
    state.target = null; state.key = key; state.custom = false; switchPeriod();
  }
  function stop() {
    probe++; checking = false;
    epoch++; busy = false; failure = "stopped"; progress = "";
    if (!snapshot && preview?.items.length) {
      snapshot = preview;
      noStore = !rememberSeason(storage,snapshot);
    }
    preview = null;
    render(true);
  }
  async function load(force) {
    const turn = ++epoch;
    const active = () => epoch === turn && alive() && !state.custom;
    const key = state.key;
    failure = ""; progress = ""; notice = ""; preview = null;
    if (!force) {
      snapshot = readSeason(storage,key);
      if (state.latest?.key === key && (!snapshot || state.latest.at > snapshot.at)) snapshot = state.latest;
      fromCache = !!snapshot;
    }
    const target = state.target;
    const missing = target && !snapshot?.items.some(row => row.id === target.id);
    if (missing && target.original && (!target.detail || force)) checkTarget(target);
    if (snapshot && updatePicks(latestPicks(),snapshot.items)) save();
    if (!force && snapshot) {
      busy = false; failure = snapshot.reason;
      render(true); return;
    }
    busy = true;
    render(force);
    try {
      const result = await fetchSeason(key,{
        request, active, quick:!snapshot, target:target?.id, onPage:rows => seedCatalog(win,rows),
        progress:report=>{
          progress = report.loading.length
            ? (report.retry ? "正在重读 " : "正在读取 ") + report.loading.join("、") + " 月" + (report.seen ? " · 已读 " + report.seen + " 条" : "")
            : "正在读取季度列表";
          if (report.partial && !snapshot && report.partial.items.length) {
            preview = report.partial; render(true);
          } else paintInfo();
        }
      });
      if (!active()) return;
      failure = result.reason;
      if (!failure || (result.items.length && (!snapshot || (snapshot.reason && snapshot.items.length <= result.items.length)))) {
        state.latest = snapshot = result;
        fromCache = false;
        noStore = !rememberSeason(storage,result);
        if (updatePicks(latestPicks(),result.items)) save();
      }
    } catch (e) {
      if (active()) failure = "network";
    } finally {
      if (active()) {
        busy = false; progress = ""; preview = null; render(true);
      }
    }
  }

  function paintInfo() {
    const snap = snapshot || preview;
    const fragments = [];
    refresh.hidden = state.custom;
    refresh.textContent = busy ? "停止更新" : failure ? "重试" : "更新评分";
    metadata.replaceChildren(h("b",{text:"Bangumi"}));
    if (state.custom) {
      const batch = allPicks();
      if (batch.length) {
        const times = batch.map(row=>row.at);
        const oldest = shortTime(Math.min(...times)), newest = shortTime(Math.max(...times));
        metadata.append(oldest === newest ? oldest + " 获取" : oldest + " 至 " + newest + " 获取");
        fragments.push("共 " + batch.length + " 部自选，可跨季对比。切回相应季度可获取新评分。");
      } else fragments.push("在季度榜点作品右侧的加号，可将不同季度的番剧放在一起对比。");
    } else {
      if (snapshot) metadata.append((fromCache ? "缓存 " : "获取于 ") + shortTime(snapshot.at));
      if (progress) fragments.push(h("strong",{text:progress}));
      if (failure) fragments.push(h("strong",{text:errorHint[failure]}));
      if (snap) {
        const from = Number(state.key.slice(5));
        const span = state.key.slice(0,4) + " 年 " + from + " – " + (from+2) + " 月";
        if (snap.source === "heat") {
          fragments.push(h("strong",{text:"暂列本季热门 "+snap.items.length+" 部 · 仅供预览"}));
        } else if (snap.reason) {
          fragments.push(h("strong",{text:"暂列已读的 " + snap.items.length + " 部 · 已读完 " + snap.months + " / 3 个月"}));
        } else {
          fragments.push(span + " · 读到 " + snap.total + " 条 · 纳入 " + snap.items.length + " 部");
        }
        if (failure && !snap.reason) fragments.push("保留上一次完整结果。");
        else if (!busy && !snap.reason && !isFresh(snap)) fragments.push("已有一段时间未更新，可手动刷新。");
      }
    }
    if (noStore) fragments.push("本次季度结果未能缓存。");
    if (state.unsaved) fragments.push("存储不可用，关注和自选只在当前页面保留。");
    if (notice) fragments.push(h("strong",{text:notice}));
    info.replaceChildren(...fragments.map(x=>typeof x === "string" ? tip(x) : x));
    info.hidden = !fragments.length;
  }

  function render(keepPosition = false) {
    const rows = state.custom ? allPicks() : (snapshot || preview)?.items || [];
    title.querySelector("h2").textContent = state.custom ? "自选评分" : "季度评分";
    pressed(seasonTab,!state.custom);
    pressed(customTab,state.custom);
    customTab.textContent = "自选 " + allPicks().length;
    period.hidden = state.custom;
    year.value = state.key.slice(0,4);
    compactQuarter.value = state.key.slice(5);
    for (const b of quarter.children) pressed(b,b.dataset.month === state.key.slice(5));
    const formats = [...new Set(rows.map(row=>row.format))].sort();
    if (state.format && !formats.includes(state.format)) state.format = "";
    const counts = new Map();
    for (const row of rows) counts.set(row.format,(counts.get(row.format) || 0) + 1);
    choices(types,[["","全部类型"],...formats.map(k=>[k,k+" · "+counts.get(k)])],state.format);
    types.disabled = !formats.length;
    minimum.value = String(state.minimum);
    model = rankRows(rows,{format:state.format,minimum:state.minimum});
    if ((state.band >= 0 && !model.bins[state.band]?.count) ||
        (state.band === -2 && !model.low) || (state.band === -3 && !model.missing)) state.band = -1;
    paintInfo();
    paintChart();
    paintFixed();
    paintList(keepPosition);
  }

  function paintChart() {
    chart.hidden = !model.rows.length;
    chart.replaceChildren();
    if (!model.rows.length) return;
    const {eligible,low,missing,median,bins} = model;
    const temporary = !state.custom && (snapshot?.reason || preview);
    const summary = h("div.rx-or-summary",[
      h("strong",{text:String(eligible)}), " / " + model.rows.length + " 部" + (temporary ? "暂列" : "入榜"),
      median !== null ? h("span",["中位数 ",h("b",{text:median.toFixed(2).replace(/0$/, "")})]) : null
    ]);
    const parts = h("div.rx-or-breakdown");
    const changeBand = id => {
      state.band = state.band === id ? -1 : id;
      state.limit = 80; paintList();
      chart.querySelectorAll("[data-band]").forEach(x=>pressed(x,Number(x.dataset.band)===state.band));
    };
    for (const [id,label,n] of [[-2,"样本不足",low],[-3,"数据不全",missing]]) {
      const button = btn("rx-or-stat",label+" "+n+" 部",()=>changeBand(id));
      button.disabled = !n;
      button.dataset.band = id;
      parts.append(pressed(button,state.band===id));
    }
    chart.append(summary,parts);
    if (!eligible) {
      chart.append(tip("当前暂无作品达到入榜条件。"));
      return;
    }
    chart.append(h("div.rx-or-caption",[h("b",{text:"入榜分布"}),h("small",{text:"点分数段查看作品"})]));
    const graphic = h("div.rx-or-graphic",{attr:{role:"group","aria-label":"按分数段查看"}});
    const starred = new Set(model.rows.filter(row=>selected.get(row.id)?.pin).map(row=>row.band));
    const scale = Math.max(1,...bins.map(x=>x.count));
    bins.forEach((b,i)=>{
      const bar = h("span.rx-or-bar",[
        h("b",[starred.has(i) ? icon("bookmark",13) : null,String(b.count)]),
        h("i",{style:{height:(b.count/scale*70)+"%",visibility:b.count?"visible":"hidden"}})
      ]);
      const item = btn("rx-or-band",[bar,h("span",{text:b.label})],()=>changeBand(i),
        b.range + " · " + b.count + " 部" + (starred.has(i) ? " · 含关注" : ""));
      item.dataset.band = i;
      item.disabled = !b.count;
      graphic.append(pressed(item,state.band===i));
    });
    chart.append(graphic);
  }

  async function checkTarget(target) {
    const seq = ++probe;
    const valid = () => alive() && seq === probe && target === state.target;
    checking = true; checkError = "";
    try {
      const detail = await requestTarget(target.id, request);
      if (valid()) target.detail = detail;
    } catch (error) {
      if (valid()) checkError = errorHint[error?.code] || "没有读到这部作品的公开资料。";
    } finally {
      if (valid()) { checking = false; paintTarget(); }
    }
  }

  // Keep the clicked work visible throughout loading, sorted previews and filtering.
  // A detail lookup provides context only. Only a monthly list can grant a rank.
  function paintTarget() {
    const target = state.target;
    goal.hidden = !target;
    if (!target) { goal.replaceChildren(); return; }
    const {id, detail, original} = target;
    const row = model.rows.find(x=>x.id === id);
    const other = detail?.row;
    const from = periodOf(other?.date);
    const label = row?.title || target.title || other?.title || "Bangumi " + id;
    const about = h("div.rx-or-about",[h("strong",{text:label})]);
    const actions = h("div.rx-or-actions");
    const provisional = !!(snapshot || preview)?.reason;
    const note = text=>about.append(h("small",{text}));
    const status = text=>about.append(h("b",{text}));
    const canLocate = row || (state.format && (snapshot || preview)?.items.some(x=>x.id===id));
    if (row) {
      const tied = row.rank && model.rows.some(x=>x.id !== id && x.rank === row.rank);
      const place = row.rank ? (provisional ? "暂列" : "") + (tied ? "并列" : "") + "第 " + row.rank + " 名" : row.reason;
      status(place + (row.score == null ? "" : " · "+score(row.score)+" 分"));
    }
    if (canLocate) {
      const hidden = !visible.some(x=>x.id===id);
      if (hidden) note("当前筛选隐藏了这部作品。");
      actions.append(btn("rx-or-find",hidden ? "清除筛选并定位" : "定位",()=>jump(id)));
    } else if (other) {
      const sameFormat = !state.format || other.format === state.format;
      const ref = !provisional && snapshot && sameFormat && compareOutside(other,model,state.minimum);
      if (!sameFormat) status("不在当前类型中");
      else if (!other.votes || other.score == null) status("暂无可比较的评分");
      else if (other.votes < state.minimum) status("评分人数未达门槛");
      else {
        status(score(other.score)+" 分" + (ref ? " · 高于本季 "+ref.lower+" / "+ref.total+" 部" +
          (ref.tied ? " · 同分 "+ref.tied+" 部" : "") + "（仅供参考）" : ""));
      }
      if (from === state.key && !snapshot && !preview && !busy && failure) note("已读到作品评分，季度排名待更新。");
      else if (from === state.key && snapshot && !provisional) note("本季公开列表未列出这部作品，不计入排名。");
      else if (from !== state.key && !ref) note("本作按其他季度归类，不计入本季排名。");
    } else if (checking || busy) status("正在查找这部作品…");
    else if (checkError) {
      note(checkError);
      actions.append(btn("rx-or-check","重新核对日期",()=>{checkTarget(target);paintTarget();}));
    } else note(provisional || !snapshot ? "本季资料尚未读完。" : "本季公开列表未列出这部作品。");
    if (original && from && from !== original) {
      const local = periodOf(detail.premiere) === original ? "上映日 "+detail.premiere : "本地季度 "+periodLabel(original);
      about.append(h("small",[
        h("span",{text:local}),
        h("span",{text:"Bangumi 按"+(detail.release ? "发售日 " : "条目日期 ")+other.date+" 归类"})
      ]));
      const next = state.key === original ? from : original;
      if (Number(next.slice(0,4)) <= newest) {
        actions.append(btn("rx-or-alternate","查看 "+periodLabel(next)+"榜",()=>{
          state.target = {...target,key:next,locate:true};
          state.key = next; switchPeriod();
        }));
      }
    }
    if (!canLocate && !checking) {
      actions.append(btn("rx-or-source",["原条目",icon("arrowUpRight",13)],()=>openExternal("https://bgm.tv/subject/"+id),"前往 Bangumi 查看《"+label+"》"));
    }
    actions.append(btn("rx-or-dismiss",icon("close",15),()=>{
      probe++; checking = false; state.target = null; paintList(true);
    },"取消定位"));
    goal.replaceChildren(about,actions);
  }

  function periodLabel(key) {
    const month = Number(key.slice(5));
    return key.slice(0,4)+" 年 "+month+"–"+(month+2)+" 月";
  }

  function jump(id) {
    const row = model.rows.find(x=>x.id===id);
    if (state.target?.id !== id) {
      if (!row) return;
      probe++; checking = false; checkError = "";
      state.target = {id,key:state.key,title:row.title};
    } else if (!row) state.format = "";
    resetView();
    state.target.locate = true;
    render();
  }
  function paintFixed() {
    const top = fixed.querySelector(".rx-or-fixed-list")?.scrollTop || 0;
    const here = model.rows.filter(row=>selected.get(row.id)?.pin);
    const ids = new Set(here.map(row=>row.id));
    const outside = [...selected.values()].filter(row=>row.pin && !ids.has(row.id));
    const total = here.length + outside.length;
    fixed.hidden = (!state.custom && !snapshot && !preview && (busy || !total));
    const wasOpen = fixed.querySelector("details")?.open;
    const label = total > here.length ? "范围内 " + here.length + " / " + total + " 部" : here.length + " 部";
    fixed.replaceChildren(h("div.rx-or-tally",[h("b",{text:"我关注的作品"}), h("small",{text:label})]));
    if (!here.length && !total) {
      fixed.append(tip("点书签，关注它在当前范围里的名次。点加号，加入跨季自选。"));
      return;
    }
    const links = h("div.rx-or-fixed-list");
    for (const row of here) {
      const place = row.rank ? "第 "+row.rank+" 名" : row.reason;
      const link = btn("rx-or-favorite",[
        h("b",{text:row.rank ? "#"+row.rank : "—"}),
        h("span.rx-or-clip",{text:row.title}),
        h("small",[row.rank ? h("em",{text:"高于 "+row.ahead+" 部 · "}) : null,row.reason || score(row.score)+" 分"])
      ],()=>jump(row.id),"定位《" + row.title + "》 · " + place);
      links.append(link);
    }
    if (here.length) fixed.append(links);
    links.scrollTop = top;
    if (outside.length) {
      const other = h("details.rx-or-outside",[h("summary",{text:"查看范围外的 "+outside.length+" 部"})]);
      other.open = !!wasOpen;
      const el = h("div.rx-or-out-list");
      for (const row of outside) {
        const key = periodOf(row.date);
        const locate = btn("rx-or-locate",[
          h("span.rx-or-clip",{text:row.title}), tip(row.date.slice(0,7))
        ],()=>{
          state.target = {id:row.id,title:row.title,key,locate:true};
          state.key = key; state.custom = false; switchPeriod();
        },"查看《"+row.title+"》的季度排名");
        const remove = btn("rx-or-flag",[icon("close",15)],()=>toggle(row,"pin"),"取消关注《"+row.title+"》");
        el.append(h("div.rx-or-outsider",[locate,remove]));
      }
      other.append(el);
      fixed.append(other);
    }
  }

  function toggle(row, field) {
    notice = "";
    const wanted = !selected.get(row.id)?.[field];
    const actual = !!latestPicks().get(row.id)?.[field];
    if (wanted !== actual && !switchPick(selected,row,field)) {
      notice = "关注与自选最多保留 " + MAX_SELECTIONS + " 部。可先移除几部。";
      paintInfo();
      return;
    }
    save();
    render(true);
    const b = list.querySelector('[data-subject="'+row.id+'"] .rx-or-'+field);
    if (b) b.focus({preventScroll:true});
    else search.focus({preventScroll:true});
  }
  function line(row) {
    const local = library.get(row.id);
    const on = selected.get(row.id);
    const name = btn("rx-or-subject",[
      h("span.rx-or-clip",{text:row.title}), icon("arrowUpRight",14)
    ],()=>openExternal("https://bgm.tv/subject/"+row.id));
    name.title = [row.title,row.alias,"前往 Bangumi ↗"].filter(Boolean).join(" · ");
    name.setAttribute("aria-label","前往 Bangumi 查看《"+row.title+"》");
    const sub = h("small",[row.date+" · "+row.format,
      row.reason ? h("b",{text:" · "+row.reason}) : null,
      local != null ? h("span.rx-or-own",{text:" · 我的 "+score(local)}) : null
    ]);
    const isTarget = row.id === state.target?.id;
    if (isTarget) sub.prepend(h("b.rx-or-here",{text:"当前作品 · "}));
    const texts = h("div.rx-or-name",[name,sub]);
    if (state.custom) texts.append(h("small",{text:shortTime(row.at)+" 获取"}));
    const pin = btn("rx-or-flag.rx-or-pin",[icon("bookmark",18)],()=>toggle(row,"pin"),
      (on?.pin?"取消关注":"关注")+"《"+row.title+"》");
    const pick = btn("rx-or-flag.rx-or-pick",[icon(on?.pick?"check":"plus",18)],()=>toggle(row,"pick"),
      (on?.pick?"从自选移除":"加入自选")+"《"+row.title+"》");
    const num = h("span.rx-or-num",{text:row.rank || "—"});
    num.toggleAttribute("data-place",!!row.rank && row.rank<=3);
    const own = local == null ? "—" : score(local);
    const votes = row.votes === null ? "人数未知" : formatVotes.format(row.votes)+" 人";
    const el = h("div.rx-or-row",{dataset:{subject:row.id}},[
      num,texts,h("div.rx-or-slot",[
        h("strong",{text:score(row.score)}),h("small",{text:votes})
      ]),h("div.rx-or-slot.rx-or-mine",{title:local == null?"没有匹配的个人评分":"我的评分"},[h("strong",{text:own})]),
      pressed(pin,on?.pin),pressed(pick,on?.pick)
    ]);
    if (isTarget) el.setAttribute("aria-current","true");
    el.toggleAttribute("data-pin",!!on?.pin);
    el.toggleAttribute("data-unranked",!row.rank);
    return el;
  }

  function paintList(keepPosition = false) {
    const scroll = keepPosition ? state.scrollTop || 0 : 0;
    const filterOn = !!(state.query || state.band !== -1 || state.onlyPins);
    visible = visibleRows(model.rows,state.query,state.band,state.onlyPins,selected);
    const target = state.target;
    const index = target?.locate ? visible.findIndex(x=>x.id===target.id) : -1;
    if (index >= 0) state.limit = Math.max(state.limit, index+1);
    const range = state.band === -2 ? "样本不足" : state.band === -3 ? "数据不全" : model.bins[state.band]?.range;
    counter.textContent = (range ? range+" · " : "") + visible.length + " 部" + (filterOn ? " · 名次不变" : "");
    pressed(filter,state.onlyPins);
    clear.hidden = !filterOn;
    toolsBar.hidden = !model.rows.length;
    columns.hidden = !visible.length;
    if (!visible.length) {
      if (filterOn && model.rows.length) list.replaceChildren(emptyState("没有符合条件的作品","可以清除筛选或换个番名查找。"));
      else if (state.custom) list.replaceChildren(emptyState("还没有自选作品","点作品旁的加号即可加入自选。",btn("rx-or-refresh","去季度榜",()=>setScope(false))));
      else if (busy) list.replaceChildren(emptyState("正在整理本季作品","收到第一批后会先显示临时排名。"));
      else if (failure) list.replaceChildren(emptyState("本机还没有这一季的结果",failure === "limited" ? "请稍后再试。" : "点右上方「重试」重新读取本季评分。"));
      else list.replaceChildren(emptyState("这一季暂无公开作品","试试其他季度，或稍后再更新。"));
    } else {
      const fragment = doc.createDocumentFragment();
      for (const row of visible.slice(0,state.limit)) fragment.append(line(row));
      if (visible.length > state.limit) {
        const n = Math.min(80,visible.length - state.limit);
        fragment.append(btn("rx-or-more","再显示 "+n+" 部",()=>{
          const next = visible[state.limit];
          state.limit += n; paintList(true);
          list.querySelector('[data-subject="'+next.id+'"] .rx-or-subject')?.focus({preventScroll:true});
        }));
      }
      list.replaceChildren(fragment);
    }
    paintTarget();
    list.scrollTop = scroll;
    if (index >= 0) {
      const hit = list.querySelector('[aria-current="true"]');
      const link = hit.querySelector(".rx-or-subject");
      const box = list.getBoundingClientRect(), item = hit.getBoundingClientRect();
      if (item.top < box.top || item.bottom > box.bottom) {
        list.scrollTop += item.top - box.top - (box.height - item.height) / 2;
      }
      // Focus only once the result has settled. A late page must not interrupt typing.
      if (!busy) {
        target.locate = false;
        if (doc.activeElement === doc.body || doc.activeElement?.matches('[data-rating-mode="online"]')) {
          link.focus({preventScroll:true});
          hit.scrollIntoView({block:"nearest"});
        }
      }
    }
    state.scrollTop = list.scrollTop;
  }

  if (state.custom) render(true);
  else load(false);
  return () => {
    if (list.clientHeight) state.scrollTop = list.scrollTop;
    disposed = true; epoch++; probe++;
  };
}

module.exports = { CSS, heading, mount, localTarget, fromLibrary };
