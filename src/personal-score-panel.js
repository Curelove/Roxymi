"use strict";
const { h, icon, popover } = require("./v07-core.js");
const { animateDrawerReveal } = require("./v08-motion-and-lens.js");
const { readScore } = require("./note-utils.js");
const sync = require("./bangumi-sync-service.js");
const { Notice, Scope } = require("obsidian");

function comparisonPool(items, current) {
  const seen = new Set();
  return items.filter(it => {
    const key = it?.subjectId || it?.file?.path || it?.name;
    if (!key || seen.has(String(key)) || it === current || (it.subjectId && String(it.subjectId) === String(current.subjectId))
      || (it.file?.path && it.file.path === current.file?.path)
      || (it.isSamplePreviewItem && !current.isSamplePreviewItem) || readScore(it.personalScore) === null) return false;
    seen.add(String(key));
    return true;
  }).map(it => ({it, score: Math.round(Number(it.personalScore) * 10) / 10}))
    .sort((a,b) => a.score - b.score);
}

function nearby(pool, value, pinned) {
  if (!pool.length) return [];
  const v = value ?? pool[Math.floor(pool.length / 2)].score;
  const choices = [pool.findLast(p => p.score < v), pool.find(p => p.score === v), pool.find(p => p.score > v)].filter(Boolean);
  if (choices.length < 3) {
    for (const x of [...pool].sort((a,b) => Math.abs(a.score-v) - Math.abs(b.score-v))) {
      if (choices.length >= 3) break;
      if (!choices.includes(x)) choices.push(x);
    }
  }
  if (pinned && !choices.includes(pinned)) {
    choices.sort((a,b) => Math.abs(a.score-v) - Math.abs(b.score-v)).splice(2,1,pinned);
  }
  return choices.sort((a,b) => a.score-b.score);
}

async function remindOnce(plugin, item, score, notify) {
  if (score === null || item.isSamplePreviewItem || plugin.settings.scoreSyncTipSeen ||
      sync.getBangumiScoreSyncHint(plugin,item).mode !== "no_token") return;
  plugin.settings.scoreSyncTipSeen = true;
  notify("评分已存到本地。在评分面板点「连接 Bangumi」即可同步。");
  await plugin.saveSettings().catch(() => {});
}

function panel(plugin, anchor, title, cls, build, cleanup) {
  const view = popover(anchor, build, {
    title, cls: "bm-entry " + cls, width: cls === "bm-talk" ? 476 : 410,
    onClose: () => { cleanup?.(); if (anchor?.isConnected) anchor.focus?.({preventScroll:true}); }
  });
  const el = view.el;
  const win = el.ownerDocument.defaultView;
  el.setAttribute("aria-label", title);
  el.tabIndex = -1;
  el.focus({preventScroll:true});
  el.addEventListener("keydown", e => {
    if (e.key !== "Tab") return;
    const nodes = [...el.querySelectorAll("button:enabled, input:enabled, textarea:enabled, select:enabled")].filter(n => n.getClientRects().length);
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (e.target === el || e.target === (e.shiftKey ? first : last)) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  });
  const size = () => {
    if (el.classList.contains("is-sheet")) return;
    const rect = el.getBoundingClientRect();
    const top = Math.max(8, Math.min(parseFloat(el.style.top) || 40, win.innerHeight - el.offsetHeight - 10));
    el.style.top = top + "px";
    el.style.left = Math.max(8, Math.min(parseFloat(el.style.left) || 10, win.innerWidth - rect.width - 10)) + "px";
  };
  const observer = new win.ResizeObserver(size);
  observer.observe(el);
  const dispose = cleanup;
  const keymap = plugin.app?.keymap;
  const scope = Scope && keymap?.pushScope && keymap?.popScope ? new Scope(plugin.app.scope) : null;
  if (scope) {
    scope.register(null, "Escape", e => {
      if (!e.isComposing) view.close();
      return false;
    });
    keymap.pushScope(scope);
  }
  cleanup = () => {
    if (scope) keymap.popScope(scope);
    observer.disconnect();
    win.removeEventListener("resize", size);
    win.removeEventListener("pagehide",view.close);
    dispose?.();
  };
  win.addEventListener("pagehide",view.close,{once:true});
  win.addEventListener("resize", size);
  size();
  animateDrawerReveal(el, { side: el.classList.contains("is-sheet") ? "bottom" : "right" });
  return view;
}

function control(label, fn, cls = "", symbol) {
  return h("button.bm-entry-btn", { cls, attr: {type:"button", "aria-label":label}, title:label, on:{click:fn} },
    [symbol ? icon(symbol,15) : null, cls.includes("icon-only") ? null : label]);
}

function cover(plugin, it) {
  const frame = h("span.bm-ps-art", [icon("film", 19)]);
  const src = it.cover && plugin.getCoverResourceUrl?.(it.cover, it.file?.path || "");
  if (src) {
    const img = h("img", {attr:{alt:"", referrerpolicy:"no-referrer"}});
    img.onerror = () => img.remove();
    img.src = src;
    frame.append(img);
  }
  return frame;
}

function openPersonalScorePanel({plugin, item, items, anchor, onSaved, draftOnly = false}) {
  let stopped = false, busy = false, pinned, pool, failure, invalid = false;
  const sample = item.isSamplePreviewItem;
  const subjectId = item.subjectId, boundToken = plugin.settings.bangumiSync?.accessToken;
  const mode = draftOnly || sample ? "local" : sync.getBangumiScoreSyncHint(plugin,item).mode;
  let saved = readScore(item.personalScore), value = saved;
  const toast = msg => { if (Notice) new Notice(msg, 3400); };
  return panel(plugin,anchor, "我的评分", "bm-ps", (box, close) => {
    const top = h("div.bm-entry-head", [cover(plugin,item),
      h("div.bm-entry-name",[h("small",{text:"我的评分"}),h("strong",{text:item.name,title:item.name})]),
      control("关闭",()=>close(),"icon-only bm-entry-x","close")]);
    const field = h("input.bm-ps-field", {attr:{type:"text",inputmode:"decimal",maxlength:4,placeholder:"无","aria-label":"输入评分，精确到十分位"}});
    const ruler = h("input.bm-ps-range", {attr:{type:"range",min:0,max:10,step:0.1,"aria-label":"拖动打分"}});
    const scale = h("div.bm-ps-scale", [h("div.bm-ps-rail"),ruler,
      h("div.bm-ps-numbers", {attr:{"aria-hidden":"true"}}, Array.from({length:11},(_,i)=> h("span",{text:i || "无"})))]);
    const map = h("div.bm-ps-map");
    const change = n => { if (!busy) { invalid = false; value = n > 0 ? Math.min(10,Math.round(n*10)/10) : null; update(); } };
    const step = dir => change(((value || 0)*10+dir)/10);
    const less = control("减 0.1 分",()=>step(-1),"icon-only bm-ps-step","minus");
    const more = control("加 0.1 分",()=>step(1),"icon-only bm-ps-step","plus");
    const refs = h("div.bm-ps-refs");
    const search = h("input.bm-ps-find",{attr:{type:"search",placeholder:"找一部作对照","aria-label":"搜索已评分番剧"}});
    const refLabel = h("b",{text:"我评过的番剧"});
    const msg = h("div.bm-entry-status",{attr:{role:"status"}});
    const save = control("保存",()=>commit(false),"bm-ps-save is-main");
    const clear = control("清除",()=>change(null),"bm-ps-clear");
    const settings = control(mode==="no_token"?"连接 Bangumi":"同步设置",()=>{
      close();
      plugin.openBangumiSyncReconcileModal({openGuide:mode==="no_token"});
    },"bm-ps-settings","gear");
    const push = control("推送评分",()=>commit(true),"bm-ps-push","cloud");
    const syncInfo = h("span");
    const footer = h("div.bm-rate-sync-note",[syncInfo, settings]);
    const actions = h("div.bm-ps-actions",[clear,h("span"),push,save]);
    box.append(top,h("div.bm-ps-value",[less,field,more]),map,scale,
      h("div.bm-ps-tools",[refLabel,search]),refs,footer,msg,actions);
    let lastRefs = "";
    function paintRefs() {
      const term = search.value.trim().toLowerCase();
      const list = !pool ? [] : term ? pool.filter(p => (p.it.name + " " + (p.it.japaneseName||"")).toLowerCase().includes(term)).slice(0,3) : nearby(pool,value,pinned);
      const key = [failure,!!pool,term,pinned?.it.name,...list.map(p=>pool.indexOf(p))].join("|");
      if (key === lastRefs) return;
      lastRefs = key;
      refLabel.textContent = pinned ? "已固定对照" : "我评过的番剧";
      if (!list.length) {
        refs.replaceChildren(failure ? control("重新读取对照作品",load,"","refresh") :
          h("small",{text:!pool?"正在读取评分…":term?"没找到已打分的作品":"给其他番剧打分后，就可以在这里对照。"}));
        return;
      }
      const nodes = list.map(p => {
        const active = pinned === p;
        const btn = control((active?"取消固定":"固定对照") + " · " + p.it.name,()=>{
          pinned = active ? null : p;
          search.value = "";
          update();
        },"bm-ps-ref");
        btn.setAttribute("aria-pressed",String(active));
        btn.replaceChildren(cover(plugin,p.it),h("span.bm-ps-ref-text",[
          h("strong",{text:p.score.toFixed(1)}),h("span",{text:p.it.name})]),icon("bookmark",14));
        return btn;
      });
      refs.replaceChildren(...nodes);
    }
    async function load() {
      failure = false;
      paintRefs();
      try {
        const list = items || await plugin.collectDashboardItems();
        if (!stopped) pool = comparisonPool(list,item);
      } catch (_) { failure = true; }
      if (!stopped) paintRefs();
    }
    function update(typing = false) {
      if (!typing) field.value = value === null ? "" : value.toFixed(1);
      ruler.value = String(value || 0);
      ruler.setAttribute("aria-valuetext",value === null?"未评分":value.toFixed(1)+" 分");
      scale.style.setProperty("--pct", (value || 0)*10+"%");
      field.setAttribute("aria-invalid",String(invalid));
      map.textContent = invalid ? "请输入 0.1 至 10 的分数，最多一位小数" : value === null ?
        (saved === null ? "拖动刻度，或直接输入分数" : "保存后清除评分") :
        mode === "no_subject" || mode === "local" ? "满分 10 分" : "写回 Bangumi 为 " + sync.toBangumiIntegerRate(value) + " 分";
      syncInfo.textContent = {auto:"自动写回 Bangumi",manual:"手动同步",no_token:"仅保存在本地",no_subject:"未关联 Bangumi 条目 · 仅本地",local:draftOnly?"随档案保存":"示例预览 · 仅本次有效"}[mode];
      settings.hidden = !["auto","manual","no_token"].includes(mode);
      clear.disabled = busy || (value === null && !invalid);
      save.disabled = busy || invalid || saved === value;
      save.textContent = draftOnly ? "应用" : value === null && saved !== null ? "确认清除" : "保存";
      less.disabled = busy || value === null;
      more.disabled = busy || value === 10;
      ruler.disabled = field.disabled = settings.disabled = busy;
      push.hidden = mode !== "manual" || (value === null && !saved && !item.personalScoreCleared);
      push.disabled = busy || invalid;
      push.lastChild.textContent = value === null ? "清除云端评分" : saved !== value ? "保存并推送" : "推送评分";
      push.setAttribute("aria-label",push.lastChild.textContent);
      push.title = push.lastChild.textContent + " · 只同步评分";
      msg.textContent = "";
      paintRefs();
    }
    async function commit(send) {
      if (busy || invalid || (value === saved && !send)) return;
      busy = true;
      update();
      msg.textContent = send ? "正在同步…" : "正在保存…";
      let localDone = false;
      try {
        if (value !== saved) {
          if (!draftOnly && !await plugin.quickUpdateAnimeNote(item,{score:value ?? ""})) throw Error("笔记未保存，请检查后重试");
          saved = value;
          localDone = true;
          onSaved?.(saved);
          if (!draftOnly) await remindOnce(plugin,item,saved,toast);
        }
        if (send) {
          if (item.subjectId !== subjectId || boundToken !== plugin.settings.bangumiSync?.accessToken) throw Error("条目或账号已更换，请重新打开评分面板。");
          const res = await sync.pushSubjectCollectionToBangumi(plugin,item,{score:saved},{scoreOnly:true});
          if (!res.ok) throw Error(res.error || "同步失败，请重试");
        }
        if (!draftOnly && !sample && (send || mode !== "no_token" || saved === null)) {
          toast((saved === null ? "评分已清除" : "已保存 " + saved.toFixed(1) + " 分") +
            (send?" · 已同步至 Bangumi":mode==="auto"?" · 等待自动同步":""));
        }
        close();
      } catch (err) {
        busy = false;
        update();
        const message = (localDone ? "本地已保存。" : "") + err.message;
        if (stopped) toast(message); else msg.textContent = message;
      }
    }
    field.onfocus = () => field.select();
    field.oninput = () => {
      const raw = field.value.trim().replace(",",".");
      invalid = !/^(?:10(?:\.0?)?|[0-9](?:\.\d?)?|\.\d)$/.test(raw) || Number(raw) <= 0;
      if (!invalid) value = Number(raw);
      update(true);
    };
    field.onblur = () => { if (!invalid) update(); };
    field.onkeydown = e => {
      if (e.isComposing) return;
      if (["ArrowLeft","ArrowRight","ArrowDown","ArrowUp"].includes(e.key)) {
        e.preventDefault();
        step(["ArrowLeft","ArrowDown"].includes(e.key)?-1:1);
      }
    };
    box.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.isComposing && (e.target === ruler || e.target === field)) { e.preventDefault(); commit(false); }
      e.stopPropagation();
    });
    ruler.oninput = () => change(Number(ruler.value));
    search.oninput = paintRefs;
    update();
    load();
  },()=> { stopped = true; });
}
module.exports = {openPersonalScorePanel, panel, control, cover, comparisonPool, nearby, remindOnce};
