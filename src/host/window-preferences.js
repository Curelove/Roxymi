"use strict";
const { Notice } = require("./obsidian-shim.js");

const style = `
.bm-desktop-settings-modal .bm-win-pref {
  --win-line:var(--bm7-line,var(--background-modifier-border));
  --win-text:var(--bm7-ink,var(--text-normal));
  --win-accent:var(--bm7-accent,var(--interactive-accent));
  color:var(--win-text);
  gap:24px;
}
.bm-win-pref .bm-win-choice-grid {
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:10px 0 8px;
}
.bm-win-pref .bm-win-choice {
  display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center;
  padding:15px 16px; gap:13px; cursor:pointer; border:1px solid var(--win-line);
  border-radius:12px; background:var(--bm7-surface-2,var(--background-secondary));
}
.bm-win-pref .bm-win-choice:has(:checked) {
  border-color:var(--win-accent);
  background:color-mix(in srgb,var(--win-accent) 9%,var(--bm7-surface,var(--background-primary)));
  box-shadow:inset 0 0 0 1px var(--win-accent);
}
.bm-win-pref .bm-win-choice img {width:68px;height:68px}
.bm-win-pref .bm-win-choice input {accent-color:var(--win-accent); margin:0; height:16px; width:16px}
.bm-win-pref .bm-win-choice:hover,.bm-win-pref .bm-win-behavior:hover .bm-sc-pref-label {color:var(--win-accent)}
.bm-win-pref .bm-win-behavior {
  display:flex;gap:14px;align-items:center;justify-content:space-between;padding:13px 0;
  cursor:pointer;border-bottom:1px solid var(--win-line)
}
.bm-win-pref .bm-win-behavior:last-child {border:0}
.bm-win-pref .bm-win-behavior .checkbox-container:has(:focus-visible),.bm-win-pref .bm-win-choice:has(:focus-visible) {
  outline:2px solid var(--win-accent);outline-offset:3px
}
.bm-win-pref .bm-win-behavior input[type="checkbox"] {width:100%;height:100%}
.bm-win-pref .bm-win-tray-help {display:flex; gap:10px; align-items:center; margin:8px 0 0}
.bm-win-pref .bm-win-tray-help img {width:36px;height:36px}
@media(max-width:900px) {
  .bm-win-pref .bm-win-choice {padding:12px;gap:7px}
  .bm-win-pref .bm-win-choice img {width:48px;height:48px}
}
@media(max-width:700px) {
  .bm-win-pref .bm-win-choice {grid-template-columns:1fr;justify-items:center;position:relative}
  .bm-win-pref .bm-win-choice input {position:absolute;right:9px;top:9px}
}
`;

function renderWindowPreferences(pane, ctrl) {
  pane.addClass("bm-win-pref");
  pane.createEl("style", { text:style });
  const asset = name => ctrl.bridge.getBundledAssetUrl("window-icons/" + name + ".png");
  const icons = pane.createDiv();
  icons.createEl("h3", { cls:"bm-sc-section-title", text:"应用图标" });
  const choices = icons.createDiv("bm-win-choice-grid");
  choices.setAttribute("role","radiogroup");
  choices.setAttribute("aria-label","应用图标");
  const fields = [];
  for (const [key, name] of [["tv-1","蓝灰色电视"],["tv-2","米白色电视"]]) {
    const tile = choices.createEl("label", { cls:"bm-win-choice" });
    tile.createEl("img", { attr:{src:asset(key), alt:"", draggable:"false"} });
    tile.createSpan({ cls:"bm-sc-pref-label", text:name });
    const radio = tile.createEl("input", { type:"radio", attr:{ name:"windowIcon", value:key } });
    fields.push(radio);
    radio.addEventListener("change", () => { if (radio.checked) save({ windowIcon:key }); });
  }
  icons.createDiv({ cls:"bm-sc-pref-desc", text:"窗口图标立即更新。Windows 可能会暂时保留已固定的任务栏图标。" });

  const tray = pane.createDiv();
  tray.createEl("h3", { cls:"bm-sc-section-title", text:"窗口与托盘" });
  const list = tray.createDiv("bm-sc-pref-card");
  list.style.gap = "0";
  list.style.paddingBlock = "2px";
  for (const [key, title, desc] of [
    ["closeToTray","关闭到系统托盘","点窗口右上角的关闭按钮时保留当前页面。关闭此选项后，关窗即退出。"],
    ["minimizeToTray","最小化到系统托盘","收起窗口时从任务栏隐藏，方便全屏看番。"],
    ["startInTray","启动时最小化到系统托盘","手动启动后先隐藏窗口。不会设置开机自启。"]
  ]) {
    const row = list.createEl("label", { cls:"bm-win-behavior" });
    const info = row.createDiv("bm-sc-pref-info");
    info.createDiv({ cls:"bm-sc-pref-label", text:title });
    info.createDiv({ cls:"bm-sc-pref-desc", text:desc });
    const toggle = row.createSpan("checkbox-container");
    const check = toggle.createEl("input", { type:"checkbox", attr:{ role:"switch", name:key, "aria-label":title } });
    fields.push(check);
    check.addEventListener("change", () => save({ [key]:check.checked }));
  }
  const foot = tray.createDiv("bm-win-tray-help");
  foot.createEl("img", { attr:{src:asset("tray"), alt:"托盘图标", draggable:"false"} });
  foot.createDiv({ cls:"bm-sc-pref-desc", text:"启用任一选项后，单击托盘图标可回到当前页面。右键可搜索番剧与指令，或完全退出。" });
  const opening=require("./desktop-opening");
  const row=tray.createEl("label",{cls:"bm-win-behavior"});
  const text=row.createDiv("bm-sc-pref-info");
  text.createDiv({cls:"bm-sc-pref-label",text:"显示开启动画"});
  text.createDiv({cls:"bm-sc-pref-desc",text:"启动时短暂显示馆门和星光。按键或点击可跳过，关闭动效时不播放。"});
  const toggle=row.createSpan("checkbox-container");
  const box=toggle.createEl("input",{type:"checkbox",attr:{role:"switch",name:"showOpening","aria-label":"显示开启动画"}});
  const sync=()=>{box.checked=opening.enabled();toggle.classList.toggle("is-enabled",box.checked)};
  sync();
  box.addEventListener("change",()=>{
    if(!opening.setOpening(box.checked))new Notice("未能保存开启动画选项。");
    sync();
  });
  function refresh() {
    for (const input of fields) {
      const cfg = ctrl.appConfig;
      if (input.name === "windowIcon") {
        input.checked = input.value === (cfg.windowIcon === "tv-2" ? "tv-2" : "tv-1");
      } else {
        input.checked = cfg[input.name] === true;
        input.parentElement.classList.toggle("is-enabled", input.checked);
      }
    }
  }
  async function save(patch) {
    const active = pane.ownerDocument.activeElement;
    fields.forEach(input => { input.disabled = true; });
    try {
      const next = await ctrl.bridge.setWindowPreferences(patch);
      Object.assign(ctrl.appConfig, next);
      ctrl.renderTitlebar();
    } catch (_) {
      new Notice("未能更新图标或托盘设置，已保留原选项。");
    } finally {
      refresh();
      fields.forEach(input => { input.disabled = false; });
      if (active?.isConnected && fields.includes(active) && pane.ownerDocument.activeElement === pane.ownerDocument.body) {
        active.focus({preventScroll:true});
      }
    }
  }
  refresh();
}
module.exports = { renderWindowPreferences };
