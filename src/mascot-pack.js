"use strict";

// No pack data is a command, a URL to fetch, a filesystem path or a CSS value.
const V1 = "roxymi.mascot/1", V2 = "roxymi.mascot/2";
const limit = 3 * 1024 * 1024;
const labels = {
  guide:"常态", pout:"鼓腮", lecture:"讲解", alert:"提醒", fluster:"慌张",
  helpless:"无奈", cheer:"欢呼", overpoke:"抗议", plushie:"玩偶"
};
const slots = Object.keys(labels);
const themes = { inherit:"跟随界面", paper:"纸笺", sky:"晴空", midnight:"夜色" };
const poses = { still:"静止", nod:"点头", hop:"轻跳", wave:"轻摆" };
const menuLines = {
  guide:"今天想看点什么？", pout:"哼。", lecture:"记得留个书签。",
  alert:"咦？", fluster:"等、等一下。", helpless:"唉……", cheer:"太好了！",
  overpoke:"停一下，让我缓缓。", plushie:"……"
};
const fields = ["customMascotName","customMascotPortraits","customMascotDialogues","customMascotStyle"];
const dict = (obj,keys) => obj && typeof obj === "object" && !Array.isArray(obj) && Object.keys(obj).every(k => keys.includes(k));
const allowed = (table,v) => typeof v === "string" && Object.prototype.hasOwnProperty.call(table,v);

function check(ok, why = "角色包格式不正确") {
  if (!ok) throw new Error(why);
}

function plain(v,n) {
  return typeof v === "string" && v.trim() && v.length <= n &&
    !/[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(v) &&
    !/(?:[a-z][\w+.-]*:\/\/|(?:javascript|file|data|vbscript|app|obsidian):|www\.|\\|\/)/i.test(v);
}

function pngSize(src) {
  check(typeof src === "string" && src.startsWith("data:image/png;base64,") &&
    src.length % 4 === 2 && src.length >= 66 && !/[^a-zA-Z0-9+/=]/.test(src.slice(22)) &&
    !src.slice(22,-2).includes("="), "只接受角色包内嵌的 PNG 图片");
  let bytes;
  try { bytes = atob(src.slice(22)); } catch { throw new Error("PNG 编码不完整"); }
  check(bytes.startsWith("\x89PNG\r\n\x1a\n\0\0\0\rIHDR"),"图片头不正确");
  const read = i => bytes.charCodeAt(i)*16777216 + (bytes.charCodeAt(i+1)<<16) +
    (bytes.charCodeAt(i+2)<<8) + bytes.charCodeAt(i+3);
  const w = read(16), h = read(20);
  check(w > 0 && w <= 2048 && h > 0 && h <= 2048, "图片宽高不能超过 2048 像素");
  for (let i=8; i+12<=bytes.length; ) {
    const type = bytes.slice(i+4,i+8);
    check(type !== "acTL", "请使用静态 PNG");
    i += read(i) + 12;
    if (type === "IEND" && i === bytes.length) return w*h;
  }
  throw new Error("PNG 文件不完整");
}

function styleOf(p) {
  const { theme = "inherit", poses: actions = {}, menu = [] } = p;
  check(allowed(themes,theme),"请选择支持的看板娘主题");
  check(dict(actions,slots) && Object.values(actions).every(v => allowed(poses,v)), "包含不支持的表情或动作");
  check(Array.isArray(menu) && menu.length <= slots.length && menu.every(v => slots.includes(v)) &&
    new Set(menu).size === menu.length, "表情菜单只能列出支持的表情，每种限一次");
  return { format:V2, theme, poses:actions, menu };
}

function parsePack(text) {
  check(typeof text === "string" && text.length <= limit && new TextEncoder().encode(text).length <= limit,
    "角色包不能超过 3 MB");
  const p = JSON.parse(text);
  check(p?.format === V1 || p?.format === V2, "请选择第一版或第二版洛琪米角色包");
  const keys = ["format","name","portraits","dialogues"];
  if (p.format === V2) keys.push("theme","poses","menu");
  check(dict(p,keys),"角色包含不支持的字段");
  check(plain(p.name,30),"名称须为 1 至 30 个普通字符");
  check(dict(p.portraits,slots) && p.portraits.guide, "角色包缺少常态图，或含有不支持的槽位");
  const lines = p.dialogues === undefined ? {} : p.dialogues;
  check(dict(lines,slots));
  for (const v of Object.values(lines)) {
    check(Array.isArray(v) && v.length <= 60 && v.every(t => plain(t,200)),
      "每种表情最多 60 句，每句限 200 个普通字符，请移除链接和路径");
  }
  const style = p.format === V2 ? styleOf(p) : null;
  let pixels = 0;
  for (const src of Object.values(p.portraits)) {
    pixels += pngSize(src);
    check(!style || pixels <= 12 * 1024 * 1024, "第二版角色包总像素不能超过 12582912，请缩小图片");
  }
  return {
    customMascotName:p.name.trim(), customMascotPortraits:p.portraits,
    customMascotDialogues:lines, customMascotStyle:style
  };
}

// Consult only presets even for settings loaded directly from disk.
function readStyle(settings) {
  const style = settings?.customMascotStyle;
  if (style?.format !== V2 || !dict(style,["format","theme","poses","menu"])) return null;
  try { return styleOf(style); } catch { return null; }
}

function playPose(el, pose, root) {
  if (!allowed(poses,pose)) return false;
  el.getAnimations?.().forEach(anim => anim.cancel());
  const media = el.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)");
  if (pose === "still" || !el.animate || media?.matches || root?.dataset?.bm7Motion === "off" ||
      ["lite","off"].includes(root?.dataset?.bm7MotionTier)) return true;
  const frames = {
    nod:["none","translateY(3px) scaleY(.96)","none"],
    hop:["none","translateY(2px) scaleY(.96)","translateY(-11px)","translateY(1px)","none"],
    wave:["none","rotate(-5deg)","rotate(4deg)","rotate(-1deg)","none"]
  };
  const anim = el.animate(frames[pose].map(transform=>({transform})), {duration:460, easing:"ease-in-out"});
  const stop = () => anim.cancel();
  media?.addEventListener?.("change",stop);
  anim.onfinish = anim.oncancel = () => media?.removeEventListener?.("change",stop);
  return true;
}

const packStyles = `
[data-rx-pack-theme="paper"]{--rx-paper:#fff6e3;--rx-ink:#40342a;--rx-accent:#865123;--rx-rule:#d7bf94}
[data-rx-pack-theme="sky"]{--rx-paper:#edf7ff;--rx-ink:#203650;--rx-accent:#205c8a;--rx-rule:#a8c7e2}
[data-rx-pack-theme="midnight"]{--rx-paper:#212736;--rx-ink:#f1f4fc;--rx-accent:#f7cd90;--rx-rule:#555e71}
.curator-roxy-widget[data-rx-pack-theme] :is(.curator-roxy-bubble,.curator-roxy-dock-bar){
  background:var(--rx-paper) !important;color:var(--rx-ink) !important;border-color:var(--rx-rule) !important;
}
.curator-roxy-widget[data-rx-pack-theme] :is(button,.curator-roxy-bubble-badge,.curator-roxy-bubble-step){
  color:var(--rx-accent) !important;background:transparent !important;
}
.curator-roxy-widget[data-rx-pack-theme] .curator-roxy-bubble-text{color:var(--rx-ink)}
.curator-roxy-widget[data-rx-pack-theme] button:hover{text-decoration:underline}
.curator-roxy-widget .curator-roxy-bubble-badge{overflow:hidden;text-overflow:ellipsis}
.curator-roxy-widget:not(.is-compact-pane,.is-tight-pane,.is-mobile-roxy):has(.rx-pack-menu) .curator-roxy-dock-bar{max-width:400px}
.curator-roxy-widget:has(.rx-pack-menu) .curator-roxy-dock-bar{
  max-width:min(400px,calc(var(--roxy-pane-max-bubble-w,268px) + 24px));
  max-height:none;flex-wrap:wrap;justify-content:flex-end;border-radius:12px;box-sizing:border-box;
}
.curator-roxy-widget:has(.rx-pack-menu) .curator-roxy-ctrl-group{flex-wrap:wrap}
.curator-roxy-widget.is-plushie-mode .rx-pack-menu{display:none !important}
.curator-roxy-widget select.rx-pack-menu{
  appearance:auto !important;display:inline-block;box-sizing:border-box;cursor:pointer;
  height:22px !important;max-width:68px;min-width:0;padding:0 3px !important;
  font-size:12px;color:var(--rx-accent,var(--text-normal)) !important;
  background:var(--rx-paper,var(--background-primary)) !important;
  border:none !important;box-shadow:none !important;
}
`;

function addExpressionMenu(controls, menu, onChoose) {
  if (!menu?.length) return;
  const select = controls.createEl("select",{cls:"rx-pack-menu"});
  select.setAttribute("aria-label","表情");
  for (const key of ["", ...menu]) {
    const option = select.createEl("option",{text:key ? labels[key] : "表情"});
    option.value = key;
    option.disabled = !key;
  }
  select.selectedIndex = 0;
  select.onchange = () => {
    const key = select.value;
    select.selectedIndex = 0;
    if (menu.includes(key)) onChoose(key,labels[key],menuLines[key]);
  };
}

async function savePack(settings, next, restore, save) {
  const original = Object.fromEntries(fields.map(k => [k,settings[k]]));
  const backup = settings.mascotPackPrevious;
  for (const k of fields) settings[k] = k === "customMascotStyle" ? next[k] ?? null : next[k];
  settings.mascotPackPrevious = restore ? null : original;
  try { await save(); }
  catch (err) {
    Object.assign(settings,original);
    settings.mascotPackPrevious = backup;
    throw err;
  }
}

function addPackPicker(container, settings, save, redisplay, onSaved) {
  const panel = container.createDiv("rx-pack-picker");
  const doc = panel.ownerDocument;
  panel.createEl("style",{text:packStyles + `
    .rx-pack-picker{margin:10px 0 14px;border-block:1px solid var(--background-modifier-border);padding:12px 0;font-size:13px}
    .rx-pack-picker [hidden]{display:none !important}
    .rx-pack-picker :is(.rx-actions,.rx-slots){display:flex;gap:6px;flex-wrap:wrap;align-items:center}
    .rx-pack-picker button{font:inherit;color:var(--text-normal) !important;height:auto !important;padding:6px 9px !important;border:1px solid var(--background-modifier-border) !important;border-radius:6px;background:var(--background-primary) !important;box-shadow:none !important}
    .rx-pack-picker button:is(:hover,[aria-pressed=true]){border-color:var(--interactive-accent) !important;background:var(--background-secondary) !important}
    .rx-pack-picker button.mod-cta{color:var(--text-on-accent,#fff) !important;background:var(--interactive-accent) !important}
    .rx-pack-picker button:disabled{opacity:.6}
    .rx-pack-picker p{margin:8px 0 0;overflow-wrap:anywhere}
    .rx-pack-picker .rx-sample{display:grid;grid-template-columns:min(30%,100px) minmax(0,1fr);gap:10px;align-items:center;padding:12px;margin-top:10px;border-radius:8px;background:var(--rx-paper,var(--background-secondary));color:var(--rx-ink,var(--text-normal))}
    .rx-pack-picker .rx-sample img{height:122px;width:100%;object-fit:contain;object-position:bottom;transform-origin:50% 100%}
    .rx-pack-picker .rx-sample strong{color:var(--rx-accent,inherit);overflow-wrap:anywhere}
    .rx-pack-picker .rx-slots{margin-top:8px}
  `});
  const actions = panel.createDiv("rx-actions");
  const input = actions.createEl("input",{type:"file"});
  input.accept = ".json";
  input.hidden = true;
  const choose = actions.createEl("button",{text:"选择角色包",type:"button"});
  const apply = actions.createEl("button",{text:"应用角色包",type:"button",cls:"mod-cta"});
  apply.hidden = true;
  const revert = actions.createEl("button",{text:"恢复上一次配置",type:"button"});
  revert.hidden = !settings.mascotPackPrevious;
  const info = panel.createEl("p");
  info.textContent = "当前形象为" + (settings.customMascotName || "洛琪希") + "。可预览第一版或第二版角色包，JSON 文件限 3 MB。";
  info.setAttribute("role","status");
  const sample = panel.createDiv("rx-sample"), img = sample.createEl("img");
  img.alt = "";
  const copy = sample.createDiv();
  const title = copy.createEl("strong"), line = copy.createEl("p"), caption = copy.createEl("p");
  const buttons = panel.createDiv("rx-slots");
  sample.hidden = buttons.hidden = true;
  let data = null, busy = false;

  function pending(b) {
    busy = choose.disabled = apply.disabled = revert.disabled = b;
    panel.setAttribute("aria-busy",String(b));
  }

  function preview(next) {
    const { customMascotName:name, customMascotPortraits:p, customMascotDialogues:d } = next;
    const style = readStyle(next);
    sample.dataset.rxPackTheme = style?.theme || "inherit";
    const keys = new Set(["guide", ...(style?.menu || []), ...Object.keys(p), ...Object.keys(d), ...Object.keys(style?.poses || {})]);
    buttons.replaceChildren();
    for (const key of keys) {
      const button = buttons.createEl("button",{type:"button",text:labels[key]});
      button.onclick = () => {
        for (const el of buttons.children) el.setAttribute("aria-pressed",String(el === button));
        img.src = p[key] || p.guide;
        title.textContent = name+" · "+labels[key];
        line.textContent = d[key]?.[0] || (style?.menu.includes(key) ? menuLines[key] : "未指定台词");
        const pose = style?.poses[key];
        caption.textContent = (themes[style?.theme] || themes.inherit) + " · " + (poses[pose] || "默认动作");
        const root = container.closest("[data-bm7-motion-tier],[data-bm7-motion]");
        const appearance = settings.archiveAppearance || {};
        const tier = appearance.themeMotionLevel?.[appearance.theme] || appearance.motionLevel;
        playPose(img,pose || "hop",root || {dataset:{bm7MotionTier:tier, bm7Motion:appearance.motion === false ? "off" : "on"}});
      };
    }
    sample.hidden = buttons.hidden = false;
    buttons.firstElementChild.click();
    info.textContent = "预览中，共 " + Object.keys(p).length + " 张图。" +
      (style?.menu.length ? "表情菜单含" + style.menu.map(k=>labels[k]).join("、") + "。" : "") +
      "应用后可恢复一次。";
  }

  choose.onclick = () => { input.value = ""; input.click(); };
  input.onchange = async () => {
    if (busy) return;
    const f = input.files?.[0];
    if (!f) return;
    pending(true);
    data = null;
    apply.hidden = sample.hidden = buttons.hidden = true;
    img.removeAttribute("src");
    buttons.replaceChildren();
    info.textContent = "正在检查图片和角色设置…";
    try {
      check(f.size <= limit, "角色包不能超过 3 MB");
      const next = parsePack(await f.text());
      for (const src of new Set(Object.values(next.customMascotPortraits))) {
        if (!panel.isConnected) return;
        const image = doc.createElement("img");
        image.src = src;
        try { await image.decode(); } catch { throw Error("图片解码失败，请检查文件后重新选择。"); }
      }
      if (!panel.isConnected) return;
      preview(next);
      data = next;
      apply.hidden = false;
    } catch (e) {
      info.textContent = e instanceof SyntaxError ? "无法读取 JSON 文件，请检查格式后重新选择。" : e.message || "请重新选择角色包。";
    } finally { pending(false); }
  };

  async function commit(next, restore) {
    if (!next || busy || !panel.isConnected) return;
    pending(true);
    info.textContent = "正在保存…";
    try { await savePack(settings,next,restore,save); }
    catch { info.textContent = "保存失败，已保留原配置。请重试。"; return; }
    finally { pending(false); }
    onSaved?.();
    if (panel.isConnected) redisplay();
  }
  apply.onclick = () => commit(data,false);
  revert.onclick = () => commit(settings.mascotPackPrevious,true);
}
module.exports = { parsePack, addPackPicker, addExpressionMenu, readStyle, playPose, packStyles, savePack };
