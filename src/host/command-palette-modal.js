"use strict";

const { Modal, Notice, setIcon } = require("./obsidian-shim.js");
const v07Adapters = require("../v07-adapters.js");
const { stampMotionAttrs } = require("../v07-themes.js");
const { openCompanionToolsModal } = require("../companion-tools-catalog.js");

const CP_STYLE_ID = "bm-cmd-palette-style";
function ensureCommandPaletteStyles() {
  if (typeof document === "undefined" || document.getElementById(CP_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = CP_STYLE_ID;
  style.textContent = `
.modal.bm-cp-modal { width: min(640px, 92vw); max-height: 76vh; border-radius: 15px; overflow: hidden; }
.modal.bm-cp-modal .modal-header { display: none; }
.modal.bm-cp-modal .modal-close-button { top: 12px; right: 12px; }
.modal.bm-cp-modal .modal-content { padding: 0; display: flex; flex-direction: column; overflow: hidden; }
.bm-cp-input-row { display: flex; align-items: center; gap: 10px; padding: 13px 46px 13px 16px; border-bottom: 1px solid var(--bm7-line, var(--background-modifier-border)); background: var(--bm7-surface-2, var(--background-secondary)); }
.bm-cp-input-ico { color: var(--bm7-ink-3, var(--text-faint)); display: inline-flex; flex-shrink: 0; }
.bm-cp-input { flex: 1 1 auto; border: none !important; background: transparent !important; padding: 0 !important; font-size: 14.5px !important; font-weight: 500; color: var(--bm7-ink, var(--text-normal)) !important; outline: none !important; box-shadow: none !important; }
.bm-cp-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 2px; }
.bm-cp-group { font-size: 11.5px; font-weight: 700; color: var(--bm7-ink-3, var(--text-faint)); padding: 8px 10px 4px; }
.bm-cp-item { appearance: none !important; width: 100%; border: 1px solid transparent !important; background: transparent !important; color: var(--bm7-ink, var(--text-normal)) !important; border-radius: 9px !important; padding: 8px 11px !important; text-align: left !important; display: flex !important; align-items: center; justify-content: space-between !important; gap: 10px; cursor: pointer; box-shadow: none !important; font-weight: 500 !important; }
.bm-cp-item:hover, .bm-cp-item.is-selected { background: var(--bm7-surface-3, var(--background-modifier-hover)) !important; border-color: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 36%, transparent) !important; }
.bm-cp-item-left { display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1 1 auto; }
.bm-cp-item-ico { width: 22px; height: 22px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 11%, transparent); color: var(--bm7-accent, var(--interactive-accent)); flex-shrink: 0; }
.bm-cp-item-title { font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bm-cp-item-sub { font-size: 12px; color: var(--bm7-ink-3, var(--text-faint)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bm-cp-item-tag { font-size: 11.5px; color: var(--bm7-ink-3, var(--text-faint)); flex-shrink: 0; white-space: nowrap; }
.bm-cp-empty { padding: 22px 16px; text-align: center; font-size: 13px; color: var(--bm7-ink-2, var(--text-muted)); }
.bm-cp-foot { padding: 8px 14px; border-top: 1px solid var(--bm7-line, var(--background-modifier-border)); background: var(--bm7-surface-2, var(--background-secondary)); display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: var(--bm7-ink-3, var(--text-faint)); gap: 10px; }
`;
  document.head.appendChild(style);
}

class DesktopCommandPaletteModal extends Modal {
  constructor(app, plugin, controller) {
    super(app);
    this.plugin = plugin;
    this.controller = controller;
    this.query = "";
    this.selectedIndex = 0;
    this.entries = [];
    this.animeItems = [];
  }

  async onOpen() {
    ensureCommandPaletteStyles();
    this.modalEl.classList.add("bm7-root", "bm-cp-modal");
    const sourceRoot = typeof document !== "undefined" ? document.querySelector(".curator-desk-root") : null;
    try {
      const ap = v07Adapters.getAppearance(this.plugin);
      stampMotionAttrs(this.modalEl, ap, sourceRoot);
    } catch (_) {}

    this.contentEl.empty();

    const inputRow = this.contentEl.createDiv("bm-cp-input-row");
    const ico = inputRow.createSpan("bm-cp-input-ico");
    setIcon(ico, "search");
    this.inputEl = inputRow.createEl("input", {
      type: "text",
      cls: "bm-cp-input",
      placeholder: "搜索番剧笔记、收录新番、切换展区或执行馆务命令…"
    });

    this.listEl = this.contentEl.createDiv("bm-cp-list");
    const foot = this.contentEl.createDiv("bm-cp-foot");
    foot.createSpan({ text: "↑↓ 选择 · Enter 执行 · Esc 关闭" });
    foot.createSpan({ text: "快捷键 Ctrl+K" });

    this.inputEl.addEventListener("input", () => {
      this.query = this.inputEl.value.trim();
      this.selectedIndex = 0;
      this.renderList();
    });

    this.inputEl.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        if (this.entries.length > 0) {
          this.selectedIndex = (this.selectedIndex + 1) % this.entries.length;
          this.syncSelection();
        }
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        if (this.entries.length > 0) {
          this.selectedIndex = (this.selectedIndex - 1 + this.entries.length) % this.entries.length;
          this.syncSelection();
        }
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        const cur = this.entries[this.selectedIndex];
        if (cur && typeof cur.run === "function") {
          this.close();
          cur.run();
        }
      }
    });

    this.renderList();
    setTimeout(() => this.inputEl?.focus(), 20);

    try {
      if (typeof this.plugin?.collectDashboardItems === "function") {
        this.animeItems = await this.plugin.collectDashboardItems();
        if (this._isOpen) this.renderList();
      }
    } catch (_) {}
  }

  _buildBaseCommands() {
    const p = this.plugin;
    const ctrl = this.controller;
    const cmds = [
      {
        group: "收录与导入",
        icon: "plus",
        title: "收录新动画（Bangumi / AniList / MAL）",
        sub: "在线多源搜索并创建动画笔记与封面",
        keywords: "导入 搜索 新番 添加 bangumi anilist mal import",
        run: () => p?.openSingleAnimeImportModal?.(this.query && !/导入|收录|搜索/.test(this.query) ? this.query : "")
      },
      {
        group: "收录与导入",
        icon: "refresh-cw",
        title: "批量导入 Bangumi 账号片单",
        sub: "按 Bangumi 用户 ID 一次性导入在看 / 已看 / 想看",
        keywords: "批量 同步 片单 bangumi batch",
        run: () => p?.openBatchAnimeImportModal?.()
      },
      {
        group: "收录与导入",
        icon: "pencil",
        title: "新建自定义动画（不依赖 Bangumi）",
        sub: "手动录入冷门、同人或未收录作品",
        keywords: "自定义 手动 新建 custom",
        run: () => p?.openCustomAnimeModal?.()
      },
      {
        group: "收录与导入",
        icon: "film",
        title: "打开本地视频关联与扫番工作台",
        sub: "扫描硬盘番剧目录、暂存归类与按集绑定",
        keywords: "本地 视频 关联 扫描 local linker",
        run: () => p?.openLocalMediaLinkerModal?.(null)
      },
      {
        group: "浏览",
        icon: "library",
        title: "三维档案馆",
        sub: "与洛琪希一起找番、翻阅档案和继续观看",
        keywords: "3d 档案馆 阅览室 洛琪希 继续观看",
        run: () => ctrl.openReadingRoom()
      },
      {
        group: "馆务与联动工具",
        icon: "download",
        title: "打开推荐联动工具箱（弹弹play / PotPlayer / Animeko 等）",
        sub: "查看本机就绪状态与官方纯净下载直链",
        keywords: "工具 下载 弹弹play potplayer mpv animeko kazumi qbittorrent motrix anki",
        run: () => openCompanionToolsModal(this.app, p)
      },
      {
        group: "馆务与联动工具",
        icon: "check",
        title: "批量修改动画观看状态",
        sub: "勾选多部番剧一次性变更在看 / 已看 / 想看 / 抛弃",
        keywords: "批量 状态 修改 batch status",
        run: () => p?.openBatchStatusManager?.()
      },
      {
        group: "馆务与联动工具",
        icon: "folder-open",
        title: "立即检查全部本地视频状态",
        sub: "扫描本地番剧目录最新集数更新",
        keywords: "检查 本地 更新 状态 check",
        run: () => p?.checkAllLocalStatus?.(true)
      },
      {
        group: "馆务与联动工具",
        icon: "image",
        title: "生成番剧分享长图",
        sub: "导出 6 款主题超清长图",
        keywords: "长图 海报 分享 poster",
        run: () => p?.openCurationPosterStudioModal?.()
      },
      {
        group: "馆务与联动工具",
        icon: "sparkles",
        title: "打开 Bangumi 账号双向同步",
        sub: "核对或写回本地追番进度与评分",
        keywords: "双向 同步 写回 pat sync",
        run: () => p?.openBangumiSyncReconcileModal?.()
      },
      {
        group: "馆务与联动工具",
        icon: "external-link",
        title: "打开我的 Bangumi 评分排行",
        sub: "在浏览器打开个人 Bangumi 收藏评分页",
        keywords: "评分 排行 bangumi rank",
        run: () => {
          const uid = String(p?.settings?.bangumiUserId || "").trim();
          if (!/^\d+$/.test(uid)) {
            new Notice("请先在设置中填写纯数字 Bangumi 用户 ID。", 4500);
            return;
          }
          ctrl?.bridge?.openExternal?.(`https://bangumi.tv/anime/list/${uid}/collect?orderby=rate`);
        }
      },
      {
        group: "桌面端与设置",
        icon: "sliders",
        title: "打开设置中心",
        sub: "调整外观主题、快捷键、联动播放器与软件更新",
        keywords: "设置 偏好 更新 settings",
        run: () => ctrl?.openSettingsModal?.({ pane: "plugin" })
      },
      {
        group: "桌面端与设置",
        icon: "alert-circle",
        title: "排查异常横条：3 秒后抓取置顶浮窗现场报告",
        sub: "点完后立刻切回弹弹play，3 秒后静默抓取全屏置顶窗口、Win32/DWM 标志与裁切图给本地 Agent",
        keywords: "横条 遮挡 浮窗 抓证 诊断 弹弹play 胶囊 置顶 overlay forensics bug",
        run: () => {
          const forensicsSvc = require("../overlay-forensics-service.js");
          forensicsSvc.scheduleDelayedOverlayForensics(p, 3);
        }
      },
      {
        group: "桌面端与设置",
        icon: "search",
        title: "排查异常横条：立即抓取置顶浮窗诊断报告",
        sub: "立刻枚举当前全屏置顶/透明窗口并复制报告路径到剪贴板",
        keywords: "横条 遮挡 浮窗 抓证 诊断 立即 置顶 overlay forensics",
        run: () => {
          const forensicsSvc = require("../overlay-forensics-service.js");
          forensicsSvc.captureOverlayForensicsReport(p, { reason: "palette_immediate" });
        }
      },
      {
        group: "桌面端与设置",
        icon: "refresh-cw",
        title: "急救：强制销毁并重置侧边手札浮窗",
        sub: "若侧边胶囊卡死或出现残留遮挡，立即销毁重建并清理租约",
        keywords: "横条 遮挡 急救 重置 销毁 浮窗 胶囊 capsule reset",
        run: () => {
          const capSvc = require("../game-floating-capsule-service.js");
          capSvc.forceResetCapsuleWindow(p, { reason: "palette_emergency_reset" });
        }
      },
      {
        group: "桌面端与设置",
        icon: "library",
        title: "切换档案库 / 返回开馆大厅",
        sub: "切换其他本地番剧目录或新建私人档案库",
        keywords: "切换 档案库 仓库 开馆 vault",
        run: () => ctrl?.showOnboarding?.({ preservePrevious: true })
      }
    ];
    return cmds;
  }

  renderList() {
    if (!this.listEl) return;
    this.listEl.empty();

    const q = this.query.toLowerCase();
    const allCmds = this._buildBaseCommands();
    const matchedCmds = q
      ? allCmds.filter((c) => `${c.title} ${c.sub} ${c.keywords}`.toLowerCase().includes(q))
      : allCmds;

    const matchedAnime = [];
    if (q && Array.isArray(this.animeItems) && this.animeItems.length > 0) {
      for (const it of this.animeItems) {
        const hay = `${it.name || ""} ${it.japaneseName || ""} ${it.studio || ""} ${it.year || ""}`.toLowerCase();
        if (hay.includes(q) || require("../animation-title-search.js").matchesTitle(it, q)) {
          matchedAnime.push({
            group: "馆内番剧直达",
            icon: "book-open",
            title: it.name || "未命名作品",
            sub: [it.state, it.watchedEpisodes ? `看到第 ${it.watchedEpisodes} 集` : "", it.year ? `${it.year}年` : ""].filter(Boolean).join(" · "),
            tag: "打开笔记",
            run: async () => {
              if (it.file) {
                const leaf = this.app.workspace.getLeaf(false);
                await leaf.openFile(it.file);
              }
            }
          });
          if (matchedAnime.length >= 8) break;
        }
      }
    }

    const combined = [...matchedAnime, ...matchedCmds];
    if (q) {
      combined.push({
        group: "在线搜番兜底",
        icon: "plus",
        title: `在线搜索并收录「${this.query}」`,
        sub: "打开多源收录中心（支持 Bangumi / AniList / MAL）",
        tag: "去搜番",
        run: () => this.plugin?.openSingleAnimeImportModal?.(this.query)
      });
    }

    this.entries = combined;
    if (this.entries.length === 0) {
      this.listEl.createDiv({ cls: "bm-cp-empty", text: "没有找到匹配的命令或番剧。" });
      return;
    }

    if (this.selectedIndex >= this.entries.length) this.selectedIndex = 0;

    let lastGroup = "";
    this.itemButtons = [];
    this.entries.forEach((entry, idx) => {
      if (entry.group !== lastGroup) {
        lastGroup = entry.group;
        this.listEl.createDiv({ cls: "bm-cp-group", text: entry.group });
      }
      const btn = this.listEl.createEl("button", {
        type: "button",
        cls: `bm-cp-item ${idx === this.selectedIndex ? "is-selected" : ""}`.trim()
      });
      const left = btn.createDiv("bm-cp-item-left");
      const icoBox = left.createSpan("bm-cp-item-ico");
      setIcon(icoBox, entry.icon || "sparkles");
      const textWrap = left.createDiv({ attr: { style: "min-width:0;display:flex;flex-direction:column;gap:1px;" } });
      textWrap.createDiv({ cls: "bm-cp-item-title", text: entry.title });
      if (entry.sub) textWrap.createDiv({ cls: "bm-cp-item-sub", text: entry.sub });
      if (entry.tag) btn.createSpan({ cls: "bm-cp-item-tag", text: entry.tag });

      btn.addEventListener("mouseenter", () => {
        this.selectedIndex = idx;
        this.syncSelection();
      });
      btn.addEventListener("click", () => {
        this.close();
        entry.run?.();
      });
      this.itemButtons.push(btn);
    });
  }

  syncSelection() {
    if (!Array.isArray(this.itemButtons)) return;
    this.itemButtons.forEach((b, i) => {
      const sel = i === this.selectedIndex;
      b.classList.toggle("is-selected", sel);
      if (sel && typeof b.scrollIntoView === "function") {
        b.scrollIntoView({ block: "nearest" });
      }
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = {
  DesktopCommandPaletteModal
};
