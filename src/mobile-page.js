"use strict";

// Keep the phone runtime as literal source. Bundling the desktop app must not
// rewrite helper references into the independent offline document.
function renderPhonePage(data, nonce="") {
  const live=/^[0-9a-f]{32}$/.test(nonce);
  const script=live ? "'nonce-"+nonce+"'" : "'unsafe-inline'";
  const payload = JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,
    c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  return `<!doctype html>
<html lang="zh-Hans"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${script}; style-src 'unsafe-inline'; connect-src ${live ? "'self'" : "'none'"}; form-action 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer"><title>洛琪米 · 随身番单</title>
<style>
:root{color-scheme:light dark;--bg:#f6f6f2;--paper:#fff;--fg:#202f38;--muted:#536773;--line:#d7dfdf;--ink:#0a655f;--wash:#def1eb;--warm:#a24928;--button:#09665d}
@media(prefers-color-scheme:dark){:root{--bg:#151d23;--paper:#202b33;--fg:#eef4f5;--muted:#b4c5cf;--line:#364854;--ink:#83dec8;--wash:#183f3a;--warm:#ffc39b;--button:#16695e}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 system-ui,"Microsoft YaHei",sans-serif}
main,footer>div{margin:auto;max-width:620px;padding:0 18px}main{padding-top:max(18px,env(safe-area-inset-top));padding-bottom:calc(148px + env(safe-area-inset-bottom))}
h1,h2,p{margin:0}h1{font-size:26px;letter-spacing:.025em}h2{font-size:18px;line-height:1.35;overflow-wrap:anywhere}small,#status,.meta{font-size:13px;color:var(--muted)}
header,.row,nav{display:flex;align-items:center;justify-content:space-between;gap:8px}header{align-items:baseline}header small{letter-spacing:.06em}
button,input,a,textarea,summary{font:inherit;touch-action:manipulation}input,button,a,textarea{color:inherit;border:1px solid var(--line);background:var(--paper);border-radius:10px;min-height:44px;min-width:0}
button,a,summary{cursor:pointer;font-weight:600}button,a{padding:8px 12px}a{text-decoration:none;text-align:center;display:block;color:var(--ink);background:var(--wash);border-color:transparent;margin:14px 0}
button:disabled{opacity:.52;cursor:default}button:enabled:active,a:active{filter:brightness(.9)}button:focus-visible,a:focus-visible,summary:focus-visible,input:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
input{padding:7px 10px;font-size:16px}input[type=search]{width:100%;margin:17px 0 5px}input[type=number]{padding:6px 2px;text-align:center;max-width:68px;appearance:textfield}
input::-webkit-inner-spin-button,input::-webkit-outer-spin-button{-webkit-appearance:none}
nav{justify-content:flex-start;margin:2px 0 12px;gap:3px}nav button{border:none;border-radius:0;border-bottom:2px solid transparent;background:transparent;padding:5px 10px;color:var(--muted)}
nav button[aria-pressed=true]{color:var(--ink);border-color:var(--ink)}
article{border:1px solid var(--line);background:var(--paper);padding:16px;border-radius:16px;margin-bottom:14px}
article>.meta{margin-top:5px}.step{display:flex;align-items:center;gap:6px}.step button{min-width:44px}.step .plus{font-size:19px;color:var(--ink);padding:4px}.rating{margin-top:10px}
.mark{color:var(--warm);font-size:13px}article .undo{display:block;margin:6px 0 -8px auto;background:none;border:none;font-size:13px;color:var(--muted)}
footer{position:fixed;left:0;bottom:0;right:0;background:var(--paper);border-top:1px solid var(--line);padding:10px 0 max(12px,env(safe-area-inset-bottom))}
footer button{flex:1}#download{flex:1.7;background:var(--button);color:white;border-color:transparent}
#sendBack,#sendBack~button{flex:1!important;min-width:0;white-space:nowrap;padding-inline:4px}
#sendBack~#download{background:var(--paper);color:var(--ink);border-color:var(--line)}
#status{margin-bottom:6px;overflow-wrap:anywhere}details{color:var(--muted);margin:14px 0;font-size:14px}summary{padding:10px 0;color:var(--ink)}
#more{width:100%}#manual{width:100%;padding:8px;max-height:70px}body:has(#manual:not([hidden])) main{padding-bottom:235px}
@media(max-width:355px){main,footer>div{padding-inline:12px}article{padding:12px}nav button{padding-inline:6px}footer button{padding-inline:6px}input[type=number]{max-width:58px}}
</style></head><body>
<main><header><h1>随身番单</h1><small id="batch">洛琪米</small></header>
<p class="meta" id="intro">如果页面无法操作，请先下载原文件，再从文件管理器选择浏览器打开。云盘预览可能会停用按钮。</p>
<input type="search" id="query" placeholder="搜索番名、开播年份或题材" aria-label="搜索番名">
<nav><button data-view="all" aria-pressed="true">全部</button><button data-view="watching">在看</button><button data-view="edited">已改动</button></nav>
<div id="list"></div><button id="more" hidden>再看 24 部</button>
<details><summary>如何把进度带回电脑？</summary>
${live ? '<p>直连有效期间可点「发回电脑」。每次扫码回传一次，请等电脑确认后再换新清单。若已超时，仍可用文件回传。</p>' : ''}
<p>点底部「导出变更」，把下载的 JSON 文件传回自己的电脑。若浏览器拦截下载，点「复制文字」，将文字传到自己的电脑。</p>
<p>在电脑洛琪米的设置里打开「手机互通」，选择文件或粘贴文字，核对后确认写入。下次请用电脑新导出的清单。</p>
<p>本页不会自动上传。打开观看或搜索时将前往对应网站，搜索会发送该部番名。此文件含你的观看记录，请勿公开分享。</p></details>
</main>
<footer><div><p id="status" role="status">正在读取离线清单…</p><textarea id="manual" readonly hidden aria-label="回传文字"></textarea>
<div class="row">${live ? '<button id="sendBack" style="background:var(--button);color:white;flex:1.7" disabled>发回电脑</button>' : ''}<button id="download" disabled>导出变更</button><button id="copy" disabled>复制文字</button></div></div></footer>
<script type="application/json" id="data">${payload}</script>
<script${live ? ' nonce="'+nonce+'"' : ''}>
"use strict";
const $ = id => document.getElementById(id);
const data = JSON.parse($("data").textContent);
const code = data.batch.slice(0, 8);
const key = "roxymi.mobile." + data.batch;
const drafts = new Map();
const scores = data.scope?.includeScores !== false;
const watchingOnly = !!data.scope?.watchingOnly;
if (watchingOnly) {
  document.querySelector('[data-view="watching"]').remove();
  document.querySelector('[data-view="all"]').textContent="全部在看";
}
let view = "all", limit = 24, stored = true;
const edited = row => drafts.has(row.id);
const watching = row => ["在看","追番中","观看中"].includes(row.state);
const message = s => { $("status").textContent = s; };
const serial = () => JSON.stringify({ format:data.format, batch:data.batch, changes:Array.from(drafts.values()) });
function status() {
  const n = drafts.size;
  $("download").disabled = $("copy").disabled = !n;
  if (sendBack) sendBack.disabled=!n || submitting || sent;
  $("download").textContent = sendBack ? "导出文件" : n ? "导出 " + n + " 部变更" : "导出变更";
  $("manual").hidden = true;
  $("manual").value = "";
  if (sendBack && !sent) return message(n ? n + " 部已变更，发回后请在电脑确认。" : "同网直连中。离开前请发回电脑或导出文件。");
  message(!stored ? "浏览器不支持暂存，请在关闭前导出。" :
    n ? "已在本机暂存，导出后还需传回电脑。" : "没有待回传的改动");
}
function isScore(n) { return n === null || Number.isFinite(n) && n >= 0.1 && n <= 10 && Number.isInteger(n*10); }
function isEpisode(n, row) { return Number.isInteger(n) && n >= 0 && n <= (row.total || 99999); }
function edit(row, field, value) {
  const next = drafts.get(row.id) || {id:row.id};
  if (value === row[field]) delete next[field];
  else next[field] = value;
  if (Object.keys(next).length > 1) drafts.set(row.id, next);
  else drafts.delete(row.id);
}
try {
  const cache = JSON.parse(localStorage.getItem(key) || "[]");
  if (Array.isArray(cache)) for (const c of cache) {
    const row = Number.isInteger(c?.id) && data.list[c.id];
    if (!row) continue;
    if (scores && isScore(c.score)) edit(row, "score", c.score);
    if (isEpisode(c.watchedEpisodes, row)) edit(row, "watchedEpisodes", c.watchedEpisodes);
  }
} catch { stored = false; }
function persist() {
  try {
    if (drafts.size) localStorage.setItem(key, JSON.stringify(Array.from(drafts.values())));
    else localStorage.removeItem(key);
    stored = true;
  } catch { stored = false; }
  status();
}
function add(parent, tag, text="", cls="") {
  const el = document.createElement(tag);
  if (cls) el.className=cls;
  el.textContent=text;
  parent.append(el);
  return el;
}
function card(row) {
  const wrap = document.createElement("article");
  add(wrap, "h2", row.title);
  const meta=add(wrap, "p", "", "meta");
  const go = add(wrap, "a", row.watch ? "去" + row.watch.site + "观看 ↗" : "在哔哩哔哩搜索 ↗");
  go.href = row.watch ? row.watch.url : "https://search.bilibili.com/bangumi?keyword=" + encodeURIComponent(row.title);
  go.rel = "noopener noreferrer";
  go.target = "_blank";
  const progress = add(wrap, "div", "", "row");
  add(progress, "label", "已看集数").htmlFor = "ep-" + row.id;
  const step=add(progress, "div", "", "step");
  const minus=add(step, "button", "−", "plus");
  minus.setAttribute("aria-label", "少一集");
  const ep=add(step, "input");
  ep.type="number"; ep.inputMode="numeric"; ep.min=0; ep.max=row.total||99999; ep.id="ep-"+row.id;
  const plus=add(step, "button", "+", "plus");
  plus.setAttribute("aria-label", "多一集");
  let score, clear;
  if (scores) {
    const rating=add(wrap, "div", "", "row rating");
    add(rating, "label", "我的评分").htmlFor="score-"+row.id;
    const scoreRow=add(rating, "div", "", "step");
    score=add(scoreRow, "input");
    score.type="number"; score.inputMode="decimal"; score.step="0.1"; score.min="0.1"; score.max=10;
    score.placeholder="未评"; score.id="score-"+row.id;
    add(scoreRow, "small", "/ 10");
    clear=add(scoreRow, "button", "清除");
  }
  const undo=add(wrap,"button","撤销本作改动","undo");
  function refresh() {
    const current=Object.assign({},row,drafts.get(row.id));
    ep.value=current.watchedEpisodes;
    if (scores) {
      score.value=current.score ?? "";
      clear.disabled=current.score===null;
    }
    minus.disabled=current.watchedEpisodes<=0;
    plus.disabled=current.watchedEpisodes>=Number(ep.max);
    meta.textContent=[row.state,row.year,row.total ? "共 " + row.total + " 集" : "总集数待定",
      (row.genre || []).slice(0,3).join(" / ")].filter(Boolean).join(" · ");
    if (edited(row)) add(meta,"span","  ·  已改动","mark");
    undo.hidden=!edited(row);
    undo.style.display = undo.hidden ? "none" : "block";
  }
  function change(field,value) {
    edit(row,field,value);
    persist(); refresh();
    if (view==="edited" && !edited(row)) draw();
  }
  minus.onclick=()=>change("watchedEpisodes",Math.max(0,Math.ceil(Number(ep.value))-1));
  plus.onclick=()=>change("watchedEpisodes",Math.min(Number(ep.max),Math.floor(Number(ep.value))+1));
  ep.onchange=()=>{
    if (!ep.value || !isEpisode(+ep.value,row)) { refresh(); message("请输入 0 至 "+ep.max+" 之间的整数。"); return; }
    change("watchedEpisodes",+ep.value);
  };
  if (scores) score.onchange=()=>{
    if (!score.value || !isScore(+score.value)) { refresh(); message("请填 0.1 至 10 分，最多一位小数。取消评分请点清除。"); return; }
    change("score",+score.value);
  };
  for (const input of scores ? [ep,score] : [ep]) input.onkeydown=e=>{if(e.key==="Enter")input.blur();};
  if (scores) clear.onclick=()=>change("score",null);
  undo.onclick=()=>{drafts.delete(row.id);persist();refresh();if(view==="edited")draw();};
  refresh();
  return wrap;
}
function draw() {
  const query=$("query").value.trim().toLowerCase();
  const rows=data.list.filter(row =>
    (view==="all" || (view==="watching" ? watching(row) : edited(row))) &&
    query.split(/\\s+/).every(term=>[row.title,row.alias,row.year,...(row.genre||[])]
      .join(" ").toLowerCase().includes(term)));
  $("list").replaceChildren(...rows.slice(0,limit).map(card));
  if (!rows.length) add($("list"),"p",query?"没有匹配的作品，试试更短的关键词。":view==="edited"?"尚未修改任何作品。":"没有在看的作品。");
  $("more").hidden=rows.length<=limit;
  $("intro").textContent="洛琪米 · " + (scores ? "" : "仅记录进度 · ") + "共 " + data.list.length +
    " 部" + (rows.length === data.list.length ? "" : "，已筛出 " + rows.length + " 部");
}
$("query").oninput=()=>{limit=24;draw();};
$("more").onclick=()=>{limit+=24;draw();};
const filters=document.querySelectorAll("nav button");
for(const btn of filters) btn.onclick=()=>{
  view=btn.dataset.view;limit=24;
  for(const tab of filters) tab.setAttribute("aria-pressed",String(tab===btn));
  draw();
};
$("batch").textContent="编号 "+code;
$("download").onclick=()=>{
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([serial()],{type:"application/json"}));
  a.download="Roxymi-"+code+"-changes.json";
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  message("请将下载的 JSON 传回电脑。下载受限可点复制文字。");
};
$("copy").onclick=async()=>{
  const text=serial();
  try { await navigator.clipboard.writeText(text);message("已复制，请传到自己的电脑，再粘贴到手机互通。"); }
  catch {
    const box=$("manual");box.hidden=false;box.value=text;box.focus();box.select();
    message("长按下方文字，全选复制，再传到自己的电脑。");
  }
};
const sendBack=$("sendBack");
let submitting=false,sent=false;
if (sendBack) sendBack.onclick=async()=>{
  if (!drafts.size || submitting || sent) return;
  submitting=true;sendBack.disabled=true;
  const snapshot=serial();
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),12000);
  try {
    const response=await fetch(location.pathname,{method:"POST",headers:{"Content-Type":"application/json"},
      body:snapshot,credentials:"omit",cache:"no-store",redirect:"error",signal:abort.signal});
    if(response.status!==202 || !(await response.json()).received) throw Error();
    sent=true;
    sendBack.textContent="已送达";
    message(snapshot===serial() ? "请在电脑预览并确认写入。下次记录请重新扫码。" : "已发送此前的改动。另有新改动，请先导出保留。");
  } catch {
    message("未确认送达，请先检查电脑。若已断开，请导出变更文件。");
  } finally {
    clearTimeout(timer);submitting=false;sendBack.disabled=sent||!drafts.size;
  }
};
draw();status();
</script></body></html>`;
}

module.exports = { renderPhonePage };
