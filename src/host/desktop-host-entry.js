"use strict";

const fs = require("fs");
const path = require("path");
const { Menu, Notice, setIcon, installDomShims, syncOverlayThemeAttrs } = require("./obsidian-shim.js");
const { createStandaloneApp } = require("./fs-vault.js");
const { NoteViewerDrawer } = require("./note-viewer-drawer.js");
const { injectHostStyles } = require("./desktop-shell-styles.js");
const { renderOnboardingFoyer } = require("./onboarding-foyer.js");
const { SettingsCenterModal } = require("./settings-center-modal.js");
const { DesktopCommandPaletteModal } = require("./command-palette-modal.js");
const BangumiManagerPlugin = require("../main.js");
const v07Adapters = require("../v07-adapters.js");
const localMediaIndexService = require("../local-media-index-service.js");
const { setSamplePreviewActive } = require("../onboarding-sample-service.js");
const manifest = require("../../manifest.json");

function createInlineSvg(parentEl, bodyMarkup, viewBox = "0 0 24 24", size = 14) {
  const doc = parentEl.ownerDocument || document;
  const tpl = doc.createElement("template");
  tpl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${bodyMarkup}</svg>`;
  const node = tpl.content?.firstElementChild;
  if (node) parentEl.appendChild(node);
  return node;
}

class StandaloneDesktopController {
  constructor() {
    this.bridge = globalThis.__BANGUMI_STANDALONE_BRIDGE__ || null;
    this.appInfo = null;
    this.appConfig = { lastVaultPath: "", recentVaults: [], themeMode: "system" };
    this.themeMode = "system";
    this.windowState = { isMaximized: false, isFullScreen: false, isFocused: true };
    this.app = null;
    this.plugin = null;
    this.noteDrawer = null;
    this.activeSettingsModal = null;
    this.activeVaultPath = "";
    this.isSampleMode = false;
    this.recentConflictMerge = false;
    this._externalRefreshTimer = null;
    this._previousSession = null;
    this._mediaQuery = null;
    this._stageObserver = null;
    this._unsubWindowState = null;

    this.rootEl = null;
    this.topbarEl = null;
    this.stageHostEl = null;
  }

  async init() {
    installDomShims(globalThis);
    injectHostStyles();

    this.rootEl = document.getElementById("bm-desktop-root") || document.body.createDiv({ attr: { id: "bm-desktop-root" } });
    this.rootEl.empty();
    this.rootEl.className = "bm-desktop-shell bm7-root";

    if (this.bridge && typeof this.bridge.getAppInfo === "function") {
      this.appInfo = await this.bridge.getAppInfo();
      if (this.appInfo?.config) {
        this.appConfig = Object.assign({ lastVaultPath: "", recentVaults: [], themeMode: "system" }, this.appInfo.config);
      }
    }
    if (this.bridge && typeof this.bridge.getWindowState === "function") {
      this.windowState = Object.assign(this.windowState, await this.bridge.getWindowState().catch(() => ({})));
    }
    if (this.bridge && typeof this.bridge.onWindowStateChange === "function") {
      this._unsubWindowState = this.bridge.onWindowStateChange((nextState) => {
        if (!nextState) return;
        this.windowState = Object.assign({}, this.windowState, nextState);
        this.renderTitlebar();
      });
    }

    this.themeMode = this.appConfig.themeMode || "system";
    this.applySystemTheme();
    this._bindSystemThemeListener();
    this._bindWindowResize();
    this._bindGlobalShortcuts();
    this._unsubTray = this.bridge?.onTraySearch?.(() => {
      if (!this.activeCommandPalette?._isOpen) this.openCommandPalette();
    });
    this._bindBeforeQuit();

    this.topbarEl = this.rootEl.createDiv("bm-desktop-titlebar");
    this.stageHostEl = this.rootEl.createDiv("bm-desktop-stage-host");
    this._installStageObserver();

    const forceOnboarding = Boolean(this.appInfo?.forceOnboarding);
    const cliVault = String(this.appInfo?.initialVaultPath || "").trim();
    const savedVault = String(this.appConfig?.lastVaultPath || "").trim();
    const candidateVault = cliVault || savedVault;

    if (!forceOnboarding && candidateVault && fs.existsSync(candidateVault)) {
      await this.mountVault(candidateVault, { persistRecent: !cliVault });
    } else {
      await this.showOnboarding({ canReturn: false });
    }

    try { require("./desktop-opening").playOpening(this.rootEl,this); } catch (_) { this.rootEl.querySelector(".rx-opening")?.remove(); }
    globalThis.__BM_DESKTOP_CTRL__ = this;
    this._scheduleBackgroundUpdateCheck();
  }

  _scheduleBackgroundUpdateCheck() {
    if(!this.bridge?.updaterCheck)return;
    this.bridge.onUpdaterProgress?.(p=>this._updateView(p));
    if(!this.appInfo?.testInactive)setTimeout(()=>this.checkUpdates(true),6000);
  }

  _updateView(view) {
    this.updateView=view;
    this.renderUpdatePanel?.();
  }

  async updatePreference(patch) {
    const cfg=await this.bridge.updateAppConfig(patch);
    this.appConfig=Object.assign({},this.appConfig,cfg);
    if(cfg.updateMode==="off"||cfg.ignoreVersion===this.updateCheckResult?.version)this.updateCheckResult=null;
    this.renderTitlebar();
    this._updateView({message:cfg.updateMode==="off"?"已暂停自动检查，仍可手动检查。":
      cfg.ignoreVersion?"已忽略 v"+cfg.ignoreVersion+"，手动检查可再次查看。":"自动检查已开启。"});
  }

  async checkUpdates(automatic=false) {
    if(this.updateBusy||automatic&&(this.appConfig.updateMode==="off"||this.updateCheckResult?.ready))return;
    this.updateBusy=true;
    this._updateView({message:"正在检查 GitHub 发布记录…"});
    try{
      const res=await this.bridge.updaterCheck();
      if(automatic&&(this.appConfig.updateMode==="off"||this.appConfig.ignoreVersion===res.version)){
        this.updateCheckResult=null;
        this._updateView({message:this.appConfig.updateMode==="off"?"自动检查已关闭。":"已忽略 v"+res.version});
        return
      }
      this.updateCheckResult=res;
      this._updateView({message:res.hasUpdate ? (res.ready?"更新包已就绪。":res.canSelfUpdate?"发现 v"+res.version:"请从 GitHub 获取新版本。"):
        res.isAhead?"当前版本高于线上版本，无需更新。":"当前已是最新版本。"});
      if(res.hasUpdate&&!res.ready&&res.canSelfUpdate&&(!automatic||this.appConfig.updateMode!=="notify"))await this._fetchUpdate(res)
    }catch(e){this._updateView({tone:"err",message:"更新未完成。"+e.message})}
    finally{this.updateBusy=false;this.renderTitlebar();this.renderUpdatePanel?.()}
  }

  async _fetchUpdate(release) {
    this._updateView({message:"正在准备更新包…",percent:2});
    const res=await this.bridge.updaterDownload(release.version);
    if(!res?.ready||res.version!==release.version)throw Error("请重新检查版本。");
    release.ready=true;
    this._updateView({message:"下载和校验已完成。可以继续使用，准备好后再重启。"})
  }

  async runUpdate() {
    const res=this.updateCheckResult;
    if(this.updateBusy||!res?.hasUpdate||!res.canSelfUpdate)return;
    this.updateBusy=true;
    try{
      if(!res.ready)await this._fetchUpdate(res);
      else {
        this._updateView({message:"正在保存工作并准备重启…"});
        await this.bridge.updaterInstall(res.version);
        return
      }
    }catch(e){
      res.ready=false;
      this._updateView({tone:"err",message:"更新未完成。"+e.message})
    }
    this.updateBusy=false;
    this.renderTitlebar();this.renderUpdatePanel?.()
  }

  getVaultDisplayName() {
    if (this.isSampleMode) return "示例典藏馆";
    if (this.activeVaultPath) return path.basename(this.activeVaultPath) || this.activeVaultPath;
    return "开馆大厅";
  }

  _isSystemDark() {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return Boolean(window.matchMedia("(prefers-color-scheme: dark)").matches);
    }
    return false;
  }

  applySystemTheme() {
    if (typeof document === "undefined" || !document.body) return;
    const isDark =
      this.themeMode === "dark" ? true : this.themeMode === "light" ? false : this._isSystemDark();
    document.body.classList.toggle("theme-dark", isDark);
    document.body.classList.toggle("theme-light", !isDark);
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
    if (this.app?.workspace) {
      this.app.workspace.trigger("css-change");
    }
    this.syncShellAppearance();
  }

  async setThemeMode(mode) {
    const valid = ["system", "light", "dark"];
    this.themeMode = valid.includes(mode) ? mode : "system";
    this.applySystemTheme();
    this.renderTitlebar();
    if (this.bridge && typeof this.bridge.updateAppConfig === "function") {
      const updated = await this.bridge.updateAppConfig({ themeMode: this.themeMode }).catch(() => null);
      if (updated) this.appConfig = Object.assign({}, this.appConfig, updated);
    }
  }

  syncShellAppearance() {
    if (!this.rootEl) return;
    const deskRoot = this.stageHostEl?.querySelector?.(".curator-desk-root");
    this.rootEl.classList.toggle("is-3d-immersive", !!this.room);
    this.rootEl.classList.toggle("is-onboarding", !this.plugin && !this.isSampleMode);

    let theme = "follow";
    let motion = "off";
    let tier = "off";
    let celFx = "prism";

    if (deskRoot) {
      theme = deskRoot.getAttribute("data-bm7-theme") || "follow";
      motion = deskRoot.getAttribute("data-bm7-motion") || "off";
      tier = deskRoot.getAttribute("data-bm7-motion-tier") || "off";
      celFx = deskRoot.getAttribute("data-bm8-cel-fx") || "prism";
    } else if (this.plugin) {
      const ap = v07Adapters.getAppearance(this.plugin);
      theme = ap.theme || "follow";
      motion = ap.motion ? "on" : "off";
      tier = ap.motionLevel || "off";
      celFx = ap.celFx || "prism";
    }

    this.rootEl.setAttribute("data-bm7-theme", theme);
    this.rootEl.setAttribute("data-bm7-motion", motion);
    this.rootEl.setAttribute("data-bm7-motion-tier", tier);
    this.rootEl.setAttribute("data-bm8-cel-fx", celFx);

    if (this.noteDrawer && this.noteDrawer.isOpen()) {
      this.noteDrawer.syncThemeAttrs();
    }
    if (this.activeSettingsModal && this.activeSettingsModal._isOpen) {
      this.activeSettingsModal.syncThemeAttrs();
    }
    if (typeof document !== "undefined") {
      document.querySelectorAll(".modal-container > .modal.bm7-root, .menu.bm-standalone-menu, .notice-container > .notice").forEach((el) => {
        syncOverlayThemeAttrs(el, document);
      });
    }
  }

  _installStageObserver() {
    if (typeof MutationObserver !== "function" || !this.stageHostEl) return;
    if (this._stageObserver) {
      this._stageObserver.disconnect();
    }
    this._stageObserver = new MutationObserver(() => {
      this.syncShellAppearance();
    });
    this._stageObserver.observe(this.stageHostEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-bm7-theme", "data-bm7-motion", "data-bm7-motion-tier", "data-bm8-cel-fx", "data-atmosphere"]
    });
  }

  _bindSystemThemeListener() {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    this._mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (this.themeMode === "system") {
        this.applySystemTheme();
        this.renderTitlebar();
      }
    };
    if (typeof this._mediaQuery.addEventListener === "function") {
      this._mediaQuery.addEventListener("change", onChange);
    }
  }

  _bindWindowResize() {
    if (typeof window === "undefined") return;
    window.addEventListener("resize", () => {
      if (!this.app?.workspace) return;
      const leaves = this.app.workspace.getLeavesOfType("bangumi-score-dashboard-view");
      leaves.forEach((leaf) => {
        if (leaf.view && typeof leaf.view.onResize === "function") {
          leaf.view.onResize();
        }
      });
    });
  }

  _bindGlobalShortcuts() {
    if (typeof window === "undefined") return;
    window.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && String(ev.key || "").toLowerCase() === "k") {
        if (!this.plugin || !this.app) return;
        ev.preventDefault();
        this.openCommandPalette();
      }
    });
  }

  openCommandPalette() {
    if (!this.plugin || !this.app) return;
    if (this.activeCommandPalette && this.activeCommandPalette._isOpen) {
      this.activeCommandPalette.close();
      return;
    }
    const modal = new DesktopCommandPaletteModal(this.app, this.plugin, this);
    this.activeCommandPalette = modal;
    const origClose = modal.onClose.bind(modal);
    modal.onClose = () => {
      origClose();
      if (this.activeCommandPalette === modal) {
        this.activeCommandPalette = null;
      }
    };
    modal.open();
  }

  _bindBeforeQuit() {
    if (this.bridge && typeof this.bridge.onHostBeforeQuit === "function") {
      this.bridge.onHostBeforeQuit(async () => {
        this._unsubTray?.();
        if (this._unsubWindowState) {
          this._unsubWindowState();
          this._unsubWindowState = null;
        }
        await this.teardownActiveSession();
        if (typeof this.bridge.notifyQuitReady === "function") {
          this.bridge.notifyQuitReady();
        }
      });
    }
    if (typeof window !== "undefined") {
      window.addEventListener("beforeunload", () => {
        if (this.app && typeof this.app.dispose === "function") {
          this.app.dispose();
        }
      });
    }
  }

  async teardownActiveSession() {
    this.room?.close();
    if (this._externalRefreshTimer) {
      clearTimeout(this._externalRefreshTimer);
      this._externalRefreshTimer = null;
    }
    if (this.activeSettingsModal) {
      try {
        this.activeSettingsModal.close();
      } catch (_) {}
      this.activeSettingsModal = null;
    }
    if (this.noteDrawer) {
      try {
        this.noteDrawer.close({ force: true });
      } catch (_) {}
      this.noteDrawer = null;
    }
    if (this.app?.workspace) {
      await this.app.workspace.closeAllLeaves().catch(() => {});
    }
    if (this.plugin) {
      try {
        this.plugin.unload();
      } catch (_) {
        try {
          this.plugin.onunload();
        } catch (_2) {}
      }
      this.plugin = null;
    }
    if (this.app) {
      try {
        this.app.dispose();
      } catch (_) {}
      this.app = null;
    }
    if (this.stageHostEl) {
      this.stageHostEl.empty();
    }
  }

  _openVaultQuickMenu(anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    const menu = new Menu();

    const recents = Array.isArray(this.appConfig?.recentVaults)
      ? this.appConfig.recentVaults.filter((p) => p && fs.existsSync(p))
      : [];

    recents.slice(0, 4).forEach((dir) => {
      const isCur = !this.isSampleMode && this.activeVaultPath && path.resolve(dir) === path.resolve(this.activeVaultPath);
      menu.addItem((mi) => {
        mi.setTitle(path.basename(dir) || dir)
          .setIcon("folder")
          .setChecked(isCur)
          .onClick(async () => {
            if (!isCur) await this.mountVault(dir, { persistRecent: true });
          });
      });
    });

    if (recents.length > 0) menu.addSeparator();

    menu.addItem((mi) => {
      mi.setTitle("选择其他档案库…")
        .setIcon("folder-open")
        .onClick(async () => {
          const picked = await this.bridge?.pickFolder?.({ title: "选择已有番剧档案文件夹" });
          if (picked && fs.existsSync(picked)) {
            await this.mountVault(picked, { persistRecent: true });
          }
        });
    });

    menu.addItem((mi) => {
      mi.setTitle("新建私人档案库…")
        .setIcon("plus")
        .onClick(async () => {
          const picked = await this.bridge?.pickFolder?.({ title: "选择用于新建档案库的文件夹" });
          if (picked) {
            await this.createAndMountNewVault(picked);
          }
        });
    });

    if (!this.isSampleMode && this.activeVaultPath) {
      menu.addItem((mi) => {
        mi.setTitle("在资源管理器中打开")
          .setIcon("external-link")
          .onClick(() => {
            if (this.bridge?.openPath) this.bridge.openPath(this.activeVaultPath);
            else this.bridge?.showItemInFolder?.(this.activeVaultPath);
          });
      });
    }

    if (this.plugin) {
      menu.addItem((mi) => {
        mi.setTitle("档案库与窗口设置")
          .setIcon("sliders")
          .onClick(() => this.openSettingsModal({ pane: "desktop" }));
      });
    }

    menu.addSeparator();
    menu.addItem((mi) => {
      mi.setTitle("返回开馆引导页")
        .setIcon("compass")
        .onClick(() => this.showOnboarding({ preservePrevious: true }));
    });

    menu.showAtPosition({ x: rect.left, y: rect.bottom + 6 });
  }

  openReadingRoom() {
    if (this.room) return;
    if (!this.plugin || this.plugin.unloaded) {
      new Notice("请先打开档案库，或进入示例典藏馆。");
      return;
    }
    this.room = this.plugin.openReadingRoom(() => {
      this.room = null;
      this.syncShellAppearance();
    });
    this.syncShellAppearance();
  }

  renderTitlebar() {
    if (!this.topbarEl) return;
    this.topbarEl.empty();

    const left = this.topbarEl.createDiv("bm-desktop-topbar-left");

    const brand = left.createDiv("bm-titlebar-brand");
    const seal = brand.createSpan("bm-titlebar-seal");
    const appIconUrl =
      this.bridge?.getBundledAssetUrl?.(this.appConfig?.windowIcon === "tv-2" ? "window-icons/tv-2.png" : "window-icons/tv-1.png") ||
      this.bridge?.getBundledAssetUrl?.("app-icon.svg") ||
      this.bridge?.getBundledAssetUrl?.("app-icon-256.png");
    const fallbackIconUrl = this.bridge?.getBundledAssetUrl?.("app-icon-256.png");
    const renderMonoFallback = () => {
      seal.empty();
      createInlineSvg(
        seal,
        '<path d="M33 10L46 27M67 10L54 27M22 28Q50 24 78 28Q92 29 92 45L92 73Q92 87 76 88Q50 91 24 88Q8 87 8 73L8 45Q8 29 22 28ZM22 56Q34 52 42 55M58 55Q66 52 78 56M32 57V65M68 57V65M47 76Q50 74 53 76" stroke-width="6"/>',
        "0 0 100 100",
        16
      );
    };
    if (appIconUrl) {
      const iconImg = seal.createEl("img", {
        cls: "bm-titlebar-seal-img",
        attr: { src: appIconUrl, alt: "", draggable: "false" }
      });
      iconImg.onerror = () => {
        if (fallbackIconUrl && iconImg.src !== fallbackIconUrl) {
          iconImg.src = fallbackIconUrl;
          return;
        }
        renderMonoFallback();
      };
    } else {
      renderMonoFallback();
    }
    brand.createSpan({ cls: "bm-desktop-brand", text: "洛琪米 Roxymi" });

    if (this.isSampleMode || this.activeVaultPath) {
      left.createSpan("bm-titlebar-sep");
      const vaultBtn = left.createEl("button", {
        type: "button",
        cls: `bm-titlebar-vault-btn ${this.isSampleMode ? "is-sample" : ""}`.trim(),
        title: this.isSampleMode ? "示例典藏馆（点击切换或绑定本地档案库）" : this.activeVaultPath
      });
      const vIco = vaultBtn.createSpan();
      setIcon(vIco, this.isSampleMode ? "compass" : "folder");
      vaultBtn.createSpan({
        cls: "bm-titlebar-vault-label",
        text: this.isSampleMode ? "示例典藏馆" : path.basename(this.activeVaultPath) || this.activeVaultPath
      });
      const chev = vaultBtn.createSpan("bm-titlebar-vault-chevron");
      setIcon(chev, "chevron-down");
      vaultBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._openVaultQuickMenu(vaultBtn);
      });

      if (!this.isSampleMode && this.activeVaultPath) {
        const coex = this.app?._dataStore?.getCoexistenceStatus?.() || {};
        if (this.recentConflictMerge) {
          const chip = left.createSpan({
            cls: "bm-desktop-coexist-chip is-merged",
            title: "检测到外部程序修改了配置文件，已备份并自动安全合并"
          });
          chip.createSpan("bm-coexist-dot");
          chip.createSpan({ text: "已合并外部更新" });
        } else if (coex.obsidianRecentlyActive) {
          const chip = left.createSpan({
            cls: "bm-desktop-coexist-chip is-active",
            title: "检测到该目录下的 Obsidian 工作区近期活跃，已开启防覆盖备份保护"
          });
          chip.createSpan("bm-coexist-dot");
          chip.createSpan({ text: "Obsidian 同步中" });
        } else if (coex.hasObsidianWorkspace) {
          const chip = left.createSpan({
            cls: "bm-desktop-coexist-chip",
            title: "该文件夹包含 Obsidian 工作区配置，桌面端与 Obsidian 可安全共用笔记与配置"
          });
          chip.createSpan({ text: "Obsidian 互通库" });
        }
      }
    }

    const right = this.topbarEl.createDiv("bm-desktop-topbar-right");
    const tools = right.createDiv("bm-titlebar-tools");

    if (this.updateCheckResult?.hasUpdate && this.updateCheckResult.version) {
      const updPill = tools.createEl("button", {
        type: "button",
        cls: "bm-desktop-shell-btn bm-titlebar-update-pill",
        title: "打开软件版本与更新"
      });
      const uIco = updPill.createSpan();
      setIcon(uIco, "download");
      updPill.createSpan({ text: this.updateCheckResult.ready?"重启更新…":"新版 v"+this.updateCheckResult.version });
      updPill.addEventListener("click", () => {
        if (this.plugin) {
          this.openSettingsModal({ pane: "updates" });
        } else if (this.updateCheckResult?.htmlUrl) {
          this.bridge?.openExternal?.(this.updateCheckResult.htmlUrl);
        }
      });
    }

    const archiveBtn = tools.createEl("button", {
      type: "button", cls: "bm-desktop-shell-btn bm-room-trigger",
      title: "三维档案馆"
    });
    setIcon(archiveBtn.createSpan(), "library");
    archiveBtn.createSpan({ cls: "bm-shell-btn-hide-sm", text: "三维档案馆" });
    archiveBtn.setAttribute("aria-label", "三维档案馆");
    archiveBtn.addEventListener("click", () => this.openReadingRoom());
    const modeMeta =
      this.themeMode === "dark"
        ? { icon: "moon", label: "深色" }
        : this.themeMode === "light"
        ? { icon: "sun", label: "浅色" }
        : { icon: "monitor", label: "跟随系统" };

    const themeBtn = tools.createEl("button", {
      type: "button",
      cls: "bm-desktop-shell-btn",
      title: `窗口明暗模式：${modeMeta.label}（点击切换：跟随系统 / 浅色 / 深色）`
    });
    const tIco = themeBtn.createSpan();
    setIcon(tIco, modeMeta.icon);
    themeBtn.createSpan({ cls: "bm-shell-btn-hide-sm", text: modeMeta.label });
    themeBtn.addEventListener("click", async () => {
      const order = ["system", "light", "dark"];
      const next = order[(order.indexOf(this.themeMode) + 1) % order.length];
      await this.setThemeMode(next);
    });

    if (this.plugin) {
      const cmdBtn = tools.createEl("button", {
        type: "button",
        cls: "bm-desktop-shell-btn",
        title: "打开快捷指令与全局检索面板（Ctrl+K）"
      });
      const cmdIco = cmdBtn.createSpan();
      setIcon(cmdIco, "search");
      cmdBtn.createSpan({ cls: "bm-shell-btn-hide-sm", text: "指令 Ctrl+K" });
      cmdBtn.addEventListener("click", () => {
        this.openCommandPalette();
      });

      const switchBtn = tools.createEl("button", {
        type: "button",
        cls: "bm-desktop-shell-btn bm-shell-btn-hide-sm",
        title: "返回开馆大厅或切换其他档案目录"
      });
      const swIco = switchBtn.createSpan();
      setIcon(swIco, "library");
      switchBtn.createSpan({ text: "切换库" });
      switchBtn.addEventListener("click", () => {
        this.showOnboarding({ preservePrevious: true });
      });

      const settingsBtn = tools.createEl("button", {
        type: "button",
        cls: "bm-desktop-shell-btn is-accent",
        title: "打开设置中心"
      });
      const stIco = settingsBtn.createSpan();
      setIcon(stIco, "settings");
      settingsBtn.createSpan({ text: "设置" });
      settingsBtn.addEventListener("click", () => {
        this.openSettingsModal({ pane: "plugin" });
      });
    }

    // Custom Frameless Window Controls
    const winCtrls = right.createDiv("bm-win-controls");

    const minBtn = winCtrls.createEl("button", {
      type: "button",
      cls: "bm-win-btn",
      title: this.appConfig?.minimizeToTray ? "最小化到系统托盘" : "最小化",
      attr: { "aria-label": "最小化窗口" }
    });
    createInlineSvg(minBtn, '<line x1="6" y1="12" x2="18" y2="12"/>', "0 0 24 24", 13);
    minBtn.addEventListener("click", () => this.bridge?.minimizeWindow?.());

    const isMax = Boolean(this.windowState?.isMaximized);
    const maxBtn = winCtrls.createEl("button", {
      type: "button",
      cls: "bm-win-btn",
      title: isMax ? "向下还原" : "最大化",
      attr: { "aria-label": isMax ? "向下还原窗口" : "最大化窗口" }
    });
    createInlineSvg(
      maxBtn,
      isMax
        ? '<rect x="7" y="5" width="12" height="12" rx="1.4"/><path d="M5 9v9a1.4 1.4 0 0 0 1.4 1.4H15"/>'
        : '<rect x="5" y="5" width="14" height="14" rx="1.6"/>',
      "0 0 24 24",
      12
    );
    maxBtn.addEventListener("click", () => this.bridge?.toggleMaximizeWindow?.());

    const closeBtn = winCtrls.createEl("button", {
      type: "button",
      cls: "bm-win-btn is-close",
      title: this.appConfig?.closeToTray ? "关闭到系统托盘" : "关闭",
      attr: { "aria-label": "关闭窗口" }
    });
    createInlineSvg(closeBtn, '<path d="M6 6l12 12M18 6L6 18"/>', "0 0 24 24", 13);
    closeBtn.addEventListener("click", () => this.bridge?.closeWindow?.());

    this.syncShellAppearance();
  }

  // Backward-compatible alias if any test calls renderTopbar()
  renderTopbar() {
    this.renderTitlebar();
  }

  openSettingsModal(opts = {}) {
    if (!this.plugin || !this.app) return;
    if (this.activeSettingsModal && this.activeSettingsModal._isOpen) {
      if (opts.pane) {
        this.activeSettingsModal.setActivePane(opts.pane);
      }
      return;
    }
    const modal = new SettingsCenterModal(this.app, this.plugin, this, opts);
    this.activeSettingsModal = modal;
    const origClose = modal.onClose.bind(modal);
    modal.onClose = () => {
      origClose();
      if (this.activeSettingsModal === modal) {
        this.activeSettingsModal = null;
      }
      this.syncShellAppearance();
      this.renderTitlebar();
    };
    modal.open();
  }

  async createAndMountNewVault(pickedDir) {
    const resolved = path.resolve(String(pickedDir || ""));
    if (!resolved) return;
    fs.mkdirSync(path.join(resolved, "动画笔记"), { recursive: true });
    fs.mkdirSync(path.join(resolved, "附件", "动画封面"), { recursive: true });
    fs.mkdirSync(path.join(resolved, ".obsidian", "plugins", manifest.id || "bangumi-manager"), { recursive: true });
    await this.mountVault(resolved, { persistRecent: true });
  }

  async removeRecentVault(vaultDir) {
    const resolved = path.resolve(String(vaultDir || ""));
    const cur = Array.isArray(this.appConfig?.recentVaults) ? this.appConfig.recentVaults : [];
    const nextRecent = cur.filter((p) => p && path.resolve(p) !== resolved);
    this.appConfig.recentVaults = nextRecent;
    if (this.bridge && typeof this.bridge.updateAppConfig === "function") {
      const updated = await this.bridge.updateAppConfig({ recentVaults: nextRecent }).catch(() => null);
      if (updated) this.appConfig = Object.assign({}, this.appConfig, updated);
    }
  }

  async showOnboarding(opts = {}) {
    if (opts.preservePrevious && (this.isSampleMode || this.activeVaultPath)) {
      this._previousSession = this.isSampleMode
        ? { isSample: true, label: "示例典藏馆" }
        : { vaultPath: this.activeVaultPath, label: path.basename(this.activeVaultPath) || this.activeVaultPath };
    } else if (opts.canReturn === false) {
      this._previousSession = null;
    }

    await this.teardownActiveSession();
    this.activeVaultPath = "";
    this.isSampleMode = false;
    this.recentConflictMerge = false;
    if (this.bridge && typeof this.bridge.setActiveVault === "function") {
      await this.bridge.setActiveVault("", { persist: false }).catch(() => {});
    }
    this.renderTitlebar();

    const canReturn = Boolean(this._previousSession && opts.canReturn !== false);
    const prev = this._previousSession;

    const renderFoyerNow = () => {
      renderOnboardingFoyer(this.stageHostEl, {
        windowIcon: this.appConfig?.windowIcon,
        recentVaults: this.appConfig?.recentVaults || [],
        canReturn,
        activeLabel: prev?.label || "",
        onReturnToActive: async () => {
          if (!prev) return;
          this._previousSession = null;
          if (prev.isSample) await this.mountSamplePreview();
          else if (prev.vaultPath) await this.mountVault(prev.vaultPath, { persistRecent: true });
        },
        onOpenRecent: async (dir) => {
          await this.mountVault(dir, { persistRecent: true });
        },
        onRemoveRecent: async (dir) => {
          await this.removeRecentVault(dir);
          renderFoyerNow();
        },
        onPickExisting: async () => {
          const picked = await this.bridge?.pickFolder?.({ title: "选择已有番剧档案目录 / 仓库" });
          if (picked && fs.existsSync(picked)) {
            await this.mountVault(picked, { persistRecent: true });
          }
        },
        onCreateNew: async () => {
          const picked = await this.bridge?.pickFolder?.({ title: "选择用于新建个人档案库的文件夹" });
          if (picked) {
            await this.createAndMountNewVault(picked);
          }
        },
        onOpenSample: async () => {
          await this.mountSamplePreview();
        }
      });
    };

    renderFoyerNow();
  }

  async mountSamplePreview() {
    this._previousSession = null;
    await this._mountCore({
      vaultPath: "",
      inMemory: true,
      isSample: true
    });
  }

  async mountVault(vaultDir, opts = {}) {
    const resolved = path.resolve(String(vaultDir || ""));
    if (!resolved || !fs.existsSync(resolved)) {
      new Notice(`目录不存在：${vaultDir}`);
      throw new Error(`目录不存在：${vaultDir}`);
    }
    this._previousSession = null;
    if (this.bridge && typeof this.bridge.setActiveVault === "function") {
      const updatedCfg = await this.bridge.setActiveVault(resolved, {
        persist: opts.persistRecent !== false
      }).catch(() => null);
      if (updatedCfg) {
        this.appConfig = Object.assign({}, this.appConfig, updatedCfg);
      }
    }
    await this._mountCore({
      vaultPath: resolved,
      inMemory: false,
      isSample: false
    });
  }

  async _mountCore({ vaultPath, inMemory, isSample }) {
    await this.teardownActiveSession();
    this.activeVaultPath = vaultPath;
    this.isSampleMode = Boolean(isSample);
    this.recentConflictMerge = false;

    const bundledAssetsRoot =
      this.appInfo?.bundledAssetsRoot ||
      (this.bridge && typeof this.bridge.getBundledAssetsRoot === "function"
        ? this.bridge.getBundledAssetsRoot()
        : "");

    this.stageHostEl.empty();

    const app = createStandaloneApp({
      vaultPath,
      inMemory,
      bundledAssetsRoot,
      pluginId: manifest.id || "bangumi-manager",
      trashItemFn: this.bridge?.trashItem ? (abs) => this.bridge.trashItem(abs) : null,
      onShowInFolder: (abs) => this.bridge?.showItemInFolder?.(abs),
      onOpenSettings: (tabId) => this.openSettingsModal({ pane: "plugin", tabId }),
      getLocalData: () => this.plugin?.settings
        ? require("../bangumi-credentials.js").payload(this.plugin, this.plugin.settings) : null,
      onExternalDataChange: (merged, info) => this._handleExternalDataChange(merged, info),
      onExternalFileChange: (kind, file) => this._handleExternalFileChange(kind, file),
      onConflictMerged: () => {
        this.recentConflictMerge = true;
        this.renderTitlebar();
        new Notice("检测到外部修改了配置，已自动备份并安全合并最新内容", 4500);
      },
      onOpenFile: async (file) => {
        if (!this.noteDrawer) return;
        await this.noteDrawer.openFile(file);
      },
      onMountView: async (view) => {
        if (!this.stageHostEl || !view?.containerEl) return;
        this.stageHostEl.empty();
        this.stageHostEl.appendChild(view.containerEl);
      }
    });

    this.app = app;
    this.noteDrawer = new NoteViewerDrawer(app, {
      getPlugin: () => this.plugin,
      getController: () => this
    });

    const pluginManifest = Object.assign({}, manifest, {
      dir: `.obsidian/plugins/${manifest.id || "bangumi-manager"}`
    });
    const plugin = new BangumiManagerPlugin(app, pluginManifest);
    this.plugin = plugin;

    if (isSample) {
      setSamplePreviewActive(plugin, true);
    }

    await plugin.load();

    if (isSample) {
      setSamplePreviewActive(plugin, true);
      plugin.settings.checkOnStartup = false;
    }

    app.workspace._fireLayoutReady();
    await plugin.openScoreDashboardView();
    this.renderTitlebar();
    this.syncShellAppearance();
  }

  _scheduleDashboardExternalRefresh(delayMs = 260) {
    if (this._externalRefreshTimer) {
      clearTimeout(this._externalRefreshTimer);
      this._externalRefreshTimer = null;
    }
    this._externalRefreshTimer = setTimeout(async () => {
      this._externalRefreshTimer = null;
      if (!this.plugin || this.plugin.unloaded) return;
      try {
        await this.plugin.refreshOpenDashboardViews?.();
      } catch (_) {}
      this.syncShellAppearance();
      this.renderTitlebar();
      if (this.activeSettingsModal?._isOpen && this.activeSettingsModal.activePane === "desktop") {
        this.activeSettingsModal._renderDesktopPane?.();
      }
    }, delayMs);
  }

  async _handleExternalDataChange(merged, info = {}) {
    if (!this.plugin || this.plugin.unloaded || !merged || typeof merged !== "object") return;
    const target = this.plugin.settings || (this.plugin.settings = {});
    const playbackOnly = require("../settings-snapshot.js").applySettingsSnapshot(target, merged);
    target.bangumiSync = {...(merged.bangumiSync || {})};
    require("../bangumi-credentials.js").attach(this.plugin);
    globalThis.__BangumiPreferredEpisodeFiles =
      target.preferredEpisodeFiles && typeof target.preferredEpisodeFiles === "object"
        ? target.preferredEpisodeFiles
        : {};
    try {
      localMediaIndexService.ensureLocalMediaSettingsShape(this.plugin);
    } catch (_) {}

    if (info?.conflictMerged) {
      this.recentConflictMerge = true;
    }
    if (info?.hasLocalUnsavedEdits && typeof this.plugin.saveSettings === "function") {
      this.plugin.saveSettings().catch(() => {});
    }
    // A progress-only update must not cancel a pending note/vault refresh.
    if (playbackOnly && !info?.conflictMerged && this.plugin.refreshPlaybackInOpenDashboards) {
      this.plugin.refreshPlaybackInOpenDashboards();
      return;
    }
    this._scheduleDashboardExternalRefresh(160);
    if (!info?.conflictMerged) {
      new Notice("已同步外部对配置数据的更新", 2800);
    }
  }

  async _handleExternalFileChange(kind, file) {
    if (!this.plugin || this.plugin.unloaded) return;
    if (this.noteDrawer && this.noteDrawer.isOpen() && file && this.noteDrawer.file?.path === file.path) {
      if (kind === "modify") {
        await this.noteDrawer.reloadFromDiskIfClean().catch(() => false);
      } else if (kind === "delete" && !this.noteDrawer.dirty) {
        new Notice(`笔记「${file.basename || file.name}」已被外部移出或删除`, 3600);
        this.noteDrawer.close({ force: true });
      }
    }
    if (this.activeSettingsModal?._isOpen && this.activeSettingsModal.activePane === "desktop") {
      this.activeSettingsModal._renderDesktopPane?.();
    }
    if (file && file.extension === "md") {
      this._scheduleDashboardExternalRefresh(280);
    }
  }
}

function bootstrapStandaloneDesktop() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const start = () => {
    const ctrl = new StandaloneDesktopController();
    ctrl.init().catch((err) => {
      console.error("[BangumiDesktop] Bootstrap failed:", err);
      const root = document.getElementById("bm-desktop-root") || document.body;
      if (root) {
        root.textContent = `启动失败：${err?.stack || err}`;
      }
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
}

if (typeof window !== "undefined" && typeof document !== "undefined" && !globalThis.__BM_SKIP_AUTO_BOOTSTRAP__) {
  bootstrapStandaloneDesktop();
}

module.exports = {
  StandaloneDesktopController,
  SettingsCenterModal,
  bootstrapStandaloneDesktop
};
