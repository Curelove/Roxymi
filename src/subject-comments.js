"use strict";
const { h } = require("./v07-core.js");
const { control, panel, cover } = require("./personal-score-panel.js");
const { bgmApiRequest, ensureBangumiSyncSettings } = require("./bangumi-sync-service.js");
const { parseFrontmatter, cleanValue } = require("./note-utils.js");
const { openExternalUrlInSystemBrowser } = require("./platform-env.js");

function subject(item) {
  const id = String(item?.subjectId || "");
  if (!/^[1-9]\d*$/.test(id) || item.isSamplePreviewItem) throw Error("请先关联这部动画的 Bangumi 条目。");
  return id;
}

async function publicComments(plugin, item, offset = 0) {
  const id = subject(item);
  const url = "https://next.bgm.tv/p1/subjects/" + id + "/comments?limit=15&offset=" + offset;
  const {status,json} = await bgmApiRequest(plugin,"GET",url,{token:""});
  if (status !== 200 || !Array.isArray(json?.data) || json.data.some(x => typeof x?.comment !== "string" || !x.user || (x.subjectID && String(x.subjectID)!==id))) {
    throw Error("暂时读不到短评，可以重试或打开原页。");
  }
  return {rows:json.data,more:json.data.length>0 && offset+json.data.length<Number(json.total)};
}

function eligibleReviews(rows) {
  return rows.filter(r => r.type === "short" && r.scopeType === "all" && !r.timestamp && !r.isPlaceholder && r.text?.trim());
}
function validateText(text) {
  if (typeof text !== "string" || !text.trim() || [...text].length > 380) throw Error("短评需在 1 至 380 字内，请先编辑。");
}
function validateAccount(plugin, user, token) {
  const cfg = ensureBangumiSyncSettings(plugin);
  const expected = String(plugin.settings.bangumiUserId || "").trim();
  if (!token || token !== cfg.accessToken || !Number.isSafeInteger(user?.id) || user.id <= 0 || !cfg.verifiedUser?.id ||
      Number(cfg.verifiedUser.id) !== Number(user.id) || (expected && ![String(user.id), user.username].includes(expected))) {
    throw Error("账号与绑定信息不符，请在同步设置重新核对账号并验证令牌。");
  }
}
const norm = s => String(s||"").normalize("NFKC").replace(/\s/g,"").toLowerCase();
async function checkNote(plugin,item,id) {
  if (!item.file?.path || subject(item) !== id) throw Error("条目已切换，请重新打开。");
  const note = await plugin.app.vault.read(item.file);
  const f = parseFrontmatter(note)?.fields || {};
  const link = cleanValue(f.BGM链接);
  const match = link.match(/^https?:\/\/(?:www\.)?(?:bgm\.tv|bangumi\.tv|chii\.in)\/subject\/([1-9]\d*)\/?(?:[?#].*)?$/i);
  if (match?.[1] !== id || (item.bgmUrl && item.bgmUrl !== link)) throw Error("笔记链接与动画条目不符，已停止发布。");
  const jp = cleanValue(f.日文名);
  return {link,name:cleanValue(f.中文名) || item.file.basename || "", jp:["未知","无","未设置"].includes(jp) ? "" : jp};
}

async function target(plugin, item, token) {
  const id = subject(item);
  const note = await checkNote(plugin,item,id);
  const get = async (path,err) => {
    const r = await bgmApiRequest(plugin,"GET",path,{token});
    if (r.status!==200 || !r.json) throw Error(err);
    return r.json;
  };
  const me = await get("/v0/me","无法验证当前账号，请检查令牌。");
  validateAccount(plugin,me,token);
  const [work,entry] = await Promise.all([
    get("/v0/subjects/"+id,"无法核对动画信息。"),
    get("/v0/users/"+Number(me.id)+"/collections/"+id,"未读到这部动画的收藏。请先在 Bangumi 收藏并确认读取权限。")
  ]);
  const names = [work.name,work.name_cn].map(norm).filter(Boolean);
  if (String(work.id)!==id || work.type!==2 || entry.subject_type!==2 || String(entry.subject_id)!==id ||
      typeof entry.private !== "boolean" || (entry.comment!=null && typeof entry.comment!=="string") ||
      !names.includes(norm(note.name)) || !names.includes(norm(item.name)) ||
      (note.jp && work.name && norm(note.jp)!==norm(work.name)) || !("comment" in entry)) {
    throw Error("动画名称、类型或编号不一致，已停止发布。请先检查笔记的 BGM 链接。");
  }
  validateAccount(plugin,me,token);
  return {id, uid:me.id, username:me.username, account:me.nickname||me.username, title:work.name_cn||work.name,
    note, original:work.name, date:work.date, path:item.file.path, link:note.link, private:entry.private, old:entry.comment||""};
}

const pending = new WeakMap();
const sending = new WeakSet();
// One-use confirmation bound to the exact account, subject, text and remote version.
// The token never enters the UI, serialized settings snapshots, or the retry queue.
async function prepareComment(plugin,item,text) {
  validateText(text);
  const token = ensureBangumiSyncSettings(plugin).accessToken;
  const info = await target(plugin,item,token);
  if (text === info.old) throw Error("Bangumi 上已是这条短评，无需再次发送。");
  const proof = Object.freeze({...info,text});
  pending.set(proof,{plugin,item,token,info,until:Date.now()+120000});
  return proof;
}

async function publishComment(plugin,item,proof,isActive = () => true) {
  const ctx = pending.get(proof);
  pending.delete(proof);
  if (!ctx || ctx.plugin!==plugin || item!==ctx.item || Date.now()>ctx.until || sending.has(plugin)) throw Error("确认已失效，请重新核对。");
  sending.add(plugin);
  let submitted = false;
  try {
    const {token,info} = ctx;
    const latest = await target(plugin,item,token);
    if (JSON.stringify(latest)!==JSON.stringify(info) || !isActive() || subject(item)!==info.id ||
        Date.now()>ctx.until || item.file.path!==info.path) throw Error("账号、条目或原短评已变动，请重新核对。");
    const note = await checkNote(plugin,item,info.id);
    if (JSON.stringify(note)!==JSON.stringify(info.note) || Date.now()>ctx.until) throw Error("笔记已变动或确认已过期，请重新核对。");
    validateAccount(plugin,{id:info.uid,username:info.username},token);
    if (!isActive() || subject(item)!==info.id || item.file.path!==info.path) throw Error("已取消发布。");
    submitted = true;
    const res = await bgmApiRequest(plugin,"PATCH","/v0/users/-/collections/"+info.id,{token,body:{comment:proof.text}});
    if (res.status!==204) throw Error("未确认提交结果");
    const after = await target(plugin,item,token);
    if (after.id !== info.id || after.uid!==info.uid || after.private!==info.private || after.old!==proof.text) throw Error("回读不一致");
  } catch (err) {
    if (submitted) throw Error("未确认发布结果。请先在 Bangumi 核对原页，系统不会重发。");
    throw err;
  } finally { sending.delete(plugin); }
}

function isIgnoreSpoilerEnabled(plugin) {
  return Boolean(plugin?.settings?.bangumiCommentsIgnoreSpoiler);
}

function setIgnoreSpoilerEnabled(plugin, enabled) {
  const next = Boolean(enabled);
  if (plugin && plugin.settings && typeof plugin.settings === "object") {
    plugin.settings.bangumiCommentsIgnoreSpoiler = next;
    if (typeof plugin.saveSettings === "function") {
      try {
        Promise.resolve(plugin.saveSettings()).catch(() => {});
      } catch (_) {}
    }
  }
  return next;
}

function shouldRevealCommentsByDefault(plugin, item) {
  return Boolean(item?.state === "已看" || isIgnoreSpoilerEnabled(plugin));
}

// In-memory only. Never offer a draft from a different account, note or show.
const drafts = new WeakMap();
function openComments({plugin,item,anchor,write=false}) {
  const id = subject(item);
  let alive = true, generation = 0;
  let ignoreSpoiler = isIgnoreSpoilerEnabled(plugin);
  let reveal = shouldRevealCommentsByDefault(plugin, item);
  if (!drafts.has(plugin)) drafts.set(plugin,new Map());
  const session = drafts.get(plugin);
  const key = () => JSON.stringify([plugin.settings.bangumiSync?.verifiedUser?.id,id,item.file?.path]);
  let draftKey, draft;
  const url = "https://bgm.tv/subject/"+id;
  return panel(plugin,anchor, "Bangumi 短评", "bm-talk", (box,close)=>{
    box.addEventListener("keydown", e => { if (e.key !== "Escape") e.stopPropagation(); });
    const head = h("div.bm-entry-head",[cover(plugin,item),
      h("div.bm-entry-name",[h("small",{text:"Bangumi · #"+id}),h("strong",{text:item.name,title:item.name})]),
      control("原页",()=>openExternalUrlInSystemBrowser(url+"/comments"),"","external"),
      control("关闭",()=>close(),"icon-only bm-entry-x","close")]);
    const body = h("div.bm-talk-body");
    const read = control("大家在说",()=>list(),"","message");
    const mine = control("我的短评",()=>compose(),"","pen");
    const tabs = h("div.bm-talk-tabs",[read,mine]);
    box.append(head,tabs,body);
    function select(writing) {
      read.classList.toggle("selected",!writing);
      mine.classList.toggle("selected",writing);
      body.replaceChildren();
      body.scrollTop = 0;
      return ++generation;
    }
    const para = text => h("p",{text});
    async function list(offset=0, cached) {
      const seq = select(false);
      let page = cached;
      const ignoreInput = h("input",{attr:{type:"checkbox","aria-label":"无视剧透，默认直接显示全部短评"}});
      ignoreInput.checked = ignoreSpoiler;
      ignoreInput.onchange = () => {
        ignoreSpoiler = setIgnoreSpoilerEnabled(plugin, ignoreInput.checked);
        reveal = ignoreSpoiler ? true : item.state === "已看";
        list(offset, page);
      };
      const ignoreLabel = h("label.bm-talk-ignore-spoiler",{
        attr:{title:"勾选后，未看完的动画也默认直接展开全部短评（自动记住偏好）"}
      },[ignoreInput,h("span",{text:"无视剧透"})]);
      const toggle = !ignoreSpoiler
        ? control(reveal?"遮住内容":"展开本页",()=>{reveal=!reveal;list(offset,page);},"","eye")
        : null;
      const navLeft = h("div.bm-talk-nav-left",[ignoreLabel,toggle].filter(Boolean));
      const pageNum = h("small",{text:"第 "+(offset/15+1)+" 页"});
      const prevBtn = control("上一页",()=>list(offset-15),"icon-only","chevronLeft");
      const nextBtn = control("下一页",()=>list(offset+15),"icon-only","chevronRight");
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      const navRight = h("div.bm-talk-nav-right",[pageNum,prevBtn,nextBtn]);
      const nav = h("div.bm-talk-nav",[navLeft,navRight]);
      body.append(nav,para("正在读取短评…"));
      try {
        if (subject(item)!==id) throw Error("条目已切换");
        page ||= await publicComments(plugin,item,offset);
        const {rows,more} = page;
        if (!alive || seq!==generation) return;
        prevBtn.disabled = !offset;
        nextBtn.disabled = !more;
        body.replaceChildren(nav);
        if (!rows.length) body.append(para("这部动画暂时没有公开短评。"));
        else if (!reveal) {
          body.append(h("div.bm-talk-spoiler-hint",{text:"Bangumi 公开短评无官方剧透标签，未看完默认折叠；可单条查看，或勾选上方「无视剧透」永久直接显示。"}));
        }
        for (const row of rows) {
          const person = row.user.nickname || row.user.username || "匿名";
          const info = h("div.bm-talk-author",[h("strong",{text:person}),
            h("small",{text:row.updatedAt ? new Date(row.updatedAt*1000).toLocaleDateString() : ""}),
            row.rate>0?h("b",{text:"★ "+row.rate}):null]);
          const text = para(row.comment);
          const card = h("article",[info]);
          if (reveal) card.append(text);
          else {
            const show = control("可能含剧透 · 查看这条",()=>show.replaceWith(text),"bm-talk-spoiler");
            card.append(show);
          }
          body.append(card);
        }
      } catch (_) {
        if (alive && seq===generation) body.replaceChildren(para("暂时读不到公开短评，可以打开原页查看。"),control("重试",()=>list(offset),"","refresh"));
      }
    }
    function compose() {
      const seq = select(true);
      const cfg = ensureBangumiSyncSettings(plugin);
      const config = control("账号与同步设置",()=>{close();plugin.openBangumiSyncReconcileModal({openGuide:true});},"","gear");
      if (!cfg.verifiedUser?.id || !cfg.accessToken) {
        body.append(para("发布前请验证 Bangumi 个人令牌。只看短评无需登录。"),config);
        return;
      }
      draftKey = key();
      draft = session.get(draftKey) || "";
      const input = h("textarea",{attr:{placeholder:"写一条关于整部动画的短评…","aria-label":"收藏短评",rows:5}});
      const count = h("small");
      const status = h("div.bm-entry-status",{attr:{role:"status"}});
      const preview = control("核对发布内容",async()=>{
        if (preview.disabled) return;
        preview.disabled = input.disabled = true;
        status.textContent = "正在核对账号、笔记与收藏…";
        try {
          if (key()!==draftKey || subject(item)!==id) throw Error("账号或动画已切换，请重新打开短评。");
          const proof = await prepareComment(plugin,item,draft);
          if (alive && generation===seq && proof.id===id && key()===draftKey) confirm(proof);
          else if (alive && generation===seq) throw Error("账号或动画已切换，请重新打开短评。");
        } catch(err) {
          if (!alive || generation!==seq) return;
          status.textContent = err.message;
          input.disabled = preview.disabled = false;
        }
      },"is-main");
      const change = ()=>{
        draft = input.value;
        if (draft) session.set(draftKey,draft); else session.delete(draftKey);
        count.textContent = [...draft].length+" / 380";
        preview.disabled = !draft.trim() || [...draft].length>380;
        status.textContent = "";
      };
      input.value = draft;
      input.oninput = change;
      change();
      body.append(para("发布到本账号的全剧收藏短评。每部动画只有一条，发布会替换原文。"));
      const reviews = eligibleReviews(item.reviews || []);
      if (reviews.length) {
        const chooser = h("select",{attr:{"aria-label":"从全剧短评中选取"}},[h("option",{text:"选取手札中的全剧短评…",attr:{value:""}})]);
        reviews.forEach((r,i)=>chooser.append(h("option",{text:r.date+" · "+r.text.slice(0,34),attr:{value:String(i)}})));
        chooser.onchange=()=>{if (!input.disabled && chooser.value!=="") { input.value = reviews[Number(chooser.value)].text; change(); }};
        body.append(chooser);
      }
      body.append(input,h("div.bm-talk-nav",[count,config,preview]),status);
    }
    function confirm(proof) {
      const seq = select(true);
      const status = h("div.bm-entry-status",{attr:{role:"status"}});
      const back = control("返回编辑",compose);
      const send = control(proof.old?"确认替换原短评":"确认发布短评",async()=>{
        if (send.disabled) return;
        send.disabled = back.disabled = read.disabled = mine.disabled = true;
        status.textContent = "正在复核并提交…";
        try {
          await publishComment(plugin,item,proof,()=>alive && generation===seq);
          if (session.get(draftKey) === proof.text) session.delete(draftKey);
          if (!alive) return;
          draft = "";
          body.replaceChildren(para("已发布并核对成功 · "+proof.title),para(proof.text));
        } catch(err) {
          if (!alive) return;
          status.textContent = err.message;
          back.disabled = false;
        } finally { read.disabled = mine.disabled = false; }
      },"is-main");
      body.append(h("strong",{text:proof.account+"  @"+proof.username+" · 账号 #"+proof.uid}),
        para(proof.title+" · "+(proof.date||"")+" · 动画 #"+proof.id),
        para(proof.private?"私密收藏 · 保持私密":"公开收藏 · 其他用户可见"),
        h("small",{text:"原短评"}),para(proof.old||"暂无"),h("small",{text:"将发布"}),para(proof.text),
        h("div.bm-talk-nav",[back,send]),status);
    }
    if (write) compose(); else list();
  },()=>{alive=false;generation++;});
}
module.exports = {
  openComments,
  publicComments,
  prepareComment,
  publishComment,
  eligibleReviews,
  isIgnoreSpoilerEnabled,
  setIgnoreSpoilerEnabled,
  shouldRevealCommentsByDefault
};
