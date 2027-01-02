"use strict";
// Match only the exact creation event. A subsequent edit, even in the same
// millisecond, is still an external change and must follow the usual path.
const pending = new WeakMap();
function expectCreate(plugin, path, text) {
  if (!pending.has(plugin)) pending.set(plugin, new Map());
  const map = pending.get(plugin);
  const record = {text};
  map.set(path, record);
  const expire = () => { if (map.get(path) === record) map.delete(path); };
  setTimeout(expire, 12000).unref?.();
  return expire;
}
function takeCreate(plugin, path, text) {
  const map = pending.get(plugin);
  if (!map?.has(path)) return false;
  const record = map.get(path);
  // Some hosts notify several subscribers for one revision.
  if (record.text === text) return true;
  map.delete(path);
  return false;
}
function startEpisode(item) {
  const watched = Math.max(0, parseInt(item?.watchedEpisodes,10)||0);
  const total = parseInt(item?.totalEpisodes,10)||0;
  if (total > 0 ? watched >= total : item?.state === "已看") return 1;
  return watched + 1;
}
function chooseSource(plugin, item, anchor) {
  if (!item || item.isSamplePreviewItem) return;
  return require("./instant-watch-router-service").openWatchSourceDrawer(plugin, item, {
    episode:startEpisode(item), triggerBtn:anchor, sourceRoot:anchor?.closest(".curator-desk-root") || undefined
  });
}
function onlineButton(host, plugin, item, cls) {
  if (!item || item.isSamplePreviewItem) return;
  const btn = host.ownerDocument.createElement("button");
  btn.className = cls + " rx-online";
  btn.type = "button";
  btn.textContent = "在线观看";
  btn.title = "选择集数和观看方式";
  btn.setAttribute("aria-label", item.name+"，在线观看，选择集数和来源");
  btn.onclick = e => { e.preventDefault(); e.stopPropagation(); chooseSource(plugin,item,btn); };
  host.appendChild(btn);
  return btn;
}

function showArrival(plugin, root, item) {
  const doc = root.ownerDocument;
  doc.querySelector(".rx-arrival")?._dismiss?.();
  const receipt = doc.createElement("aside");
  receipt.className = "rx-arrival";
  receipt.setAttribute("role","status");
  receipt.setAttribute("aria-live","polite");
  const make = (tag, cls, label, parent=receipt) => {
    const el=doc.createElement(tag);
    el.className=cls;
    el.textContent=label;
    parent.appendChild(el);
    return el;
  };
  const thumb=make("span","rx-print",String(item.name||"影").slice(0,1));
  if (item.cover) {
    const url = plugin.getCoverResourceUrl(item.cover,item.file.path);
    if (url) {
      const img=make("img","rx-poster","",thumb);
      img.alt=""; img.onerror=()=>img.remove(); img.src=url;
    }
  }
  const main=make("div","rx-paper","");
  make("div","rx-slot","已收录  /  "+(item.state || "未设置"),main);
  const title=make("strong","rx-title",item.name,main);
  title.title=item.name;
  const open=make("button","rx-original","打开笔记",main);
  const stamp=make("span","rx-stamp","入藏");
  stamp.setAttribute("aria-hidden","true");
  const close=make("button","rx-close","×");
  close.setAttribute("aria-label","关闭收录提示");
  open.type=close.type="button";
  let timer;
  const pause=()=>clearTimeout(timer);
  const dismiss=()=>{pause(); receipt.remove();};
  const resume=()=>{pause();timer=setTimeout(dismiss,4700);};
  receipt._dismiss=dismiss;
  open.onclick=async()=>{
    open.disabled=true;
    try {
      const file=plugin.app.vault.getAbstractFileByPath(item.file.path);
      if (!file) throw Error();
      await plugin.app.workspace.getLeaf(true).openFile(file);
      dismiss();
    } catch {
      open.disabled=false;
      open.textContent="重新打开笔记";
      resume();
    }
  };
  close.onclick=dismiss;
  receipt.onkeydown=e=>{if(e.key==="Escape"){e.stopPropagation();dismiss();}};
  receipt.onpointerenter=receipt.onfocusin=pause;
  receipt.onpointerleave=receipt.onfocusout=resume;
  const box=root.getBoundingClientRect(),win=doc.defaultView;
  const left=Math.max(0,box.left), right=Math.min(win.innerWidth,box.right);
  const width=Math.min(364, Math.max(0,right-left-18));
  receipt.style.cssText="width:"+width+"px;left:"+((left+right-width)/2)+"px;top:"+Math.max(46,Math.min(win.innerHeight-115,box.top+16))+"px";
  if (width<280) stamp.hidden=true;
  const rich = root.dataset.bm7Motion!=="off" && root.dataset.bm7MotionTier!=="reduced" &&
    !win.matchMedia("(prefers-reduced-motion: reduce)").matches;
  doc.body.appendChild(receipt);
  if (rich && receipt.animate) {
    const ease="cubic-bezier(.2,.8,.22,1)";
    receipt.animate([{transform:"translateY(-28px) rotate(-3deg)",opacity:0},{transform:"translateY(4px) rotate(.6deg)",opacity:1},{transform:"none"}],{duration:480,easing:ease});
    stamp.animate([{opacity:0,transform:"rotate(-18deg) scale(1.8)"},{opacity:1,transform:"rotate(-12deg) scale(.86)",offset:.74},{opacity:1,transform:"rotate(-12deg)"}],{duration:300,delay:295,fill:"backwards",easing:ease});
  }
  resume();
}
async function finishImport(plugin,result,name,Notice,{announce=true}={}) {
  const roots=new Set();
  const doc=plugin.app.workspace?.activeLeaf?.view?.containerEl?.ownerDocument || document;
  for (const leaf of plugin.app.workspace.getLeavesOfType?.("bangumi-score-dashboard-view")||[]) {
    if(leaf.view?.dashboardEl) roots.add(leaf.view.dashboardEl);
  }
  doc.querySelectorAll(".curator-desk-root").forEach(el=>roots.add(el));
  try {
    const [item]=await plugin.collectDashboardItems({onlyFile:result.file,skipTagHydration:true});
    if (!item || item.file?.path!==result.filePath) throw Error();
    let active=null;
    for (const root of roots) {
      const rt=root._deskRuntime;
      if (!root.isConnected || !rt?.insertAnime) continue;
      rt.insertAnime(plugin,item);
      if (root.offsetWidth && (!active || root.ownerDocument===doc)) active=root;
    }
    if (active) {
      if(announce)showArrival(plugin,active,item);
      return;
    }
  } catch {
    // The note has already been committed. A UI failure must never retry it.
    try {await plugin.refreshOpenDashboardViews?.();} catch {}
  }
  if(announce)new Notice("已收录《"+name+"》",4200);
}
module.exports={expectCreate,takeCreate,startEpisode,chooseSource,onlineButton,finishImport};
