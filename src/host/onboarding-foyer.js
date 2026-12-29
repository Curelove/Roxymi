"use strict";

const fs = require("fs");
const path = require("path");
const { setIcon } = require("./obsidian-shim.js");
const { buildSamplePreviewItems } = require("../onboarding-sample-service.js");

const OBSIDIAN_WORKSPACE_MARKERS = [
  "workspace.json",
  "workspace-mobile.json",
  "app.json",
  "appearance.json",
  "core-plugins.json",
  "community-plugins.json"
];

function hasRealObsidianTrace(vaultDir) {
  try {
    const obsDir = path.join(String(vaultDir || ""), ".obsidian");
    if (!obsDir || !fs.existsSync(obsDir)) return false;
    return OBSIDIAN_WORKSPACE_MARKERS.some((name) => fs.existsSync(path.join(obsDir, name)));
  } catch (_) {
    return false;
  }
}

function makeIconBox(parentEl, iconId, cls = "") {
  const span = parentEl.createSpan({ cls });
  setIcon(span, iconId);
  return span;
}

function renderOnboardingFoyer(hostEl, options = {}) {
  if (!hostEl) return;
  hostEl.empty();

  const recentRaw = Array.isArray(options.recentVaults) ? options.recentVaults : [];
  const existingRecents = recentRaw.filter((p) => {
    try {
      return Boolean(p) && fs.existsSync(p) && fs.statSync(p).isDirectory();
    } catch (_) {
      return false;
    }
  });

  const wrap = hostEl.createDiv("bm-foyer-wrap");
  wrap.createDiv({ cls: "bm-foyer-corner-marks", attr: { "aria-hidden": "true" } });

  const stage = wrap.createDiv("bm-foyer-stage");

  if (options.canReturn && typeof options.onReturnToActive === "function") {
    const retBar = stage.createDiv("bm-foyer-return-bar");
    const info = retBar.createDiv("bm-foyer-return-info");
    info.appendText("当前正在浏览：");
    info.createEl("strong", { text: options.activeLabel || "已打开的档案库" });
    const retBtn = retBar.createEl("button", {
      type: "button",
      cls: "bm-nd-btn"
    });
    makeIconBox(retBtn, "left");
    retBtn.createSpan({ text: "返回当前馆藏" });
    retBtn.addEventListener("click", () => options.onReturnToActive());
  }

  const grid = stage.createDiv("bm-foyer-grid");

  // ==================== Left Column: Brand Editorial + Single Sample Showcase ====================
  const hero = grid.createDiv("bm-foyer-hero");
  const kicker = hero.createDiv("bm-foyer-kicker");
  const bridge = typeof globalThis !== "undefined" ? globalThis.__BANGUMI_STANDALONE_BRIDGE__ : null;
  const appIconUrl =
    bridge?.getBundledAssetUrl?.(options.windowIcon === "tv-2" ? "window-icons/tv-2.png" : "window-icons/tv-1.png") ||
    bridge?.getBundledAssetUrl?.("app-icon.svg") ||
    bridge?.getBundledAssetUrl?.("app-icon-256.png");
  if (appIconUrl) {
    const kImg = kicker.createEl("img", {
      cls: "bm-foyer-kicker-icon",
      attr: { src: appIconUrl, alt: "", draggable: "false" }
    });
    kImg.onerror = () => {
      kImg.remove();
      const fb = kicker.createSpan();
      setIcon(fb, "sparkles");
      kicker.insertBefore(fb, kicker.firstChild);
    };
  } else {
    makeIconBox(kicker, "sparkles");
  }
  kicker.createSpan({ text: "私人番剧与原画典藏馆" });

  hero.createEl("h1", {
    cls: "bm-foyer-title",
    text: "把追过的番剧，安放进一座会呼吸的私人档案室"
  });
  hero.createEl("p", {
    cls: "bm-foyer-subtitle",
    text: "记下每一部的观看进度、帧级观片手札与多站评分心路，把封面、角色档案和画册留在自己手里；也可以从标题栏进入三维档案馆。"
  });

  // Single unified entry for Sample Preview (eliminates duplicate 3rd card on right!)
  const samples = buildSamplePreviewItems().slice(0, 3);
  const foliosStage = hero.createDiv("bm-foyer-folios-stage");
  foliosStage.dataset.onboardingAction = "sample-preview";
  foliosStage.setAttribute("role", "button");
  foliosStage.setAttribute("tabindex", "0");
  foliosStage.setAttribute("aria-label", "免建目录，先逛逛示例典藏馆");

  const pegbar = foliosStage.createDiv({ cls: "bm-foyer-pegbar", attr: { "aria-hidden": "true" } });
  pegbar.createSpan("bm-foyer-peg-hole");
  pegbar.createSpan("bm-foyer-peg-slot");
  pegbar.createSpan("bm-foyer-peg-hole");

  const fan = foliosStage.createDiv("bm-foyer-folios-fan");
  const posClasses = ["is-left", "is-center", "is-right"];
  samples.forEach((item, idx) => {
    const card = fan.createDiv(`bm-foyer-folio-card ${posClasses[idx] || ""}`.trim());
    const img = card.createEl("img");
    img.src = item.coverUrl || item.cover || "";
    img.alt = item.name || "示例原画";
    img.draggable = false;
  });

  const captionRow = foliosStage.createDiv("bm-foyer-folios-caption");
  const capLeft = captionRow.createDiv("bm-foyer-folios-cap-text");
  capLeft.createSpan({ cls: "bm-foyer-folios-tag", text: "免选目录试逛" });
  capLeft.createSpan({ text: "内置 3 部示例作品 · 不写入硬盘" });
  captionRow.createSpan({ cls: "bm-foyer-folios-cta", text: "先逛示例馆 →" });

  const traits = hero.createDiv("bm-foyer-traits");
  [
    { icon: "book-open", label: "Markdown 笔记与封面纯本地保存" },
    { icon: "layers", label: "追番管理与三维档案馆" },
    { icon: "folder-heart", label: "可随时与 Obsidian 仓库双向互通" }
  ].forEach((tr) => {
    const row = traits.createDiv("bm-foyer-trait");
    makeIconBox(row, tr.icon);
    row.createSpan({ text: tr.label });
  });

  // ==================== Right Column: Recent Resume + Clear 1-of-2 Forked Doors ====================
  const rightCol = grid.createDiv("bm-foyer-actions-col");

  const statusBanner = rightCol.createDiv("bm-foyer-status-banner");
  statusBanner.hidden = true;

  const setBanner = (kind, message, retryAction = null) => {
    statusBanner.empty();
    if (!kind) {
      statusBanner.hidden = true;
      statusBanner.className = "bm-foyer-status-banner";
      return;
    }
    statusBanner.hidden = false;
    statusBanner.className = `bm-foyer-status-banner is-${kind}`;
    statusBanner.createSpan({ text: message });
    if (kind === "error") {
      const btnRow = statusBanner.createDiv({ attr: { style: "display:inline-flex;gap:6px;" } });
      if (typeof retryAction === "function") {
        const retryBtn = btnRow.createEl("button", { type: "button", cls: "bm-nd-btn", text: "重新选择目录" });
        retryBtn.addEventListener("click", () => retryAction());
      }
      const dismissBtn = btnRow.createEl("button", { type: "button", cls: "bm-nd-btn", text: "收起" });
      dismissBtn.addEventListener("click", () => setBanner(""));
    }
  };

  let busy = false;
  const interactiveButtons = [];
  const setBusy = (nextBusy, loadingLabel = "") => {
    busy = Boolean(nextBusy);
    interactiveButtons.forEach((b) => {
      b.disabled = busy;
    });
    foliosStage.classList.toggle("is-busy", busy);
    if (busy) {
      setBanner("loading", loadingLabel || "正在唤醒档案库，请稍候…");
    }
  };

  const runAction = async (label, fn, retryFn = null) => {
    if (busy) return;
    setBusy(true, label);
    try {
      await fn();
    } catch (err) {
      setBusy(false);
      setBanner("error", `未能打开所选目录：${err?.message || err}`, retryFn);
      return;
    }
    setBusy(false);
  };

  // Recent vaults quick-resume panel (shown cleanly above the fork when available)
  if (existingRecents.length > 0) {
    const recentPanel = rightCol.createDiv("bm-foyer-recent-panel");
    const head = recentPanel.createDiv("bm-foyer-section-head");
    head.createSpan({ text: "继续上次的档案库" });
    head.createSpan({ text: `${existingRecents.length} 个` });

    const listEl = recentPanel.createDiv("bm-foyer-recent-list");
    existingRecents.slice(0, 3).forEach((vaultDir) => {
      const row = listEl.createDiv("bm-foyer-recent-row");
      const openBtn = row.createEl("button", { type: "button", cls: "bm-foyer-recent-open" });
      openBtn.title = vaultDir;
      makeIconBox(openBtn, "folder-open", "bm-foyer-recent-ico");

      const meta = openBtn.createDiv("bm-foyer-recent-meta");
      const nameLine = meta.createDiv("bm-foyer-recent-name-line");
      nameLine.createSpan({
        cls: "bm-foyer-recent-name",
        text: path.basename(vaultDir) || vaultDir
      });
      if (hasRealObsidianTrace(vaultDir)) {
        nameLine.createSpan({ cls: "bm-foyer-recent-obs-tag", text: "Obsidian 互通" });
      }
      meta.createDiv({ cls: "bm-foyer-recent-path", text: vaultDir });

      openBtn.addEventListener("click", () => {
        runAction(`正在进入「${path.basename(vaultDir) || vaultDir}」…`, async () => {
          if (typeof options.onOpenRecent === "function") {
            await options.onOpenRecent(vaultDir);
          }
        });
      });
      interactiveButtons.push(openBtn);

      if (typeof options.onRemoveRecent === "function") {
        const rmBtn = row.createEl("button", {
          type: "button",
          cls: "bm-foyer-recent-remove",
          title: "从最近列表移除（不会删除电脑里的文件）",
          attr: { "aria-label": "从最近列表移除" }
        });
        setIcon(rmBtn, "x");
        rmBtn.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          await options.onRemoveRecent(vaultDir);
        });
      }
    });
  }

  // Explicit 1-of-2 Mutually Exclusive Fork Container
  const forkSection = rightCol.createDiv("bm-foyer-fork-section");
  const forkHead = forkSection.createDiv("bm-foyer-fork-head");
  const forkHeadLeft = forkHead.createDiv("bm-foyer-fork-head-left");
  forkHeadLeft.createSpan({
    cls: "bm-foyer-fork-label",
    text: existingRecents.length > 0 ? "或改用其他档案库" : "选择一种方式开启你的档案库"
  });
  forkHeadLeft.createSpan({ cls: "bm-foyer-fork-pill", text: "二选一" });
  forkHead.createSpan({
    cls: "bm-foyer-fork-sub",
    text: "任选一扇门即可直接进入，无需按顺序完成"
  });

  const forkGrid = forkSection.createDiv("bm-foyer-fork-grid");

  const makeDoor = ({ action, cls, badge, icon, title, desc, cta, onClick }) => {
    const btn = forkGrid.createEl("button", {
      type: "button",
      cls: `bm-foyer-door-card ${cls || ""}`.trim()
    });
    btn.dataset.onboardingAction = action;

    const topRow = btn.createDiv("bm-foyer-door-top");
    makeIconBox(topRow, icon, "bm-foyer-door-ico");
    topRow.createSpan({ cls: "bm-foyer-door-badge", text: badge });

    btn.createDiv({ cls: "bm-foyer-door-title", text: title });
    btn.createDiv({ cls: "bm-foyer-door-desc", text: desc });

    const foot = btn.createDiv("bm-foyer-door-foot");
    foot.createSpan({ cls: "bm-foyer-door-cta", text: cta });
    makeIconBox(foot, "right", "bm-foyer-choice-arrow");

    btn.addEventListener("click", onClick);
    interactiveButtons.push(btn);
    return btn;
  };

  const triggerExisting = () =>
    runAction("正在读取所选档案目录…", async () => {
      if (typeof options.onPickExisting === "function") {
        await options.onPickExisting();
      }
    }, triggerExisting);

  const triggerCreateNew = () =>
    runAction("正在建立个人番剧档案库…", async () => {
      if (typeof options.onCreateNew === "function") {
        await options.onCreateNew();
      }
    }, triggerCreateNew);

  const triggerSample = () =>
    runAction("正在布置示例典藏馆…", async () => {
      if (typeof options.onOpenSample === "function") {
        await options.onOpenSample();
      }
    });

  makeDoor({
    action: "open-existing",
    cls: "is-existing",
    badge: "已有文件夹 / 老用户",
    icon: "folder-open",
    title: "打开已有仓库或目录",
    desc: "选中原本存放番剧笔记的文件夹或 Obsidian 仓库，自动接管封面与进度并保持双向互通。",
    cta: "选择已有目录",
    onClick: triggerExisting
  });

  const orDivider = forkGrid.createDiv({ cls: "bm-foyer-fork-or", attr: { "aria-hidden": "true" } });
  orDivider.createSpan({ cls: "bm-foyer-fork-or-badge", text: "或" });

  makeDoor({
    action: "create-new",
    cls: "is-create",
    badge: "从零开始 / 新用户",
    icon: "plus",
    title: "新建我的私人档案库",
    desc: "挑选一个空白位置，程序自动整理好笔记与封面结构，零配置开馆直接搜番记录。",
    cta: "选位置新建",
    onClick: triggerCreateNew
  });

  // Subtle drag & drop + alternative tour hint footer
  const dropHint = rightCol.createDiv("bm-foyer-drop-whisper");
  makeIconBox(dropHint, "folder", "bm-foyer-drop-ico");
  const dropText = dropHint.createSpan();
  dropText.appendText("也可以直接把电脑里的档案文件夹拖进此窗口打开。");
  const quickSampleBtn = dropHint.createEl("button", {
    type: "button",
    cls: "bm-foyer-inline-sample-link",
    text: "先不选目录，逛示例馆 →"
  });
  quickSampleBtn.addEventListener("click", triggerSample);
  interactiveButtons.push(quickSampleBtn);

  foliosStage.addEventListener("click", triggerSample);
  foliosStage.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      triggerSample();
    }
  });

  // Folder Drag & Drop directly onto the foyer
  wrap.addEventListener("dragover", (ev) => {
    if (busy) return;
    if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes("Files")) {
      ev.preventDefault();
      wrap.classList.add("is-drag-over");
    }
  });
  wrap.addEventListener("dragleave", (ev) => {
    if (!wrap.contains(ev.relatedTarget)) {
      wrap.classList.remove("is-drag-over");
    }
  });
  wrap.addEventListener("drop", (ev) => {
    wrap.classList.remove("is-drag-over");
    if (busy) return;
    const files = Array.from(ev.dataTransfer?.files || []);
    const firstPath = files[0]?.path ? String(files[0].path) : "";
    if (!firstPath) return;
    ev.preventDefault();
    try {
      if (fs.existsSync(firstPath) && fs.statSync(firstPath).isDirectory()) {
        runAction(`正在打开「${path.basename(firstPath)}」…`, async () => {
          if (typeof options.onOpenRecent === "function") {
            await options.onOpenRecent(firstPath);
          }
        });
      } else {
        setBanner("error", "请拖入一个文件夹作为档案库根目录，而不是单个文件。");
      }
    } catch (err) {
      setBanner("error", `无法读取拖入的路径：${err?.message || err}`);
    }
  });
}

module.exports = {
  renderOnboardingFoyer,
  hasRealObsidianTrace
};
