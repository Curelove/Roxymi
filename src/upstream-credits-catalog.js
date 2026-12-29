"use strict";

/**
 * 上游开源项目、社区生态与灵感致谢清单
 * -------------------------------------------------------------------------
 * 双端共用（Obsidian 插件设置页 + 独立桌面端设置中心），
 * 仅列举本仓库实际集成、引用或借鉴交互灵感的真实上游项目与数据源，
 * 且每个具名项目均提供独立、经实测可达的官方直达链接。
 */

const { openExternalUrlInSystemBrowser } = require("./platform-env.js");

const UPSTREAM_CREDITS_GROUPS = Object.freeze([
  {
    id: "core-stack",
    title: "核心运行底座与图形引擎",
    items: [
      {
        name: "Obsidian Plugin API",
        license: "Obsidian",
        role: "跨平台 Markdown 知识库宿主环境与纯文本笔记插件接口",
        links: [{ label: "Obsidian 官网", url: "https://obsidian.md/" }]
      },
      {
        name: "Electron",
        license: "MIT",
        role: "Bangumi Manager Windows 独立桌面端应用外壳与跨进程窗口桥接",
        links: [{ label: "Electron 官网", url: "https://www.electronjs.org/" }]
      },
      {
        name: "Three.js",
        license: "MIT",
        role: "独立桌面端的 WebGL 渲染、环境光反射与镜头动画引擎",
        links: [{ label: "Three.js 官网", url: "https://threejs.org/" }]
      },
      {
        name: "@pixiv/three-vrm",
        license: "MIT",
        role: "开放式 3D 二次元 VRM 角色加载、MToon 着色、眨眼注视与骨骼物理引擎",
        links: [{ label: "GitHub 仓库", url: "https://github.com/pixiv/three-vrm" }]
      },
      {
        name: "打包与图标构建工具链",
        license: "MIT",
        role: "双端单包极速编译、Windows 安装包打包与原生多尺寸图标烧录",
        links: [
          { label: "esbuild", url: "https://esbuild.github.io/" },
          { label: "electron-builder", url: "https://github.com/electron-userland/electron-builder" },
          { label: "resedit", url: "https://github.com/jet2jet/resedit-js" }
        ]
      },
      {
        name: "Blender",
        license: "GPL",
        role: "独立桌面端的场景与模型制作工具",
        links: [{ label: "Blender 官网", url: "https://www.blender.org/" }]
      }
    ]
  },
  {
    id: "design-inspiration",
    title: "早期架构与交互灵感致谢",
    items: [
      {
        name: "Bangumi-to-obsidian-lite（@北漠海）",
        license: "Open Source",
        role: "早期 Obsidian 动画笔记库建档工作流与开源脚本启发",
        links: [{ label: "GitHub 仓库", url: "https://github.com/beimohai/Bangumi-to-obsidian-lite" }]
      },
      {
        name: "UP 主「一般の智人」",
        license: "教程启发",
        role: "早期《Obsidian + Bangumi 动画库搭建与实时追番教程》目录结构启发",
        links: [{ label: "原教程视频 (BV1w16dBhEKc)", url: "https://www.bilibili.com/video/BV1w16dBhEKc/" }]
      },
      {
        name: "RhineLabUI（空间视觉解构参考）",
        license: "开源参考",
        role: "早期三维档案卡盒层次、远景景深与抽出检阅交互灵感",
        links: [{ label: "GitHub 仓库", url: "https://github.com/LBEILC/RhineLabUI" }]
      },
      {
        name: "开源追番生态与多形态发布参考",
        license: "GPL / MIT",
        role: "跨平台二次元追番生态联动、主舞台直达收录与多形态发布分发参考",
        links: [
          { label: "Kazumi", url: "https://github.com/Predidit/Kazumi" },
          { label: "Animeko", url: "https://animeko.org/" },
          { label: "Seanime", url: "https://github.com/5rahim/seanime" },
          { label: "Taiga", url: "https://github.com/erengy/taiga" }
        ]
      }
    ]
  },
  {
    id: "data-and-ecosystem",
    title: "公开数据源与联动工具生态",
    items: [
      {
        name: "Bangumi（番组计划）与放送源映射",
        license: "公开 API / MIT",
        role: "核心动画、角色与游戏条目编目、进度、大众评分与多平台官方放送源映射数据",
        links: [
          { label: "Bangumi", url: "https://bgm.tv/" },
          { label: "bangumi-data", url: "https://github.com/bangumi-data/bangumi-data" }
        ]
      },
      {
        name: "跨语种四站评分与趋势接口",
        license: "公开接口",
        role: "四站跨语种评分对比、海外源建档兜底与历史评分趋势参考",
        links: [
          { label: "AniList", url: "https://anilist.co/" },
          { label: "MyAnimeList", url: "https://myanimelist.net/" },
          { label: "Jikan", url: "https://jikan.moe/" },
          { label: "Filmarks", url: "https://filmarks.com/" },
          { label: "Netaba", url: "https://netaba.re/" }
        ]
      },
      {
        name: "角色异译名与游戏典藏数据源",
        license: "社区数据",
        role: "角色异译名与萌点检索、PC 游戏与视觉小说多源建档支持",
        links: [
          { label: "萌娘百科", url: "https://zh.moegirl.org.cn/" },
          { label: "VNDB", url: "https://vndb.org/" },
          { label: "Steam", url: "https://store.steampowered.com/" },
          { label: "月幕 Galgame", url: "https://www.ymgal.games/" }
        ]
      },
      {
        name: "本地播放器联动生态",
        license: "播放器生态",
        role: "本地看番秒级进度同步（含弹弹play 官方远程访问 API）、断点续播与帧级空降",
        links: [
          { label: "弹弹play", url: "https://www.dandanplay.com/" },
          { label: "PotPlayer", url: "https://potplayer.tv/" },
          { label: "MPV", url: "https://mpv.io/installation/" },
          { label: "IINA", url: "https://iina.io/" },
          { label: "VLC", url: "https://www.videolan.org/vlc/" }
        ]
      },
      {
        name: "追更、切片与私有云盘联动生态",
        license: "开源生态",
        role: "自动追更下载、音视频原片切片、台词闪卡与私有云盘直连播放生态",
        links: [
          { label: "qBittorrent", url: "https://www.qbittorrent.org/" },
          { label: "Motrix", url: "https://motrix.app/" },
          { label: "FFmpeg", url: "https://ffmpeg.org/download.html" },
          { label: "Anki", url: "https://apps.ankiweb.net/" },
          { label: "Jellyfin", url: "https://jellyfin.org/downloads/" },
          { label: "OpenList", url: "https://github.com/OpenListTeam/OpenList/releases" }
        ]
      }
    ]
  },
  {
    id: "community-voice",
    title: "社区衍生素材与版权边界声明",
    items: [
      {
        name: "GPT-SoVITS 与 UP 主「独孤欲雪」洛琪希语音模型",
        license: "仅供学习 · 署名出处",
        role: "开源语音框架与社区洛琪希语音模型学习参考（本软件本体不捆绑任何受版权保护的声优权重，所有语音联动仅限非商用个人学习并严格保留出处署名）",
        links: [
          { label: "GPT-SoVITS", url: "https://github.com/RVC-Boss/GPT-SoVITS" },
          { label: "独孤欲雪 Shinowing_AI_model", url: "https://github.com/Shinowing/Shinowing_AI_model" }
        ]
      }
    ]
  }
]);

function getAllUpstreamCreditUrls() {
  const out = [];
  for (const g of UPSTREAM_CREDITS_GROUPS) {
    for (const item of g.items) {
      if (Array.isArray(item.links)) {
        for (const lk of item.links) {
          if (lk && lk.url) out.push({ group: g.id, name: item.name, label: lk.label, url: lk.url });
        }
      }
    }
  }
  return out;
}

function renderUpstreamCreditsSection(container, options = {}) {
  if (!container) return null;
  const openUrl =
    typeof options.openExternal === "function"
      ? options.openExternal
      : (url) => openExternalUrlInSystemBrowser(url);

  const card = container.createDiv({ cls: "bangumi-upstream-credits-card" });
  card.dataset.ui = "upstream-credits-panel";
  card.style.padding = "16px 18px";
  card.style.marginTop = "8px";
  card.style.marginBottom = "18px";
  card.style.borderRadius = "10px";
  card.style.border = "1px solid var(--bm7-line, var(--background-modifier-border))";
  card.style.background = "var(--bm7-surface-2, var(--background-secondary))";

  const head = card.createDiv();
  head.style.display = "flex";
  head.style.flexWrap = "wrap";
  head.style.alignItems = "baseline";
  head.style.justifyContent = "space-between";
  head.style.gap = "8px";
  head.style.marginBottom = "10px";

  const titleEl = head.createDiv({
    text: options.omitTitle ? "开源协议与致谢名录" : "上游开源项目与灵感致谢"
  });
  titleEl.style.fontSize = "14px";
  titleEl.style.fontWeight = "700";
  titleEl.style.color = "var(--bm7-ink, var(--text-normal))";

  const licTag = head.createSpan({ text: "本项目源码：MIT License" });
  licTag.style.fontSize = "11.5px";
  licTag.style.padding = "2px 8px";
  licTag.style.borderRadius = "5px";
  licTag.style.background = "var(--bm7-surface, var(--background-primary))";
  licTag.style.border = "1px solid var(--bm7-line, var(--background-modifier-border))";
  licTag.style.color = "var(--bm7-ink-2, var(--text-muted))";

  const intro = card.createDiv({
    text: "Bangumi Manager 的诞生离不开以下优秀的开源项目、公开数据接口与同好社区启发，点击各项链接均可直达对应官方主页或原教程页面。"
  });
  intro.style.fontSize = "12.5px";
  intro.style.lineHeight = "1.55";
  intro.style.color = "var(--bm7-ink-2, var(--text-muted))";
  intro.style.marginBottom = "12px";

  for (const group of UPSTREAM_CREDITS_GROUPS) {
    const grpEl = card.createDiv({ cls: "bangumi-credits-group" });
    grpEl.style.marginBottom = "14px";

    const grpTitle = grpEl.createDiv({ text: group.title });
    grpTitle.style.fontSize = "12.5px";
    grpTitle.style.fontWeight = "700";
    grpTitle.style.color = "var(--bm7-ink, var(--text-normal))";
    grpTitle.style.marginBottom = "7px";
    grpTitle.style.paddingBottom = "4px";
    grpTitle.style.borderBottom = "1px dashed var(--bm7-line, var(--background-modifier-border))";

    const listEl = grpEl.createDiv();
    listEl.style.display = "grid";
    listEl.style.gridTemplateColumns = "repeat(auto-fit, minmax(260px, 1fr))";
    listEl.style.gap = "8px";

    for (const item of group.items) {
      const row = listEl.createDiv({ cls: "bangumi-credit-item" });
      row.style.padding = "9px 11px";
      row.style.borderRadius = "8px";
      row.style.background = "var(--bm7-surface, var(--background-primary))";
      row.style.border = "1px solid var(--bm7-line, var(--background-modifier-border))";
      row.style.minWidth = "0";
      row.style.display = "flex";
      row.style.flexDirection = "column";
      row.style.gap = "4px";

      const topRow = row.createDiv();
      topRow.style.display = "flex";
      topRow.style.alignItems = "center";
      topRow.style.justifyContent = "space-between";
      topRow.style.gap = "6px";

      const links = Array.isArray(item.links) ? item.links.filter((l) => l && l.url) : [];
      if (links.length === 1) {
        const single = links[0];
        const linkBtn = topRow.createEl("button", {
          type: "button",
          text: `${item.name} ↗`
        });
        linkBtn.dataset.creditUrl = single.url;
        linkBtn.style.cssText =
          "padding:0;margin:0;border:none;background:transparent;box-shadow:none;height:auto;" +
          "font-size:12.5px;font-weight:700;color:var(--bm7-accent,var(--text-accent,var(--interactive-accent)));" +
          "cursor:pointer;text-align:left;line-height:1.35;";
        linkBtn.title = `${single.label} · ${single.url}`;
        linkBtn.onclick = (e) => {
          e.preventDefault();
          openUrl(single.url);
        };
      } else {
        const nameSpan = topRow.createSpan({ text: item.name });
        nameSpan.style.fontSize = "12.5px";
        nameSpan.style.fontWeight = "700";
        nameSpan.style.color = "var(--bm7-ink, var(--text-normal))";
      }

      if (item.license) {
        const badge = topRow.createSpan({ text: item.license });
        badge.style.fontSize = "10.5px";
        badge.style.padding = "1px 6px";
        badge.style.borderRadius = "4px";
        badge.style.background = "var(--bm7-surface-2, var(--background-secondary))";
        badge.style.color = "var(--bm7-ink-2, var(--text-muted))";
        badge.style.whiteSpace = "nowrap";
        badge.style.flexShrink = "0";
      }

      const roleEl = row.createDiv({ text: item.role });
      roleEl.style.fontSize = "11.8px";
      roleEl.style.lineHeight = "1.48";
      roleEl.style.color = "var(--bm7-ink-2, var(--text-muted))";
      roleEl.style.wordBreak = "break-word";

      if (links.length > 1) {
        const linkBar = row.createDiv({ cls: "bangumi-credit-links-row" });
        linkBar.style.display = "flex";
        linkBar.style.flexWrap = "wrap";
        linkBar.style.gap = "5px 10px";
        linkBar.style.marginTop = "2px";
        for (const lk of links) {
          const btn = linkBar.createEl("button", {
            type: "button",
            text: `${lk.label} ↗`
          });
          btn.dataset.creditUrl = lk.url;
          btn.style.cssText =
            "padding:1px 0;margin:0;border:none;border-bottom:1px dashed color-mix(in srgb,var(--bm7-accent,var(--text-accent,var(--interactive-accent))) 45%,transparent);" +
            "background:transparent;box-shadow:none;height:auto;border-radius:0;" +
            "font-size:11.8px;font-weight:600;color:var(--bm7-accent,var(--text-accent,var(--interactive-accent)));" +
            "cursor:pointer;line-height:1.35;";
          btn.title = lk.url;
          btn.onclick = (e) => {
            e.preventDefault();
            openUrl(lk.url);
          };
        }
      }
    }
  }

  const footer = card.createDiv({
    text: "声明：各上游项目、外部数据平台、第三方软件以及动画/游戏作品与角色形象的版权与商标均归各自所有者所有。"
  });
  footer.style.fontSize = "11.5px";
  footer.style.lineHeight = "1.5";
  footer.style.color = "var(--bm7-ink-3, var(--text-faint, var(--text-muted)))";
  footer.style.marginTop = "4px";

  return card;
}

module.exports = {
  UPSTREAM_CREDITS_GROUPS,
  getAllUpstreamCreditUrls,
  renderUpstreamCreditsSection
};
