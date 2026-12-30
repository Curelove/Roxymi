"use strict";

const fs = require("fs");
const path = require("path");
const { Modal, Notice, setIcon } = require("./obsidian-shim.js");
const v07Adapters = require("../v07-adapters.js");
const { renderWindowPreferences } = require("./window-preferences.js");
const manifest = require("../../manifest.json");

const ABOUT_CHAPTER_TITLES = new Set(["帮助与交流反馈", "上游开源项目与灵感致谢"]);

function makeIcon(parentEl, iconId) {
  const span = parentEl.createSpan({ cls: "bm-sc-ico" });
  setIcon(span, iconId);
  return span;
}

class SettingsCenterModal extends Modal {
  constructor(app, plugin, controller, options = {}) {
    super(app);
    this.plugin = plugin;
    this.controller = controller;
    const rawPane = String(options.pane || "plugin");
    if (rawPane === "desktop" || rawPane === "vault") this.initialPane = "vault";
    else if (rawPane === "updates") this.initialPane = "updates";
    else if (rawPane === "window" && controller?.bridge?.canUseTray) this.initialPane = "window";
    else if (rawPane === "credits" || rawPane === "help") this.initialPane = rawPane;
    else this.initialPane = "plugin";
    this.activePane = this.initialPane === "vault" || this.initialPane === "updates" ? this.initialPane : "plugin";
    this.shouldRestoreSelection = false;
    this._savedContainer = null;
    this._origTabDisplay = null;
    this._chapters = [];
    this._activeChapterTitle = "";
    this._vaultPaneEl = null;
    this._updatesPaneEl = null;
    this._pluginPaneEl = null;
    this._chapterListEl = null;
    this._vaultNavBtn = null;
    this._pluginNavBtn = null;
    this._toolsNavBtn = null;
    this._updatesNavBtn = null;
    this._helpNavBtn = null;
    this._creditsNavBtn = null;
    this._modeFooterEl = null;
    this._vaultPillEl = null;
    this._stageEl = null;
    this._appearanceWatchTimer = null;
    this._lastAppearanceKey = "";
  }

  onOpen() {
    this.setTitle("洛琪米 Roxymi 设置中心");
    this.modalEl.addClass("bm-desktop-settings-modal");
    this.syncThemeAttrs();
    this.contentEl.empty();

    const tab = this.plugin?._settingTab;
    const shell = this.contentEl.createDiv("bm-sc-shell");

    // Topbar inside Settings Center
    const topbar = shell.createDiv("bm-sc-topbar");
    const titleWrap = topbar.createDiv("bm-sc-topbar-title");
    makeIcon(titleWrap, "sliders");
    titleWrap.createEl("h2", { text: "设置中心" });
    this._vaultPillEl = titleWrap.createSpan({
      cls: "bm-sc-vault-pill",
      text: this.controller?.getVaultDisplayName?.() || "当前档案库"
    });

    this._mountSearch(topbar);
    const body = shell.createDiv("bm-sc-body");

    // Left Navigation Rail — 按用户直觉组织为「档案库 / 功能与外观 / 工具、更新与关于」
    const rail = body.createDiv("bm-sc-rail");
    const railScroll = rail.createDiv("bm-sc-rail-scroll");

    // 1. 档案库
    railScroll.createDiv({ cls: "bm-sc-rail-group", text: "档案库" });
    this._vaultNavBtn = railScroll.createEl("button", {
      type: "button",
      cls: "bm-sc-nav-btn"
    });
    this._vaultNavBtn.dataset.settingsPaneBtn = "vault";
    makeIcon(this._vaultNavBtn, "library");
    this._vaultNavBtn.createSpan({ text: "档案库管理" });
    this._vaultNavBtn.addEventListener("click", () => this.setActivePane("vault"));

    // 2. 功能与外观（含桌面窗口明暗色调 + 6 套馆藏外观 + 各展区功能）
    railScroll.createDiv({ cls: "bm-sc-rail-group", text: "功能与外观" });
    if (this.controller?.bridge?.canUseTray) {
      const button = railScroll.createEl("button", { type:"button", cls:"bm-sc-nav-btn" });
      button.dataset.settingsPaneBtn = "window";
      makeIcon(button, "tv");
      button.createSpan({ text:"图标与托盘" });
      button.addEventListener("click", () => this.setActivePane("window"));
      this._windowNavBtn = button;
    }
    this._pluginNavBtn = railScroll.createEl("button", {
      type: "button",
      cls: "bm-sc-nav-btn"
    });
    this._pluginNavBtn.dataset.settingsPaneBtn = "plugin";
    makeIcon(this._pluginNavBtn, "settings");
    this._pluginNavBtn.createSpan({ text: "全部功能与外观" });
    this._pluginNavBtn.addEventListener("click", () => {
      this.plugin?._settingTab?._desktopSettingsIndex?.selectChapter("");
      this._activeChapterTitle = "";
      this.setActivePane("plugin");
      if (this._stageEl) this._stageEl.scrollTop = 0;
    });

    this._chapterListEl = railScroll.createDiv("bm-sc-chapter-list");

    // 3. 工具、更新与关于（独立归类，不再混入功能设置或档案库）
    railScroll.createDiv({ cls: "bm-sc-rail-group", text: "工具、更新与关于" });

    this._toolsNavBtn = railScroll.createEl("button", {
      type: "button",
      cls: "bm-sc-nav-btn"
    });
    this._toolsNavBtn.dataset.settingsPaneBtn = "tools";
    makeIcon(this._toolsNavBtn, "wrench");
    this._toolsNavBtn.createSpan({ text: "推荐联动工具" });
    this._toolsNavBtn.addEventListener("click", () => {
      this.plugin?.openCompanionToolsModal?.();
    });

    this._updatesNavBtn = railScroll.createEl("button", {
      type: "button",
      cls: "bm-sc-nav-btn"
    });
    this._updatesNavBtn.dataset.settingsPaneBtn = "updates";
    makeIcon(this._updatesNavBtn, "download");
    this._updatesNavBtn.createSpan({ text: "软件版本与更新" });
    this._updatesNavBtn.addEventListener("click", () => this.setActivePane("updates"));

    this._helpNavBtn = railScroll.createEl("button", {
      type: "button",
      cls: "bm-sc-nav-btn"
    });
    this._helpNavBtn.dataset.settingsPaneBtn = "help";
    makeIcon(this._helpNavBtn, "help-circle");
    this._helpNavBtn.createSpan({ text: "帮助与交流反馈" });
    this._helpNavBtn.addEventListener("click", () => this._jumpToChapter("帮助与交流反馈"));

    this._creditsNavBtn = railScroll.createEl("button", {
      type: "button",
      cls: "bm-sc-nav-btn"
    });
    this._creditsNavBtn.dataset.settingsPaneBtn = "credits";
    makeIcon(this._creditsNavBtn, "heart");
    this._creditsNavBtn.createSpan({ text: "上游开源项目与灵感致谢" });
    this._creditsNavBtn.addEventListener("click", () => this._jumpToChapter("上游开源项目与灵感致谢"));

    this._supportNavBtn=railScroll.createEl("button",{type:"button",cls:"bm-sc-nav-btn"});
    this._supportNavBtn.dataset.settingsPaneBtn="support";
    makeIcon(this._supportNavBtn,"coffee");
    this._supportNavBtn.createSpan({text:"支持作者"});
    this._supportNavBtn.addEventListener("click",()=>this.setActivePane("support"));

    const railFooter = rail.createDiv("bm-sc-rail-footer");
    this._modeFooterEl = railFooter.createSpan({ text: "" });
    railFooter.createSpan({ text: `v${manifest.version || "1.1.2"}` });

    // Right Stage
    this._stageEl = body.createDiv("bm-sc-stage");
    this._vaultPaneEl = this._stageEl.createDiv("bm-sc-desktop-pane");
    if (this._windowNavBtn) {
      this._windowPaneEl = this._stageEl.createDiv("bm-sc-desktop-pane");
      renderWindowPreferences(this._windowPaneEl, this.controller);
    }
    this._supportPaneEl = this._stageEl.createDiv("bm-sc-desktop-pane");
    this._supportPaneEl.hidden = true;
    this._updatesPaneEl = this._stageEl.createDiv("bm-sc-desktop-pane");
    this._pluginPaneEl = this._stageEl.createDiv("vertical-tab-content bm-desktop-settings-host");
    this._pluginPaneEl.addEventListener("bm-sc-task-changed",()=>{
      this._activeChapterTitle = "";
      this._stageEl.scrollTop = 0;
      this._updateNavActiveClasses();
    });

    this._renderVaultPane();
    this._renderUpdatesPane();

    if (tab) {
      this._savedContainer = tab.containerEl;
      tab.containerEl = this._pluginPaneEl;
      this._origTabDisplay = tab.display.bind(tab);
      const self = this;
      tab.display = function wrappedSettingsDisplay(displayOpts) {
        const res = self._origTabDisplay(displayOpts);
        self._refreshChaptersFromPluginPane();
        self._refreshModeFooter();
        self.syncThemeAttrs();
        self._syncStageScrollPadding();
        return res;
      };
      tab._savedFocusSectionKey = "all";
      tab._savedFocusIntentKey = "all";
      tab.display();
    } else {
      this._pluginPaneEl.createDiv({ text: "设置面板尚未初始化。" });
    }

    const hasPendingFocus = Boolean(
      tab &&
        (String(tab._savedFocusTargetAnchor || "").trim() ||
          String(tab._savedSpotlightQuery || "").trim() ||
          String(this.plugin?._pendingSettingAnchorId || "").trim())
    );
    if (hasPendingFocus) {
      this.setActivePane("plugin");
      this._syncStageScrollPadding();
      this._scheduleFocusAnchorGuard();
    } else if (this.initialPane === "credits") {
      this._jumpToChapter("上游开源项目与灵感致谢");
    } else if (this.initialPane === "help") {
      this._jumpToChapter("帮助与交流反馈");
    } else {
      this.setActivePane(this.initialPane);
      this._syncStageScrollPadding();
    }

    // Watch live theme changes while Settings is open
    this._lastAppearanceKey = this._computeAppearanceKey();
    this._appearanceWatchTimer = setInterval(() => {
      if (!this._isOpen) return;
      const curKey = this._computeAppearanceKey();
      if (curKey !== this._lastAppearanceKey) {
        this._lastAppearanceKey = curKey;
        this.syncThemeAttrs();
        if (this.controller && typeof this.controller.syncShellAppearance === "function") {
          this.controller.syncShellAppearance();
        }
        if (this.activePane === "vault") {
          this._renderVaultPane();
        }
      }
    }, 220);
  }

  _computeAppearanceKey() {
    const ap = v07Adapters.getAppearance(this.plugin);
    return `${ap.theme}|${ap.motionLevel}|${ap.celFx}|${this.controller?.themeMode || "system"}`;
  }

  syncThemeAttrs() {
    if (!this.modalEl) return;
    const ap = v07Adapters.getAppearance(this.plugin);
    this.modalEl.classList.add("bm7-root");
    this.modalEl.setAttribute("data-bm7-theme", ap.theme || "follow");
    this.modalEl.setAttribute("data-bm7-motion", ap.motion ? "on" : "off");
    this.modalEl.setAttribute("data-bm7-motion-tier", ap.motionLevel || "off");
    this.modalEl.setAttribute("data-bm8-cel-fx", ap.celFx || "prism");
  }

  setActivePane(paneId) {
    const normalized = paneId === "support" ? "support" : paneId === "window" && this._windowPaneEl ? "window" : paneId === "vault" || paneId === "desktop" ? "vault" : paneId === "updates" ? "updates" : "plugin";
    this.activePane = normalized;
    if(this._supportPaneEl){
      this._supportPaneEl.hidden=normalized!=="support";
      this._supportNavBtn.classList.toggle("is-active",normalized==="support");
      if(normalized==="support"){
        require("../author-support").renderSupport(this._supportPaneEl,url=>this.controller.bridge.openExternal(url));
        this._stageEl.scrollTop=0;
      }
    }
    if (this._windowPaneEl) this._windowPaneEl.hidden = normalized !== "window";
    if (this._vaultPaneEl) this._vaultPaneEl.hidden = this.activePane !== "vault";
    if (this._updatesPaneEl) this._updatesPaneEl.hidden = this.activePane !== "updates";
    if (this._pluginPaneEl) this._pluginPaneEl.hidden = this.activePane !== "plugin";

    if (this.activePane !== "plugin") {
      this._activeChapterTitle = "";
    }
    this._updateNavActiveClasses();

    if (this.activePane === "window") {
      if (this._stageEl) this._stageEl.scrollTop = 0;
    } else if (this.activePane === "vault") {
      this._renderVaultPane();
      if (this._stageEl) this._stageEl.scrollTop = 0;
    } else if (this.activePane === "updates") {
      this._renderUpdatesPane();
      if (this._stageEl) this._stageEl.scrollTop = 0;
    }
  }

  _refreshModeFooter() {
    if (!this._modeFooterEl) return;
    const isPro = this.plugin?.settings?.mode === "professional";
    this._modeFooterEl.textContent = isPro ? "专业模式" : "快速开始模式";
  }

  _refreshChaptersFromPluginPane() {
    if (!this._chapterListEl || !this._pluginPaneEl) return;
    this._chapterListEl.empty();

    const headings = Array.from(this._pluginPaneEl.querySelectorAll("h3"));
    this._chapters = headings
      .map((el) => ({
        title: String(el.textContent || "").trim(),
        el
      }))
      .filter((c) => c.title);

    // 仅将功能与外观类章节挂在「功能与外观」下；帮助反馈与上游致谢已归入下方「工具、更新与关于」
    const featureChapters = this._chapters.filter((c) => !ABOUT_CHAPTER_TITLES.has(c.title));
    featureChapters.forEach((chap) => {
      const btn = this._chapterListEl.createEl("button", {
        type: "button",
        cls: "bm-sc-chapter-btn",
        text: chap.title
      });
      btn.dataset.chapterTitle = chap.title;
      btn.addEventListener("click", () => this._jumpToChapter(chap.title));
    });
    this._updateNavActiveClasses();
  }

  _updateNavActiveClasses() {
    if (this._windowNavBtn) this._windowNavBtn.classList.toggle("is-active", this.activePane === "window");
    if (this._vaultNavBtn) this._vaultNavBtn.classList.toggle("is-active", this.activePane === "vault");
    if (this._updatesNavBtn) this._updatesNavBtn.classList.toggle("is-active", this.activePane === "updates");
    if (this._helpNavBtn) {
      this._helpNavBtn.classList.toggle(
        "is-active",
        this.activePane === "plugin" && this._activeChapterTitle === "帮助与交流反馈"
      );
    }
    if (this._creditsNavBtn) {
      this._creditsNavBtn.classList.toggle(
        "is-active",
        this.activePane === "plugin" && this._activeChapterTitle === "上游开源项目与灵感致谢"
      );
    }
    if (this._pluginNavBtn) {
      this._pluginNavBtn.classList.toggle(
        "is-active",
        this.activePane === "plugin" && !this._activeChapterTitle
      );
    }
    if (this._chapterListEl) {
      this._chapterListEl.querySelectorAll(".bm-sc-chapter-btn").forEach((btn) => {
        const match = this.activePane === "plugin" && btn.dataset.chapterTitle === this._activeChapterTitle;
        btn.classList.toggle("is-active", match);
      });
    }
  }

  _syncStageScrollPadding() {
    if (!this._stageEl || !this._pluginPaneEl) return;
    const hud = this._pluginPaneEl.querySelector?.(".bgm-settings-top-hud-mount");
    const applyHeight = () => {
      if (!this._stageEl) return;
      const h = hud && typeof hud.getBoundingClientRect === "function" ? hud.getBoundingClientRect().height : 0;
      const pad = Math.max(40, Math.ceil(h + 14));
      if (this._stageEl.style) {
        this._stageEl.style.scrollPaddingTop = `${pad}px`;
      }
    };
    applyHeight();
    if (this._hudResizeObserver) {
      this._hudResizeObserver.disconnect();
      this._hudResizeObserver = null;
    }
    if (hud && typeof ResizeObserver === "function") {
      this._hudResizeObserver = new ResizeObserver(() => applyHeight());
      this._hudResizeObserver.observe(hud);
    }
  }

  _scheduleFocusAnchorGuard() {
    if (this._focusGuardTimer) {
      clearTimeout(this._focusGuardTimer);
      this._focusGuardTimer = null;
    }
    if (this._focusGuardFollowupTimer) {
      clearTimeout(this._focusGuardFollowupTimer);
      this._focusGuardFollowupTimer = null;
    }
    const ensureVisibleBelowHud = (smooth = false) => {
      if (!this._isOpen || !this._stageEl || !this._pluginPaneEl || this.activePane !== "plugin") return;
      const hud = this._pluginPaneEl.querySelector?.(".bgm-settings-top-hud-mount");
      const focused =
        this._pluginPaneEl.querySelector?.(".is-bgm-focused-target") ||
        this._pluginPaneEl.querySelector?.("[data-bgm-setting-anchor]");
      if (!hud || !focused) return;
      if (typeof hud.getBoundingClientRect !== "function" || typeof focused.getBoundingClientRect !== "function") return;
      const hudRect = hud.getBoundingClientRect();
      const targetRect = focused.getBoundingClientRect();
      const stageRect = this._stageEl.getBoundingClientRect();
      if (hudRect.height > 0 && targetRect.top < hudRect.bottom + 8) {
        const nextTop = Math.max(
          0,
          this._stageEl.scrollTop + (targetRect.top - stageRect.top) - hudRect.height - 14
        );
        if (typeof this._stageEl.scrollTo === "function" && smooth) {
          this._stageEl.scrollTo({ top: nextTop, behavior: "smooth" });
        } else {
          this._stageEl.scrollTop = nextTop;
        }
      }
    };
    this._focusGuardTimer = setTimeout(() => ensureVisibleBelowHud(false), 210);
    this._focusGuardFollowupTimer = setTimeout(() => ensureVisibleBelowHud(false), 520);
  }

  _scrollStageToTarget(target) {
    if (!target) return;
    const stage = this._stageEl;
    const hud = this._pluginPaneEl?.querySelector?.(".bgm-settings-top-hud-mount");
    if (stage && typeof stage.getBoundingClientRect === "function" && typeof target.getBoundingClientRect === "function") {
      const stageRect = stage.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const hudRect = hud && typeof hud.getBoundingClientRect === "function" ? hud.getBoundingClientRect() : null;
      const hudHeight = hudRect && hudRect.height > 0 ? hudRect.height : 0;
      if (stageRect.height > 0) {
        const nextTop = Math.max(0, stage.scrollTop + (targetRect.top - stageRect.top) - hudHeight - 16);
        if (typeof stage.scrollTo === "function") {
          stage.scrollTo({ top: nextTop, behavior: "smooth" });
        } else {
          stage.scrollTop = nextTop;
        }
        return;
      }
    }
    if (typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  _mountSearch(topbar) {
    const doc = topbar.ownerDocument;
    const host = topbar.createDiv("bm-sc-search");
    makeIcon(host,"search");
    const input = host.createEl("input",{type:"search",placeholder:"搜索设置"});
    input.setAttribute("aria-label","搜索设置");
    input.setAttribute("autocomplete","off");
    input.setAttribute("role","combobox");
    input.setAttribute("aria-autocomplete","list");
    const list = host.createDiv("bm-sc-search-list");
    list.id = "bm-sc-choices-" + Date.now();
    list.setAttribute("role","listbox");
    input.setAttribute("aria-controls",list.id);
    let active = -1;
    const dismiss = () => {
      this.shouldCloseOnEscape = true;
      list.hidden = true;
      input.setAttribute("aria-expanded","false");
      input.removeAttribute("aria-activedescendant");
      active = -1;
    };
    dismiss();
    const choose = target => {
      input.value = "";
      dismiss();
      let row = target.el;
      if (target.pane) {
        this.setActivePane(target.pane);
        if (!row?.isConnected) row = this._stageEl.querySelector('.bm-sc-desktop-pane:not([hidden])');
      } else {
        this._jumpToChapter(target.chapter, true);
      }
      if (!row?.isConnected) return;
      const details = row.closest("details");
      if (details) details.open = true;
      this._scrollStageToTarget(row);
      if (row===this._pluginPaneEl.querySelector(".setting-item") && this.plugin?.settings?.mode==="lazy"){
        row.querySelector("select")?.focus({preventScroll:true});
      } else {
        row.setAttribute("tabindex","-1");
        row.focus({preventScroll:true});
      }
      row.classList.add("bm-sc-found");
      setTimeout(()=>row.classList.remove("bm-sc-found"),1800);
    };
    const highlight = i => {
      const choices = list.querySelectorAll('[role="option"]');
      if (!choices.length) return;
      active = (i+choices.length)%choices.length;
      choices.forEach((el,n)=>el.setAttribute("aria-selected",String(active===n)));
      const current = choices[active];
      input.setAttribute("aria-activedescendant",current.id);
      current.scrollIntoView({block:"nearest"});
    };
    const refresh = () => {
      const q = input.value.trim().toLowerCase();
      list.empty();
      dismiss();
      if (!q) return;
      const index = this.plugin?._settingTab?._desktopSettingsIndex;
      const hits = index ? index.search(q) : [];
      const add = (name, chapter, pane, el, aliases="") => {
        const text = (name+" "+chapter+" "+aliases).toLowerCase();
        if (name && q.split(/\s+/).every(t=>text.includes(t))) {
          hits.push({name,chapter,pane,el,score:name.toLowerCase().includes(q) ? 160 : 95});
        }
      };
      add("管理档案库","档案库","vault",this._vaultPaneEl,"切换库 最近访问 目录 仓库");
      add("支持作者","关于","support",this._supportPaneEl,"微信 支付宝 爱发电 赞助 神龛");
      add("检查更新","软件版本与更新","updates",this._updatesPaneEl,"自动下载 版本升级 忽略更新 启动检查");
      if(this._windowPaneEl) add("图标与托盘","窗口","window",this._windowPaneEl,"最小化 关闭到托盘 启动时最小化");
      for(const [pane,root] of [["window",this._windowPaneEl],["updates",this._updatesPaneEl]]) {
        root?.querySelectorAll(".bm-sc-pref-label").forEach(label=>{
          const row=label.closest(".bm-win-behavior,.bm-sc-pref-row");
          if (row) add(label.textContent.trim(),pane==="window"?"图标与托盘":"软件版本与更新",pane,row);
        });
      }
      if(!index){
        let title="";
        for(const el of this._pluginPaneEl.children){
          if(el.tagName==="H3") title=el.textContent.trim();
          if (el.classList.contains("setting-item")) add(el.querySelector(".setting-item-name")?.textContent.trim(),title,"",el);
        }
        if (hits.length===0 && this.plugin?.settings?.mode==="lazy") {
          const modeRow=this._pluginPaneEl.querySelector(".setting-item");
          if (modeRow) hits.push({name:"切换至专业模式可查找更多设置",chapter:"使用模式",el:modeRow,score:0});
        }
      }
      this.shouldCloseOnEscape = false;
      list.hidden=false;
      input.setAttribute("aria-expanded","true");
      if (!hits.length) {
        list.createDiv({cls:"bm-sc-missing",text:index?"没有匹配的设置，请换个关键词。":"快速开始里未找到，切到专业模式可查看全部设置。"});
        return;
      }
      hits.sort((a,b)=>b.score-a.score).forEach((hit,n)=>{
        const option=list.createDiv("bm-sc-search-row");
        option.id=list.id+"-"+n;
        option.setAttribute("role","option");
        option.createSpan({text:hit.name});
        option.createEl("small",{text:hit.chapter});
        option.addEventListener("mousedown",e=>e.preventDefault());
        option.addEventListener("click",()=>choose(hit));
      });
      highlight(0);
    };
    input.addEventListener("input",refresh);
    input.addEventListener("focus",refresh);
    input.addEventListener("keydown",ev=>{
      if (ev.isComposing || list.hidden) return;
      if (ev.key==="Escape") {input.value="";dismiss()}
      else if (ev.key==="ArrowDown") highlight(active+1);
      else if (ev.key==="ArrowUp") highlight(active-1);
      else if (ev.key==="Enter") list.querySelector('[aria-selected="true"]')?.click();
      else return;
      ev.preventDefault();ev.stopPropagation();
    });
    host.addEventListener("focusout",ev=>{if (!host.contains(ev.relatedTarget)) dismiss()});
    this.modalEl.addEventListener("keydown",ev=>{
      if ((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==="f") {
        ev.preventDefault();ev.stopPropagation();input.focus();input.select();
      }
    });
  }

  _jumpToChapter(title, fromSearch = false) {
    this._activeChapterTitle = title;
    this.setActivePane("plugin");
    const tab = this.plugin?._settingTab;
    if (tab?._desktopSettingsIndex) {
      tab._desktopSettingsIndex.selectChapter(title);
      this._stageEl.scrollTop = 0;
      this._updateNavActiveClasses();
      if (fromSearch) return;
    } else if (tab && (tab._savedFocusTargetAnchor || tab._savedSpotlightQuery || (tab._savedFocusSectionKey && tab._savedFocusSectionKey !== "all") || (tab._savedFocusIntentKey && tab._savedFocusIntentKey !== "all"))) {
      tab._savedFocusTargetAnchor = "";
      tab._savedSpotlightQuery = "";
      tab._savedFocusSectionKey = "all";
      tab._savedFocusIntentKey = "all";
      tab.display();
    }
    this._activeChapterTitle = title;
    this._updateNavActiveClasses();
    const target =
      this._chapters.find((c) => c.title === title)?.el ||
      Array.from(this._pluginPaneEl.querySelectorAll("h3")).find((h) => String(h.textContent || "").trim() === title);
    if (target) {
      this._scrollStageToTarget(target);
      target.classList.remove("bgm-section-pulse-highlight");
      void target.offsetWidth;
      target.classList.add("bgm-section-pulse-highlight");
    }
  }

  _renderVaultPane() {
    if (!this._vaultPaneEl) return;
    this._vaultPaneEl.empty();

    const ctrl = this.controller;
    const isSample = Boolean(ctrl?.isSampleMode);
    const vaultPath = String(ctrl?.activeVaultPath || "").trim();
    const coex = this.app?._dataStore?.getCoexistenceStatus?.() || {};
    const noteCount = this.app?.vault?.getMarkdownFiles?.()?.length || 0;
    const obsidianInstalled = Boolean(ctrl?.appInfo?.obsidianInstalled);

    // 1. 当前档案库状态卡
    const vaultSec = this._vaultPaneEl.createDiv();
    vaultSec.createEl("h3", { cls: "bm-sc-section-title", text: "当前档案库" });
    const vaultCard = vaultSec.createDiv("bm-sc-vault-card");

    const vHead = vaultCard.createDiv("bm-sc-vault-head");
    const vTitleWrap = vHead.createDiv();
    vTitleWrap.createDiv({
      cls: "bm-sc-vault-name",
      text: isSample ? "内置示例典藏馆（未绑定目录）" : path.basename(vaultPath) || vaultPath || "未选择目录"
    });
    vTitleWrap.createDiv({
      cls: "bm-sc-pref-desc",
      text: isSample
        ? "当前正在体验 3 部内置示例作品，所有改动仅保留在本次会话中。"
        : `当前已索引 ${noteCount} 篇本地笔记。`
    });

    let statusText = "本地独立档案库";
    let statusOk = true;
    if (isSample) {
      statusText = "示例浏览中";
      statusOk = false;
    } else if (ctrl?.recentConflictMerge) {
      statusText = "已安全合并外部修改";
    } else if (coex.obsidianRecentlyActive) {
      statusText = "与 Obsidian 同步中";
    } else if (coex.hasObsidianWorkspace) {
      statusText = "Obsidian 互通库";
    }
    vHead.createSpan({
      cls: `bm-sc-vault-status ${statusOk ? "is-ok" : ""}`.trim(),
      text: statusText
    });

    if (!isSample && vaultPath) {
      vaultCard.createDiv({ cls: "bm-sc-path-box", text: vaultPath });
    }

    const btnRow = vaultCard.createDiv("bm-sc-btn-row");

    if (!isSample && vaultPath) {
      const openDirBtn = btnRow.createEl("button", { type: "button", cls: "mod-cta" });
      makeIcon(openDirBtn, "folder-open");
      openDirBtn.createSpan({ text: "在资源管理器中打开" });
      openDirBtn.addEventListener("click", () => {
        if (ctrl?.bridge?.openPath) {
          ctrl.bridge.openPath(vaultPath);
        } else {
          ctrl?.bridge?.showItemInFolder?.(vaultPath);
        }
      });

      if (obsidianInstalled && ctrl?.bridge?.openInObsidian) {
        const obsBtn = btnRow.createEl("button", { type: "button" });
        makeIcon(obsBtn, "external-link");
        obsBtn.createSpan({ text: "在 Obsidian 中打开" });
        obsBtn.addEventListener("click", async () => {
          const ok = await ctrl.bridge.openInObsidian({ vaultPath });
          if (!ok) new Notice("未能唤起 Obsidian，请确认该目录已加入 Obsidian 仓库列表。");
        });
      }
    }

    const switchVaultBtn = btnRow.createEl("button", { type: "button" });
    makeIcon(switchVaultBtn, "folder");
    switchVaultBtn.createSpan({ text: isSample ? "绑定本地目录" : "切换其他档案库" });
    switchVaultBtn.addEventListener("click", async () => {
      const picked = await ctrl?.bridge?.pickFolder?.({ title: "选择已有番剧档案目录" });
      if (picked && fs.existsSync(picked)) {
        this.close();
        await ctrl.mountVault(picked, { persistRecent: true });
      }
    });

    const newVaultBtn = btnRow.createEl("button", { type: "button" });
    makeIcon(newVaultBtn, "plus");
    newVaultBtn.createSpan({ text: "新建空白档案库" });
    newVaultBtn.addEventListener("click", async () => {
      const picked = await ctrl?.bridge?.pickFolder?.({ title: "选择用于新建私人档案库的文件夹" });
      if (picked) {
        this.close();
        await ctrl.createAndMountNewVault(picked);
      }
    });

    const foyerBtn = btnRow.createEl("button", { type: "button" });
    makeIcon(foyerBtn, "compass");
    foyerBtn.createSpan({ text: "返回开馆引导页" });
    foyerBtn.addEventListener("click", () => {
      this.close();
      ctrl?.showOnboarding?.({ canReturn: false });
    });

    // 2. 最近使用的档案库
    const recentSec = this._vaultPaneEl.createDiv();
    recentSec.createEl("h3", { cls: "bm-sc-section-title", text: "最近访问的档案库" });
    const recents = Array.isArray(ctrl?.appConfig?.recentVaults)
      ? ctrl.appConfig.recentVaults.filter((p) => p && fs.existsSync(p))
      : [];

    if (recents.length === 0) {
      recentSec.createDiv({
        cls: "bm-sc-pref-desc",
        text: "打开或新建过本地档案库后，最近列表会保存在这里，方便快速切换。"
      });
    } else {
      const list = recentSec.createDiv("bm-sc-recent-list");
      recents.slice(0, 6).forEach((dir) => {
        const isCurrent = !isSample && vaultPath && path.resolve(dir) === path.resolve(vaultPath);
        const item = list.createDiv("bm-sc-recent-item");
        const meta = item.createDiv("bm-sc-recent-meta");
        const titleRow = meta.createDiv("bm-sc-recent-title");
        titleRow.createSpan({ text: path.basename(dir) || dir });
        if (isCurrent) {
          titleRow.createSpan({ cls: "bm-sc-vault-status is-ok", text: "当前" });
        }
        meta.createDiv({ cls: "bm-sc-recent-sub", text: dir });

        const rowActs = item.createDiv({ attr: { style: "display:inline-flex;gap:6px;flex-shrink:0;" } });
        if (!isCurrent) {
          const openBtn = rowActs.createEl("button", { type: "button", cls: "mod-cta", text: "打开" });
          openBtn.addEventListener("click", async () => {
            this.close();
            await ctrl.mountVault(dir, { persistRecent: true });
          });
        }
        const rmBtn = rowActs.createEl("button", { type: "button", text: "移除" });
        rmBtn.addEventListener("click", async () => {
          await ctrl?.removeRecentVault?.(dir);
          this._renderVaultPane();
        });
      });
    }
  }

  _renderUpdatesPane() {
    if (!this._updatesPaneEl) return;
    this._updatesPaneEl.empty();

    const ctrl = this.controller;
    const updSec = this._updatesPaneEl.createDiv();
    updSec.createEl("h3", { cls: "bm-sc-section-title", text: "软件版本与一键更新" });
    const updCard = updSec.createDiv("bm-sc-pref-card bm-sc-update-card");

    const curVer = String(ctrl?.appInfo?.version || this.plugin?.manifest?.version || "1.1.2");
    const updTop = updCard.createDiv("bm-sc-pref-row");
    const updBrand = updTop.createDiv("bm-sc-update-brand");
    const updIconUrl =
      ctrl?.bridge?.getBundledAssetUrl?.(ctrl.appConfig?.windowIcon === "tv-2" ? "window-icons/tv-2.png" : "window-icons/tv-1.png") ||
      ctrl?.bridge?.getBundledAssetUrl?.("app-icon.svg") ||
      ctrl?.bridge?.getBundledAssetUrl?.("app-icon-256.png");
    if (updIconUrl) {
      const updIconImg = updBrand.createEl("img", {
        cls: "bm-sc-update-icon",
        attr: { src: updIconUrl, alt: "", draggable: "false" }
      });
      updIconImg.onerror = () => updIconImg.remove();
    }
    const updInfo = updBrand.createDiv("bm-sc-pref-info");
    const kind=curVer.includes("-beta.")?"测试版":"正式版";
    updInfo.createDiv({cls:"bm-sc-pref-label",text:"洛琪米 Roxymi   "+curVer+" · "+kind});
    updInfo.createDiv({cls:"bm-sc-pref-desc",text:"下载完成后会在右上角提示。只有点击「重启并更新」才会安装。"});
    const check=updTop.createEl("button",{type:"button",text:"检查更新"});
    check.onclick=()=>ctrl.checkUpdates();
    const view=updCard.createDiv("bm-sc-upd-status");
    view.setAttribute("aria-live","polite");
    const progress=updCard.createDiv("bm-sc-upd-progress");
    const fill=progress.createDiv("bm-sc-upd-progress-fill");
    const notes=updCard.createDiv("bm-sc-upd-notes");
    const buttons=updCard.createDiv("bm-sc-btn-row");
    const pref=updSec.createDiv("bm-sc-pref-card");
    const row=pref.createDiv("bm-sc-pref-row");
    const info=row.createDiv("bm-sc-pref-info");
    info.createDiv({cls:"bm-sc-pref-label",text:"启动时检查更新"});
    info.createDiv({cls:"bm-sc-pref-desc",text:"选择「关闭」会忽略后续更新，可随时在这里重新开启。"});
    const select=row.createEl("select");
    select.setAttribute("aria-label","启动时检查更新");
    for(const [value,text] of [["auto","自动下载"],["notify","仅提醒"],["off","关闭"]]){
      select.createEl("option",{value,text}).value=value
    }
    const set=async patch=>{
      try{await ctrl.updatePreference(patch)}
      catch(e){ctrl._updateView({tone:"err",message:"设置保存失败。"+e.message})}
    };
    select.onchange=()=>set({updateMode:select.value,ignoreVersion:""});
    const render=()=>{
      const res=ctrl.updateCheckResult, busy=!!ctrl.updateBusy, v=ctrl.updateView||{};
      const mode=ctrl.appConfig?.updateMode||"auto";
      check.disabled=busy;select.disabled=busy;select.value=mode;
      view.empty();buttons.empty();notes.empty();
      const msg=v.message||(mode==="off"?"自动检查已关闭。":ctrl.appConfig?.ignoreVersion?"已忽略 v"+ctrl.appConfig.ignoreVersion:"");
      if(msg)view.createSpan({cls:"bm-sc-upd-msg"+(v.tone?" is-"+v.tone:""),text:msg});
      progress.hidden=!v.percent;fill.style.width=(v.percent||0)+"%";
      notes.hidden=!res?.hasUpdate||!res.body;
      if(!notes.hidden)notes.createDiv({cls:"bm-sc-upd-notes-body",text:String(res.body).slice(0,900)});
      const button=(text,fn,primary=false)=>{
        const b=buttons.createEl("button",{text,type:"button",cls:primary?"mod-cta":""});
        b.disabled=busy;b.onclick=fn
      };
      if(res?.hasUpdate){
        if(res.canSelfUpdate)button(res.ready?"重启并更新":"下载更新",()=>ctrl.runUpdate(),true);
        button("忽略此版本",()=>set({ignoreVersion:res.version}));
        if(mode!=="off")button("忽略后续更新",()=>set({updateMode:"off",ignoreVersion:""}))
      }
      button("GitHub 发布页 ↗",()=>ctrl.bridge.openExternal(res?.htmlUrl||"https://github.com/Curelove/Roxymi/releases"))
    };
    this._onUpdate=ctrl.renderUpdatePanel=render;
    render();
  }

  onClose() {
    if(this.controller?.renderUpdatePanel===this._onUpdate)this.controller.renderUpdatePanel=null;
    if (this._hudResizeObserver) {
      this._hudResizeObserver.disconnect();
      this._hudResizeObserver = null;
    }
    if (this._focusGuardTimer) {
      clearTimeout(this._focusGuardTimer);
      this._focusGuardTimer = null;
    }
    if (this._focusGuardFollowupTimer) {
      clearTimeout(this._focusGuardFollowupTimer);
      this._focusGuardFollowupTimer = null;
    }
    if (this._appearanceWatchTimer) {
      clearInterval(this._appearanceWatchTimer);
      this._appearanceWatchTimer = null;
    }
    const tab = this.plugin?._settingTab;
    if (tab) {
      tab._desktopSettingsIndex = null;
      tab._savedFocusSectionKey = "all";
      tab._savedFocusIntentKey = "all";
      if (this._origTabDisplay) {
        tab.display = this._origTabDisplay;
        this._origTabDisplay = null;
      }
      try {
        tab.hide();
      } catch (_) {}
      if (this._savedContainer) {
        tab.containerEl = this._savedContainer;
        this._savedContainer = null;
      }
    }
    this.contentEl.empty();
  }
}

module.exports = {
  SettingsCenterModal
};
