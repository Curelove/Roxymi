"use strict";

const { requestUrl } = require("obsidian");
const { openExternalUrlInSystemBrowser } = require("./platform-env.js");
const { MUSHOKU, describeArticle, validLink, isProduct } = require("./anime-news-sources.js");
const { createNewsStore } = require("./anime-news-service.js");

const stores = new WeakMap();
const STYLE = `
.rx-news {
  --news-fg:var(--bm7-ink,var(--text-normal));
  --news-sub:var(--bm7-ink-2,var(--text-muted));
  --news-rule:var(--bm7-line,var(--background-modifier-border));
  --news-color:color-mix(in srgb,var(--bm7-accent,var(--interactive-accent)) 75%,var(--news-fg));
  color:var(--news-fg);font-size:max(12px,.94rem);line-height:1.55;
  margin:6px 0 0;min-width:0;max-width:100%;container-type:inline-size;
}
.rx-news *, .rx-news *::after {box-sizing:border-box}
.rx-news [hidden]{display:none!important}
.rx-news button.rx-n-btn {
  appearance:none!important;outline-offset:-2px;border:0!important;background:transparent!important;
  border-radius:5px!important;box-shadow:none!important;height:auto!important;min-height:30px;
  min-width:0;max-width:100%;font:inherit;line-height:inherit;color:inherit!important;
  text-align:left;margin:0;cursor:pointer;white-space:normal;padding:4px 7px;overflow-wrap:anywhere;
}
.rx-news button.rx-n-btn:hover {background:color-mix(in srgb,var(--news-fg) 6%,transparent)!important}
.rx-news button.rx-n-btn:focus-visible {outline:2px solid var(--news-color)!important}
.rx-news button.rx-n-btn:disabled {cursor:progress;opacity:.68}
.rx-news .rx-n-bar {display:flex;gap:6px;align-items:center;min-width:0;position:relative}
.rx-news .rx-n-main.rx-n-btn {display:flex;flex:1 1 0;align-items:center;gap:11px;padding:5px 8px;min-height:36px}
.rx-news .rx-n-title {font-weight:650;color:var(--news-color);display:flex;align-items:center;gap:6px;flex:none}
.rx-news .rx-n-title svg {width:16px;height:16px;flex:none}
.rx-news .rx-n-peek {flex:1;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.rx-news .rx-n-peek::before {content:"";display:inline-block;height:1em;width:1px;vertical-align:-.12em;background:var(--news-rule);margin-right:10px}
.rx-news .rx-n-date,.rx-news .rx-n-mini,.rx-news .rx-n-status,.rx-news .rx-n-origin {font-size:max(12px,.85rem);color:var(--news-sub);font-variant-numeric:tabular-nums}
.rx-news .rx-n-date,.rx-news .rx-n-mini {flex:none;white-space:nowrap}
.rx-news button.rx-n-mini.rx-n-btn {color:var(--news-sub)!important;font-size:max(12px,.85rem)}
.rx-news .rx-n-main::after {display:block;content:"";flex:none;width:7px;height:7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg);margin:0 5px;color:var(--news-sub)}
.rx-news .rx-n-main[aria-expanded=true]::after {transform:translateY(2px) rotate(-135deg)}
.rx-news .rx-n-main[data-unread] .rx-n-title::after {content:"";width:5px;height:5px;border-radius:50%;background:var(--news-color)}
.rx-news .rx-n-pane {border-block:1px solid var(--news-rule);padding:8px 5px 9px}
.rx-news .rx-n-tools,.rx-news .rx-n-sources,.rx-news .rx-n-filters,.rx-news .rx-n-pages {display:flex;align-items:center;flex-wrap:wrap;gap:2px 8px}
.rx-news .rx-n-tools {justify-content:space-between;padding-left:3px}
.rx-news .rx-n-status {flex:1 1 200px;min-width:0}
.rx-news .rx-n-filters {gap:2px}
.rx-news .rx-n-filters button.rx-n-btn {font-size:max(12px,.88rem);color:var(--news-sub)!important}
.rx-news .rx-n-filters button.rx-n-btn[aria-pressed=true] {font-weight:650;color:var(--news-color)!important;background:color-mix(in srgb,var(--news-color) 9%,transparent)!important}
.rx-news .rx-n-pages {justify-content:flex-end;font-size:max(12px,.85rem);color:var(--news-sub);gap:2px}
.rx-news .rx-n-pages button.rx-n-btn:disabled {cursor:default;opacity:.5}
.rx-news .rx-n-pages .rx-n-counter {font-variant-numeric:tabular-nums;min-width:3em;text-align:center}
.rx-news .rx-n-list {margin:3px 0}
.rx-news .rx-n-bottom {display:flex;align-items:center;justify-content:space-between;gap:5px 12px;flex-wrap:wrap;border-top:1px solid var(--news-rule);padding-top:6px}
.rx-news .rx-n-bottom .rx-n-sources {gap:2px;flex-wrap:wrap}
.rx-news .rx-n-btn.rx-n-link {width:100%;display:grid;grid-template-columns:9em 2.7em minmax(0,1fr) minmax(6em,10em) 1em;gap:5px;align-items:baseline;padding:9px 7px}
.rx-news .rx-n-btn.rx-n-link+.rx-n-link {border-top:1px dotted var(--news-rule)!important;border-radius:0!important}
.rx-news .rx-n-origin {text-align:right}
.rx-news .rx-n-subject {overflow-wrap:anywhere;min-width:0}
.rx-news .rx-n-tag,.rx-news .rx-n-arrow {font-size:max(12px,.85rem);color:var(--news-color)}
.rx-news .rx-n-tag {font-weight:650}
.rx-news .rx-n-notice {margin:0;padding:2px 4px;color:var(--news-sub);font-size:max(12px,.85rem)}
.rx-news .rx-n-sources {padding:3px 0 1px}
.rx-news button.rx-n-btn.rx-n-source {font-size:max(12px,.85rem);color:var(--news-color)!important}
.rx-news .rx-n-tools .rx-n-status {text-align:right;flex-basis:130px}
@container(max-width:710px){
  .rx-news .rx-n-btn.rx-n-link {grid-template-columns:auto minmax(0,1fr) auto 1em;gap:3px 8px}
  .rx-news .rx-n-subject {grid-column:1/4;grid-row:2}
  .rx-news .rx-n-arrow {grid-column:4;grid-row:2}
  .rx-news .rx-n-origin {grid-column:3/5;grid-row:1}
  .rx-news .rx-n-tools .rx-n-status {text-align:left;flex-basis:120px}
  .rx-news .rx-n-filters {flex:0 0 100%}
  .rx-news .rx-n-filters button.rx-n-btn:first-child{margin-left:-4px}
  .rx-news .rx-n-bottom .rx-n-pages {margin-left:auto}
  .rx-news .rx-n-bar .rx-n-date {display:none}
}
@container(max-width:490px){
  .rx-news .rx-n-title svg {display:none}
  .rx-news .rx-n-main.rx-n-btn {gap:5px;padding-inline:3px}
  .rx-news .rx-n-peek::before {margin-right:5px}
  .rx-news .rx-n-bar {gap:1px}
  .rx-news .rx-n-bar .rx-n-mini {padding-inline:4px}
  .rx-news .rx-n-btn.rx-n-link {padding-inline:3px}
  .rx-news .rx-n-sources button.rx-n-source {padding-inline:4px}
}
@container(max-width:280px){
  .rx-news .rx-n-bar .rx-n-peek {visibility:hidden}
  .rx-news .rx-n-btn.rx-n-link {grid-template-columns:minmax(0,1fr) auto auto 1em;gap:3px}
  .rx-news .rx-n-date {white-space:normal}
}
`;

function make(parent, tag, name, copy) {
  const el=parent.ownerDocument.createElement(tag);
  if (name) el.className=name;
  if (copy) el.textContent=copy;
  parent.appendChild(el);
  return el;
}
function button(parent,name,copy,run) {
  const el=make(parent,"button","rx-n-btn "+name,copy);
  el.type="button";
  el.onclick=ev=>{ ev.preventDefault(); ev.stopPropagation(); run(); };
  return el;
}
function paperIcon(target) {
  const svg=target.ownerDocument.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("aria-hidden","true");
  const path=svg.ownerDocument.createElementNS(svg.namespaceURI,"path");
  for (const [key,value] of Object.entries({
    d:"M5 20h14a2 2 0 0 0 2-2V4H7v14a2 2 0 0 1-4 0V9h4m4 0h6m-6 4h6m-6 4h3",
    stroke:"currentColor","stroke-width":"1.75","stroke-linecap":"round","stroke-linejoin":"round",fill:"none"
  })) path.setAttribute(key,value);
  svg.appendChild(path);
  target.appendChild(svg);
}
function when(time) {
  if (!time) return "";
  const dt=new Date(time), pad=n=>String(n).padStart(2,"0");
  return pad(dt.getMonth()+1)+"-"+pad(dt.getDate())+" "+pad(dt.getHours())+":"+pad(dt.getMinutes());
}
function statusText(state) {
  if (state.loading) return state.articles.length ? "正在更新，先看已保存的资讯" : "正在读取官方消息…";
  const {checked,failed,stale,articles}=state;
  const time=checked ? " · "+when(checked) : "";
  if (failed.length) return failed.join("、")+"暂未完整更新"+(articles.length ? " · 含缓存"+time : "，请稍后重试");
  if (!checked) return "打开追番页后自动检查";
  return (!articles.length ? "暂无相关消息" : stale ? "缓存超过两天" : "上次检查")+time;
}
function mountAnimeNews(desk,plugin,topic=MUSHOKU) {
  const doc=desk.ownerDocument, win=doc.defaultView;
  if (!win || !plugin) return;
  let topics=stores.get(plugin);
  if (!topics) stores.set(plugin,topics=new Map());
  let store=topics.get(topic.id);
  if (!store) {
    let storage;
    try { storage=win.localStorage; } catch (_) {}
    store=createNewsStore({topic,storage,request:requestUrl});
    topics.set(topic.id,store);
  }
  const host=make(desk,"section","rx-news");
  host.setAttribute("aria-label","动画资讯");
  make(host,"style","",STYLE);
  const bar=make(host,"div","rx-n-bar");
  const opener=button(bar,"rx-n-main","",()=>expand(!expanded));
  const title=make(opener,"span","rx-n-title");
  paperIcon(title);
  make(title,"span","","动画资讯");
  const peek=make(opener,"span","rx-n-peek");
  const date=make(opener,"span","rx-n-date");
  const mute=button(bar,"rx-n-mini","不感兴趣",()=>{
    store.setMuted(true);
    expand(false);
    opener.focus({preventScroll:true});
  });
  const pane=make(host,"div","rx-n-pane");
  const tools=make(pane,"div","rx-n-tools");
  const filters=make(tools,"div","rx-n-filters");
  filters.setAttribute("role","group");
  filters.setAttribute("aria-label","资讯类型");
  const status=make(tools,"div","rx-n-status");
  status.setAttribute("role","status");
  const action=button(tools,"rx-n-source","",async()=>{
    if (store.snapshot().muted) store.setMuted(false);
    const outcome=await store.refresh(true);
    if (!disposed && !store.snapshot().muted && outcome==="recent") status.textContent="刚刚检查过 · "+when(store.snapshot().checked);
  });
  const list=make(pane,"div","rx-n-list");
  const bottom=make(pane,"div","rx-n-bottom");
  const sources=make(bottom,"div","rx-n-sources");
  const pages=make(bottom,"div","rx-n-pages");
  const prev=button(pages,"rx-n-prev","上一页",()=>{ page--; showPage(); });
  const counter=make(pages,"span","rx-n-counter");
  const next=button(pages,"rx-n-next","下一页",()=>{ page++; showPage(); });
  const message=make(host,"p","rx-n-notice");
  message.setAttribute("role","status");
  let expanded=false, disposed=false, lastRows, lastMuted, timer, visible=false, filter="全部", page=0;
  function showPage(){
    const rows=lastRows || [];
    const matches=filter==="全部"? rows : rows.filter(r=>describeArticle(r).category===filter);
    const pageSize=5;
    const total=Math.max(1,Math.ceil(matches.length/pageSize));
    page=Math.max(0,Math.min(total-1,page));
    list.replaceChildren();
    matches.slice(pageSize*page,pageSize*(page+1)).forEach(rowButton);
    pages.hidden=total<=1;
    counter.textContent=(page+1)+" / "+total;
    prev.disabled=page===0;
    next.disabled=page+1===total;
    for(const el of filters.children) el.setAttribute("aria-pressed",String(el.dataset.group===filter));
  }
  function buildFilter(){
    const types=[...new Set(lastRows.map(r=>describeArticle(r).category))];
    if (!types.includes(filter)) filter="全部";
    filters.hidden=types.length<=1;
    filters.replaceChildren();
    for (const type of ["全部",...types]) {
      const btn=button(filters,"rx-n-filter",type,()=>{
        filter=type; page=0;
        showPage();
      });
      btn.dataset.group=type;
    }
    showPage();
  }
  function expand(value) {
    expanded=value;
    if (value) store.markRead();
    render(store.snapshot());
  }
  function go(url) {
    if (store.snapshot().muted) return;
    if (!openExternalUrlInSystemBrowser(url)) {
      message.hidden=false;
      message.textContent="未能打开浏览器，请稍后重试。";
    }
  }
  function rowButton(row) {
    if (!validLink(row.source,row.url)) return;
    const desc=describeArticle(row);
    const entry=button(list,"rx-n-link","",()=>go(row.url));
    entry.title=row.title;
    make(entry,"span","rx-n-date",(isProduct(row)?"发售日 ":"")+row.date);
    make(entry,"span","rx-n-tag",desc.category);
    const summary=make(entry,"span","rx-n-subject",(desc.change?"["+desc.change+"] ":"")+desc.summary);
    if (desc.summary===row.title) summary.lang="ja";
    make(entry,"span","rx-n-origin",topic.sources.find(s=>s.id===row.source)?.label+" · 原文");
    make(entry,"span","rx-n-arrow","↗").setAttribute("aria-hidden","true");
  }
  function render(s) {
    if (disposed) return;
    if (lastMuted!==undefined && lastMuted!==s.muted) expanded=!s.muted && expanded;
    lastMuted=s.muted;
    const first=s.lead;
    const lead=first && describeArticle(first);
    opener.setAttribute("aria-expanded",String(expanded));
    opener.toggleAttribute("data-unread",s.fresh && !expanded && !s.stale);
    const cacheHint=first && (s.stale||s.failed.length) ? " · 缓存" : "";
    const summary=lead ? (lead.change?"["+lead.change+"] ":"")+lead.summary : statusText(s);
    peek.textContent=s.muted ? "管理主题" : expanded ? topic.label+(first?"　"+s.articles.length+" 条":"")
      : topic.label+cacheHint+"　"+summary;
    opener.title=peek.textContent;
    if (s.muted) mute.removeAttribute("title");
    else mute.title="不再显示《"+topic.label+"》的资讯，点「动画资讯」可恢复";
    date.textContent=first ? (isProduct(first)?"发售日 ":"")+first.date : "";
    date.hidden=expanded || !first;
    mute.hidden=s.muted;
    if (s.muted) mute.removeAttribute("aria-label");
    else mute.setAttribute("aria-label","对《"+topic.label+"》不感兴趣，停止接收该作品的全部资讯");
    pane.hidden=!expanded;
    status.textContent=s.muted && expanded ? "《"+topic.label+"》已关闭。恢复后才会重新检查。" : statusText(s);
    action.textContent=s.muted ? "恢复接收" : s.loading ? "检查中…" : s.failed.length ? "重试" : "检查更新";
    action.disabled=s.loading;
    list.hidden=!expanded || !first;
    bottom.hidden=!expanded || s.muted;
    if (!first || s.muted) filters.hidden=true;
    message.hidden=!s.preferencePending && (!s.noStorage || !expanded);
    message.textContent=s.preferencePending ? "未能保存偏好，只在本次使用中生效。" : s.noStorage ? "本机存储不可用，关闭后不保留缓存。" : "";
    if (s.muted) {
      list.replaceChildren();
      sources.replaceChildren();
      filters.replaceChildren();
      lastRows=undefined;
      filter="全部";
      page=0;
    } else if (expanded && lastRows!==s.articles) {
      lastRows=s.articles;
      buildFilter();
      sources.replaceChildren();
      sources.title="自动更新来自动画官网和出版社。作者动态与声优表仅在点击后打开。";
      for (const [label,url] of [...topic.sources.map(s=>[s.label,s.url]),["作者动态",topic.author],["声优表",topic.cast]]) {
        if (url) button(sources,"rx-n-source",label+" ↗",()=>go(url));
      }
      if (s.fresh && visible && !doc.hidden) store.markRead();
    }
    win.clearTimeout(timer);
    if (visible && !doc.hidden && !s.muted && !s.loading) timer=win.setTimeout(check,Math.max(100,s.due));
  }
  function check() {
    if (!host.isConnected || plugin.unloaded) return dispose();
    if (visible && !doc.hidden) {
      // Re-arm if the timer fired just before the next scheduled check.
      store.refresh().then(result=>{
        if (result==="cached" && !disposed) render(store.snapshot());
      });
    }
  }
  function onStorage(e) { store.sync(e.key); }
  function onVisibility() {
    win.clearTimeout(timer);
    if (visible && !doc.hidden) { check(); render(store.snapshot()); }
  }
  host.addEventListener("keydown",e=>{
    if (e.key==="Escape" && expanded) {
      e.preventDefault(); e.stopPropagation();
      expand(false); opener.focus({preventScroll:true});
    }
  });
  const unsubscribe=store.subscribe(render);
  const removed=new win.MutationObserver(()=>{
    if (!host.isConnected || plugin.unloaded) dispose();
  });
  for (let el=host.parentNode;el;el=el.parentNode) removed.observe(el,{childList:true});
  win.addEventListener("storage",onStorage);
  doc.addEventListener("visibilitychange",onVisibility);
  const seen=win.IntersectionObserver && new win.IntersectionObserver(([entry])=>{
    if (disposed) return;
    visible=entry.isIntersecting;
    onVisibility();
  });
  function dispose() {
    if (disposed) return;
    disposed=true;
    unsubscribe();
    win.clearTimeout(timer);
    removed.disconnect();
    seen?.disconnect();
    doc.removeEventListener("visibilitychange",onVisibility);
    win.removeEventListener("storage",onStorage);
  }
  render(store.snapshot());
  if (seen) seen.observe(host);
  else { visible=true; timer=win.setTimeout(check,0); }
  return dispose;
}

module.exports={ mountAnimeNews };
