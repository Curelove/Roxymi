"use strict";

/**
 * Bangumi Manager 生态联动工具官方目录与就近直达服务
 * -------------------------------------------------------------------------
 * 职责：
 * 1. 收录全部已深度联动的外部播放器、看番客户端、下载器与工具的官方纯净下载地址（严禁第三方下载站）。
 * 2. 桌面端采用纯异步探测（零主线程阻塞）识别本机已安装状态，显示「本机已就绪 / 前往官网获取 ↗」。
 * 3. 移动端自动筛选手机可用客户端，支持在场景抽屉/设置项旁就近一键直达，也可从顶栏「更多」或设置中心打开完整生态工具箱。
 */

const {
  tryRequireNode,
  isDesktopNodeAvailable,
  isMobileEnv,
  isStandaloneDesktop,
  openExternalUrlInSystemBrowser
} = require("./platform-env.js");
const v07Core = require("./v07-core.js");
const v07Adapters = require("./v07-adapters.js");
const { stampMotionAttrs } = require("./v07-themes.js");

let obsidianMod = null;
try {
  obsidianMod = require("obsidian");
} catch (_) {}

const TOOL_GROUPS = Object.freeze([
  { id: "all", label: "全部工具" },
  { id: "players", label: "本地播放器" },
  { id: "streamers", label: "在线追番客户端" },
  { id: "downloaders", label: "追更下载器" },
  { id: "utilities", label: "切片、云盘与闪卡" }
]);

const COMPANION_TOOLS = Object.freeze([
  {
    id: "dandanplay",
    group: "players",
    name: "弹弹play",
    subtitle: "弹幕本地播放器 · 官方远程访问秒级联动",
    benefit: "一边看本地高清番剧配同步弹幕，开启「远程访问」后即可享受毫秒级进度追踪、断点续播、展开手札自动暂停与动态片段回溯。",
    url: "https://www.dandanplay.com/",
    buttonLabel: "前往官网下载",
    platforms: ["win", "mobile"],
    settingHint: "设置搜索「弹弹play」开启远程访问",
    detectHints: {
      winPaths: [
        "%LOCALAPPDATA%\\dandanplay\\dandanplay.exe",
        "%ProgramFiles%\\dandanplay\\dandanplay.exe",
        "%ProgramFiles(x86)%\\dandanplay\\dandanplay.exe",
        "D:\\dandanplay\\dandanplay.exe"
      ],
      whereCmds: ["dandanplay.exe"]
    }
  },
  {
    id: "potplayer",
    group: "players",
    name: "PotPlayer",
    subtitle: "轻量高画质 Windows 播放器 · 原生秒级联动",
    benefit: "零配置原生支持毫秒级观看进度感知、防快进误判看完确认、断点记忆，以及展开观片手札时自动暂停与收起续播。",
    url: "https://potplayer.tv/",
    buttonLabel: "前往官网下载",
    platforms: ["win"],
    settingHint: "安装后即自动识别，无需额外配置",
    detectHints: {
      winPaths: [
        "%ProgramFiles%\\DAUM\\PotPlayer\\PotPlayerMini64.exe",
        "%ProgramFiles%\\DAUM\\PotPlayer\\PotPlayer64.exe",
        "%ProgramFiles(x86)%\\DAUM\\PotPlayer\\PotPlayerMini.exe",
        "%ProgramFiles%\\PotPlayer\\PotPlayerMini64.exe"
      ],
      whereCmds: ["PotPlayerMini64.exe", "PotPlayer64.exe"]
    }
  },
  {
    id: "mpv",
    group: "players",
    name: "MPV",
    subtitle: "开源极客高画质播放器 · 命名管道直连",
    benefit: "支持极高质量动漫着色器渲染，通过本机命名管道直接获取精确秒数、净画截图并自动暂停续播，零界面干扰。",
    url: "https://mpv.io/installation/",
    buttonLabel: "官方安装页",
    platforms: ["win", "mac", "linux"],
    settingHint: "系统 PATH 中存在 mpv 即可直连",
    detectHints: {
      winPaths: [
        "%LOCALAPPDATA%\\Programs\\mpv\\mpv.exe",
        "%ProgramFiles%\\mpv\\mpv.exe",
        "C:\\mpv\\mpv.exe"
      ],
      whereCmds: ["mpv"]
    }
  },
  {
    id: "iina",
    group: "players",
    name: "IINA",
    subtitle: "macOS 原生现代播放器（基于 MPV）",
    benefit: "macOS 专属高颜值播放器，兼容 MPV 联动与净画时间码定位。",
    url: "https://iina.io/",
    buttonLabel: "前往官网下载",
    platforms: ["mac"],
    detectHints: {
      macPaths: ["/Applications/IINA.app"]
    }
  },
  {
    id: "vlc",
    group: "players",
    name: "VLC 媒体播放器",
    subtitle: "全平台免费开源播放器（含手机云盘串流）",
    benefit: "几乎通吃所有冷门视频封装格式；手机端配合私有云盘 / NAS 串流时可直接唤起外置播放。",
    url: "https://www.videolan.org/vlc/",
    buttonLabel: "前往官网下载",
    platforms: ["win", "mac", "linux", "mobile"],
    detectHints: {
      winPaths: [
        "%ProgramFiles%\\VideoLAN\\VLC\\vlc.exe",
        "%ProgramFiles(x86)%\\VideoLAN\\VLC\\vlc.exe"
      ],
      macPaths: ["/Applications/VLC.app"],
      whereCmds: ["vlc"]
    }
  },
  {
    id: "animeko",
    group: "streamers",
    name: "Animeko (Ani)",
    subtitle: "开源跨平台弹幕追番客户端（Windows / 安卓 / macOS）",
    benefit: "在「即点即看」中选择 Animeko 可按 Bangumi 编号精准直跳到目标单集并支持弹幕与云同步。",
    url: "https://github.com/open-ani/animeko/releases",
    homepageUrl: "https://animeko.org",
    buttonLabel: "GitHub 正式版",
    platforms: ["win", "mac", "linux", "mobile"],
    settingHint: "无本地视频时点「在线看」或「观看方式」即可唤起",
    detectHints: {
      winPaths: [
        "%LOCALAPPDATA%\\Programs\\Animeko\\Animeko.exe",
        "%ProgramFiles%\\Animeko\\Animeko.exe"
      ]
    }
  },
  {
    id: "kazumi",
    group: "streamers",
    name: "Kazumi",
    subtitle: "开源多端自定义规则番剧播放器（含实时超分）",
    benefit: "支持条目直跳与关键词直搜，兼容无 Bangumi 编号的冷门/自定义动画，桌面与手机端均有安装包。",
    url: "https://github.com/Predidit/Kazumi/releases",
    homepageUrl: "https://kazumi.app",
    buttonLabel: "GitHub 正式版",
    platforms: ["win", "mac", "linux", "mobile"],
    settingHint: "在「选择观看方式」抽屉中可直接唤起",
    detectHints: {
      winPaths: [
        "%LOCALAPPDATA%\\Programs\\Kazumi\\kazumi.exe",
        "%ProgramFiles%\\Kazumi\\kazumi.exe"
      ]
    }
  },
  {
    id: "qbittorrent",
    group: "downloaders",
    name: "qBittorrent",
    subtitle: "开源纯净 BT / 磁力下载器（自动追更首选）",
    benefit: "搭配漫猫单集 RSS 追更，自动创建番剧目录并将新更剧集精准落盘至对应文件夹，零广告无捆绑。",
    url: "https://www.qbittorrent.org/download",
    buttonLabel: "官方下载页",
    platforms: ["win", "mac", "linux"],
    settingHint: "桌面端自动探测安装路径，也支持 WebUI 远程投递",
    detectHints: {
      winPaths: [
        "%ProgramFiles%\\qBittorrent\\qbittorrent.exe",
        "%ProgramFiles(x86)%\\qBittorrent\\qbittorrent.exe"
      ],
      macPaths: ["/Applications/qbittorrent.app"],
      whereCmds: ["qbittorrent"]
    }
  },
  {
    id: "motrix",
    group: "downloaders",
    name: "Motrix",
    subtitle: "简洁全能下载器（内置 Aria2 JSON-RPC 16800）",
    benefit: "开箱即带 Aria2 RPC 接口，可在下载设置中直接切换为 Motrix 模式实现自动指定目录落盘与追更。",
    url: "https://motrix.app/",
    buttonLabel: "前往官网下载",
    platforms: ["win", "mac", "linux"],
    settingHint: "设置 → 番剧下载助手选择「Motrix / Aria2」",
    detectHints: {
      winPaths: [
        "%LOCALAPPDATA%\\Programs\\Motrix\\Motrix.exe",
        "%ProgramFiles%\\Motrix\\Motrix.exe"
      ],
      macPaths: ["/Applications/Motrix.app"]
    }
  },
  {
    id: "ffmpeg",
    group: "utilities",
    name: "FFmpeg",
    subtitle: "音视频处理底层引擎（动态切片与精准截帧）",
    benefit: "解锁观片手札的「时光倒流 WebP / GIF / MP4 动态片段截取」、原片无损截帧以及台词音声片段抽取。",
    url: "https://www.gyan.dev/ffmpeg/builds/",
    altUrl: "https://ffmpeg.org/download.html",
    buttonLabel: "获取官方构建",
    platforms: ["win", "mac", "linux"],
    settingHint: "解压后将 bin 目录加入系统 PATH 即可生效",
    detectHints: {
      whereCmds: ["ffmpeg"]
    }
  },
  {
    id: "anki",
    group: "utilities",
    name: "Anki + AnkiConnect",
    subtitle: "间隔重复记忆卡片（动漫台词学日语/外语）",
    benefit: "在「单集台词时间轴」中勾选喜欢的台词，一键推送带原声配音与当帧画面截图的闪卡到本机 Anki。",
    url: "https://apps.ankiweb.net/",
    extraUrl: "https://ankiweb.net/shared/info/2055492159",
    extraLabel: "AnkiConnect 插件页",
    buttonLabel: "Anki 官网下载",
    platforms: ["win", "mac", "linux", "mobile"],
    settingHint: "Anki 内安装插件码 2055492159 即可本机直推",
    detectHints: {
      winPaths: [
        "%LOCALAPPDATA%\\Programs\\Anki\\anki.exe",
        "%ProgramFiles%\\Anki\\anki.exe"
      ],
      macPaths: ["/Applications/Anki.app"]
    }
  },
  {
    id: "jellyfin",
    group: "utilities",
    name: "Jellyfin / OpenList",
    subtitle: "私有媒体库与网盘挂载（手机外出无缝串流）",
    benefit: "家里电脑或 NAS 部署 Jellyfin，或用 OpenList 挂载网盘，即可在手机端和异地直接点开追番进度里的剧集流畅播放。",
    url: "https://jellyfin.org/downloads/",
    extraUrl: "https://github.com/OpenListTeam/OpenList/releases",
    extraLabel: "OpenList 正式版",
    buttonLabel: "Jellyfin 官网",
    platforms: ["win", "mac", "linux", "mobile"],
    settingHint: "顶栏「更多 → 私有云盘与在线源」中一键配置"
  }
]);

const TOOL_BY_ID = new Map(COMPANION_TOOLS.map((t) => [t.id, t]));

function getCompanionTool(toolId) {
  return TOOL_BY_ID.get(String(toolId || "").trim()) || null;
}

function getCurrentPlatformTag() {
  if (isMobileEnv()) return "mobile";
  if (typeof process !== "undefined" && process.platform === "darwin") return "mac";
  if (typeof process !== "undefined" && process.platform === "linux") return "linux";
  return "win";
}

function getToolsForCurrentPlatform(group = "all") {
  const plat = getCurrentPlatformTag();
  return COMPANION_TOOLS.filter((tool) => {
    if (group && group !== "all" && tool.group !== group) return false;
    return Array.isArray(tool.platforms) && tool.platforms.includes(plat);
  });
}

function expandEnvPath(rawPath) {
  const env = (typeof process !== "undefined" && process.env) || {};
  return String(rawPath || "").replace(/%([^%]+)%/g, (_, key) => env[key] || "");
}

let _detectCache = null;
let _detectCacheAt = 0;
let _detectInFlight = null;

async function detectInstalledCompanionTools(force = false) {
  if (!isDesktopNodeAvailable()) return {};
  const now = Date.now();
  if (!force && _detectCache && now - _detectCacheAt < 25000) {
    return _detectCache;
  }
  if (_detectInFlight) return _detectInFlight;

  _detectInFlight = (async () => {
    const fs = tryRequireNode("fs");
    const cp = tryRequireNode("child_process");
    const plat = getCurrentPlatformTag();
    const out = {};

    const checkFileExists = async (absPath) => {
      if (!fs || !absPath || absPath.includes("%")) return false;
      try {
        await fs.promises.access(absPath);
        return true;
      } catch (_) {
        return false;
      }
    };

    const checkWhere = (cmdName) =>
      new Promise((resolve) => {
        if (!cp || typeof cp.execFile !== "function" || !cmdName) {
          resolve(false);
          return;
        }
        const finder = plat === "win" ? "where.exe" : "which";
        try {
          cp.execFile(finder, [cmdName], { timeout: 1400, windowsHide: true }, (err, stdout) => {
            resolve(!err && Boolean(String(stdout || "").trim()));
          });
        } catch (_) {
          resolve(false);
        }
      });

    await Promise.all(
      COMPANION_TOOLS.map(async (tool) => {
        const hints = tool.detectHints;
        if (!hints) return;
        const candidatePaths =
          plat === "win"
            ? (hints.winPaths || []).map(expandEnvPath)
            : plat === "mac"
            ? hints.macPaths || []
            : [];

        for (const p of candidatePaths) {
          if (await checkFileExists(p)) {
            out[tool.id] = { installed: true, path: p };
            return;
          }
        }
        if (Array.isArray(hints.whereCmds)) {
          for (const cmd of hints.whereCmds) {
            if (await checkWhere(cmd)) {
              out[tool.id] = { installed: true, viaPath: true };
              return;
            }
          }
        }
        out[tool.id] = { installed: false };
      })
    );

    _detectCache = out;
    _detectCacheAt = Date.now();
    _detectInFlight = null;
    return out;
  })();

  return _detectInFlight;
}

const COMP_MODAL_STYLE_ID = "bm-companion-tools-modal-style";
function ensureCompanionModalStyles() {
  if (typeof document === "undefined" || document.getElementById(COMP_MODAL_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = COMP_MODAL_STYLE_ID;
  style.textContent = `
.bm-ct-modal .modal-content { padding: 0; }
.bm-ct-shell { display: flex; flex-direction: column; gap: 14px; padding: 18px 20px 22px; color: var(--bm7-ink, var(--text-normal)); }
.bm-ct-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-right: 34px; }
.bm-ct-title { margin: 0; font-size: 18px; font-weight: 800; color: var(--bm7-ink, var(--text-normal)); line-height: 1.3; }
.bm-ct-sub { margin: 4px 0 0; font-size: 12.5px; color: var(--bm7-ink-2, var(--text-muted)); line-height: 1.55; max-width: 60ch; }
.bm-ct-tabs { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 10px; background: var(--bm7-seg-bg, var(--background-secondary)); border: 1px solid var(--bm7-line, var(--background-modifier-border)); }
.bm-ct-tab { appearance: none !important; border: none !important; background: transparent !important; color: var(--bm7-ink-2, var(--text-muted)) !important; padding: 5px 11px !important; border-radius: 7px !important; font-size: 12.5px !important; font-weight: 600 !important; cursor: pointer; box-shadow: none !important; transition: background-color .14s ease, color .14s ease; }
.bm-ct-tab:hover { color: var(--bm7-ink, var(--text-normal)) !important; background: var(--bm7-surface-3, var(--background-modifier-hover)) !important; }
.bm-ct-tab.is-active { background: var(--bm7-seg-active-bg, var(--bm7-surface, var(--background-primary))) !important; color: var(--bm7-seg-active-ink, var(--bm7-accent, var(--interactive-accent))) !important; box-shadow: 0 1px 4px rgba(0,0,0,0.12) !important; font-weight: 700 !important; }
.bm-ct-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 11px; }
@media (max-width: 660px) { .bm-ct-grid { grid-template-columns: 1fr; } }
.bm-ct-card { display: flex; flex-direction: column; gap: 8px; padding: 13px 14px; border-radius: 12px; border: 1px solid var(--bm7-line, var(--background-modifier-border)); background: var(--bm7-surface-2, var(--background-secondary)); transition: border-color .15s ease, transform .15s ease; min-width: 0; }
.bm-ct-card:hover { border-color: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 45%, var(--bm7-line, var(--background-modifier-border))); }
.bm-ct-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.bm-ct-name { font-size: 14px; font-weight: 800; color: var(--bm7-ink, var(--text-normal)); line-height: 1.3; }
.bm-ct-subline { font-size: 12px; color: var(--bm7-ink-3, var(--text-faint)); margin-top: 2px; }
.bm-ct-badge { flex-shrink: 0; font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--bm7-line, var(--background-modifier-border)); background: var(--bm7-surface, var(--background-primary)); color: var(--bm7-ink-2, var(--text-muted)); white-space: nowrap; }
.bm-ct-badge.is-ready { color: var(--bm7-ok, var(--text-muted)); border-color: color-mix(in srgb, var(--bm7-ok, var(--text-muted)) 38%, transparent); background: color-mix(in srgb, var(--bm7-ok, var(--text-muted)) 11%, transparent); }
.bm-ct-benefit { font-size: 12.5px; line-height: 1.55; color: var(--bm7-ink-2, var(--text-muted)); flex: 1 1 auto; }
.bm-ct-hint { font-size: 12px; color: var(--bm7-ink-3, var(--text-faint)); padding-top: 2px; }
.bm-ct-actions { display: flex; flex-wrap: wrap; gap: 7px; padding-top: 4px; }
.bm-ct-btn { appearance: none !important; height: 30px; padding: 0 11px !important; border-radius: 8px !important; border: 1px solid var(--bm7-line, var(--background-modifier-border)) !important; background: var(--bm7-surface, var(--background-primary)) !important; color: var(--bm7-ink, var(--text-normal)) !important; font-size: 12px !important; font-weight: 600 !important; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; box-shadow: none !important; transition: background-color .14s ease, border-color .14s ease; }
.bm-ct-btn:hover { background: var(--bm7-surface-3, var(--background-modifier-hover)) !important; border-color: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 45%, var(--bm7-line, var(--background-modifier-border))) !important; }
.bm-ct-btn.is-primary { background: var(--bm7-accent, var(--interactive-accent)) !important; border-color: var(--bm7-accent, var(--interactive-accent)) !important; color: var(--bm7-accent-ink, var(--text-on-accent, #fff)) !important; }
.bm-ct-btn.is-primary:hover { filter: brightness(1.06); }
.bm-ct-foot { font-size: 12px; color: var(--bm7-ink-3, var(--text-faint)); border-top: 1px dashed var(--bm7-line, var(--background-modifier-border)); padding-top: 10px; line-height: 1.5; }
`;
  document.head.appendChild(style);
}

function openCompanionToolsModal(app, plugin, opts = {}) {
  const ModalClass = globalThis.__BangumiManagerModal || (obsidianMod && obsidianMod.Modal);
  if (!ModalClass || !app) return null;
  ensureCompanionModalStyles();

  const initialGroup = opts.initialGroup || "all";

  class CompanionToolsModal extends ModalClass {
    constructor() {
      super(app);
      this.activeGroup = initialGroup;
      this.detectedMap = {};
      this.probing = isDesktopNodeAvailable();
    }

    onOpen() {
      if (this.modalEl) {
        this.modalEl.classList.add("bm7-root", "bm-ct-modal");
        if (!isMobileEnv()) {
          this.modalEl.style.width = "min(860px, 94vw)";
          this.modalEl.style.maxWidth = "94vw";
          this.modalEl.style.maxHeight = "88vh";
        }
        const sourceRoot = typeof document !== "undefined" ? document.querySelector(".curator-desk-root") : null;
        try {
          const ap = v07Adapters.getAppearance(plugin);
          stampMotionAttrs(this.modalEl, ap, sourceRoot);
        } catch (_) {}
      }
      this.render();
      if (isDesktopNodeAvailable()) {
        detectInstalledCompanionTools(false)
          .then((map) => {
            this.detectedMap = map || {};
            this.probing = false;
            if (this.contentEl && this.contentEl.isConnected) {
              this.render();
            }
          })
          .catch(() => {
            this.probing = false;
          });
      }
    }

    render() {
      const { contentEl } = this;
      contentEl.empty();
      const shell = contentEl.createDiv("bm-ct-shell");

      const head = shell.createDiv("bm-ct-head");
      const titleBox = head.createDiv();
      titleBox.createEl("h2", { cls: "bm-ct-title", text: "推荐联动工具箱（官方纯净直达）" });
      titleBox.createEl("p", {
        cls: "bm-ct-sub",
        text: isMobileEnv()
          ? "已为你筛选适合手机与平板的追番客户端、串流播放器与云盘工具，全部直连官方网站或 GitHub 正式发布页。"
          : isStandaloneDesktop()
          ? "Bangumi Manager 可与这些本地播放器、下载器和工具无缝协同。全部直连官网或开源项目发布页，免去搜索踩坑。"
          : "这些工具可与插件深度联动（毫秒级进度、弹幕追番、自动落盘与台词制卡）。全部为官网纯净直链，按需取用。"
      });

      if (isDesktopNodeAvailable()) {
        const rescanBtn = head.createEl("button", {
          type: "button",
          cls: "bm-ct-btn"
        });
        rescanBtn.appendChild(v07Core.icon("refresh", 14));
        rescanBtn.createSpan({ text: this.probing ? "正在检测本机…" : "重新检测本机" });
        rescanBtn.disabled = this.probing;
        rescanBtn.onclick = async () => {
          this.probing = true;
          this.render();
          this.detectedMap = await detectInstalledCompanionTools(true).catch(() => ({}));
          this.probing = false;
          this.render();
        };
      }

      const tabBar = shell.createDiv("bm-ct-tabs");
      const visibleGroups = TOOL_GROUPS.filter((g) => g.id === "all" || getToolsForCurrentPlatform(g.id).length > 0);
      visibleGroups.forEach((g) => {
        const btn = tabBar.createEl("button", {
          type: "button",
          cls: `bm-ct-tab ${this.activeGroup === g.id ? "is-active" : ""}`.trim(),
          text: g.label
        });
        btn.onclick = () => {
          this.activeGroup = g.id;
          this.render();
        };
      });

      const list = getToolsForCurrentPlatform(this.activeGroup);
      const grid = shell.createDiv("bm-ct-grid");
      list.forEach((tool) => {
        const det = this.detectedMap[tool.id];
        const isReady = Boolean(det && det.installed);
        const card = grid.createDiv("bm-ct-card");
        card.dataset.toolId = tool.id;

        const top = card.createDiv("bm-ct-card-top");
        const meta = top.createDiv();
        meta.createDiv({ cls: "bm-ct-name", text: tool.name });
        meta.createDiv({ cls: "bm-ct-subline", text: tool.subtitle });

        if (isDesktopNodeAvailable() && tool.detectHints) {
          top.createSpan({
            cls: `bm-ct-badge ${isReady ? "is-ready" : ""}`.trim(),
            text: this.probing ? "检测中" : isReady ? "本机已就绪" : "未检测到"
          });
        }

        card.createDiv({ cls: "bm-ct-benefit", text: tool.benefit });
        if (tool.settingHint) {
          card.createDiv({ cls: "bm-ct-hint", text: `联动提示：${tool.settingHint}` });
        }

        const actRow = card.createDiv("bm-ct-actions");
        const primaryBtn = actRow.createEl("button", {
          type: "button",
          cls: `bm-ct-btn ${isReady ? "" : "is-primary"}`.trim()
        });
        primaryBtn.appendChild(v07Core.icon("external", 13));
        primaryBtn.createSpan({ text: isReady ? "访问官网 / 更新" : tool.buttonLabel || "前往官网下载" });
        primaryBtn.onclick = () => openExternalUrlInSystemBrowser(tool.url);

        if (tool.homepageUrl) {
          const homeBtn = actRow.createEl("button", { type: "button", cls: "bm-ct-btn" });
          homeBtn.createSpan({ text: "项目主页 ↗" });
          homeBtn.onclick = () => openExternalUrlInSystemBrowser(tool.homepageUrl);
        }
        if (tool.extraUrl) {
          const extraBtn = actRow.createEl("button", { type: "button", cls: "bm-ct-btn" });
          extraBtn.createSpan({ text: `${tool.extraLabel || "配套组件"} ↗` });
          extraBtn.onclick = () => openExternalUrlInSystemBrowser(tool.extraUrl);
        }
      });

      shell.createDiv({
        cls: "bm-ct-foot",
        text: "说明：所有工具均属独立开源或官方软件，本程序仅提供官方直达链接与协议/接口联动，不包含任何第三方下载器或捆绑包。"
      });
    }

    onClose() {
      this.contentEl.empty();
    }
  }

  const modal = new CompanionToolsModal();
  modal.open();
  return modal;
}

module.exports = {
  TOOL_GROUPS,
  COMPANION_TOOLS,
  getCompanionTool,
  getToolsForCurrentPlatform,
  detectInstalledCompanionTools,
  openCompanionToolsModal
};
