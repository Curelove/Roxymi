"use strict";

const { Notice, setIcon, syncOverlayThemeAttrs } = require("./obsidian-shim.js");
const noteUtils = require("../note-utils.js");
const { openExternalUrlInSystemBrowser } = require("../platform-env.js");

let activeDrawerInstance = null;

function resolveVaultImageUrl(app, rawTarget, sourcePath) {
  const clean = String(rawTarget || "")
    .trim()
    .replace(/^!\[\[|\]\]$/g, "")
    .replace(/^\[\[|\]\]$/g, "")
    .split("|")[0]
    .trim();
  if (!clean) return "";
  if (/^(?:https?:|data:|blob:|bm-vault:|bm-fs:)/i.test(clean)) return clean;

  const dest = app?.metadataCache?.getFirstLinkpathDest?.(clean, sourcePath || "");
  if (dest && app?.vault?.getResourcePath) {
    return app.vault.getResourcePath(dest);
  }
  const direct = app?.vault?.getAbstractFileByPath?.(clean);
  if (direct && app?.vault?.getResourcePath) {
    return app.vault.getResourcePath(direct);
  }
  if (app?.vault?.adapter?.getResourcePath) {
    return app.vault.adapter.getResourcePath(clean);
  }
  return "";
}

function cleanFieldText(raw) {
  return String(noteUtils.cleanValue ? noteUtils.cleanValue(raw) : raw || "").trim();
}

function formatRecordDateDisplay(raw) {
  const s = cleanFieldText(raw);
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return s;
}

function isNoiseMetaValue(key, val) {
  const v = cleanFieldText(val);
  if (!v) return true;
  if (["无", "未设置", "未设置下载路径", "未评分", "暂无"].includes(v)) return true;
  if (key === "cover" || key === "cssclasses" || key === "tags") return true;
  if (key === "BGM链接" || key === "Netaba链接") return true;
  return false;
}

function extractEpisodeHint(str, fallbackEp) {
  const m = String(str || "").match(/(?:\[EP|EP|第\s*)(\d{1,4})(?:\s*[话集話\]])?/i);
  if (m) return Math.max(1, parseInt(m[1], 10));
  return fallbackEp;
}

function openImageLightbox(doc, src, alt) {
  if (!doc || !doc.body || !src) return;
  const overlay = doc.createElement("div");
  overlay.className = "bm-nd-lightbox";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", alt || "图片预览");
  const img = doc.createElement("img");
  img.src = src;
  img.alt = alt || "";
  overlay.appendChild(img);

  const closeBox = () => {
    doc.removeEventListener("keydown", onEsc, true);
    overlay.remove();
  };
  const onEsc = (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      closeBox();
    }
  };
  overlay.addEventListener("click", closeBox);
  doc.addEventListener("keydown", onEsc, true);
  doc.body.appendChild(overlay);
}

function appendInlineMarkdown(parentEl, rawText, ctx) {
  const text = String(rawText || "");
  const tokenRe =
    /(!\[\[[^\]]+\]\]|\[\[[^\]]+\]\]|\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\b\d{1,2}:\d{2}(?::\d{2})?\b)/g;

  let lastIdx = 0;
  for (const m of text.matchAll(tokenRe)) {
    const idx = m.index ?? 0;
    if (idx > lastIdx) {
      parentEl.appendChild(document.createTextNode(text.slice(lastIdx, idx)));
    }
    const tok = m[0];

    if (tok.startsWith("![[") && tok.endsWith("]]")) {
      const inner = tok.slice(3, -2);
      const [target, sizeHint] = inner.split("|");
      const imgUrl = resolveVaultImageUrl(ctx.app, target, ctx.file.path);
      if (imgUrl) {
        const img = parentEl.createEl("img", { cls: "bm-nd-inline-img" });
        img.src = imgUrl;
        img.alt = target.trim();
        img.loading = "lazy";
        if (sizeHint && /^\d+$/.test(sizeHint.trim())) {
          img.style.maxWidth = `${Math.min(420, Number(sizeHint.trim()))}px`;
        }
        img.addEventListener("click", (ev) => {
          ev.stopPropagation();
          openImageLightbox(parentEl.ownerDocument, imgUrl, img.alt);
        });
      } else {
        parentEl.createSpan({ cls: "bm-nd-missing-embed", text: `[图片: ${target.trim()}]` });
      }
    } else if (tok.startsWith("[[") && tok.endsWith("]]")) {
      const inner = tok.slice(2, -2);
      const [targetRaw, aliasRaw] = inner.split("|");
      const target = String(targetRaw || "").trim();
      const label = String(aliasRaw || target || "").trim();
      const linkBtn = parentEl.createEl("button", {
        type: "button",
        cls: "bm-nd-wikilink",
        text: label
      });
      linkBtn.addEventListener("click", async () => {
        const ok = await ctx.app?.workspace?.openLinkText?.(target, ctx.file.path, false);
        if (!ok) new Notice(`未找到笔记：${target}`);
      });
    } else if (tok.startsWith("[") && tok.includes("](") && tok.endsWith(")")) {
      const splitAt = tok.indexOf("](");
      const label = tok.slice(1, splitAt);
      const href = tok.slice(splitAt + 2, -1).trim();
      const a = parentEl.createEl("a", {
        cls: "bm-nd-ext-link",
        text: label,
        attr: { href: "#" }
      });
      a.addEventListener("click", async (ev) => {
        ev.preventDefault();
        if (/^https?:\/\//i.test(href)) {
          openExternalUrlInSystemBrowser(href);
        } else if (/^file:\/\//i.test(href)) {
          try {
            const decoded = decodeURIComponent(href.replace(/^file:\/\/\/?/i, ""));
            const targetPath = /^[A-Za-z]:/.test(decoded) ? decoded : "/" + decoded;
            await noteUtils.openLocalPathSafely(targetPath);
          } catch (_) {}
        } else {
          await ctx.app?.workspace?.openLinkText?.(href, ctx.file.path, false);
        }
      });
    } else if (tok.startsWith("`") && tok.endsWith("`")) {
      parentEl.createEl("code", { cls: "bm-nd-code-inline", text: tok.slice(1, -1) });
    } else if (tok.startsWith("**") && tok.endsWith("**")) {
      const strong = parentEl.createEl("strong");
      strong.textContent = tok.slice(2, -2);
    } else if (tok.startsWith("*") && tok.endsWith("*")) {
      const em = parentEl.createEl("em");
      em.textContent = tok.slice(1, -1);
    } else if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(tok)) {
      const tsBtn = parentEl.createEl("button", {
        type: "button",
        cls: "bm-nd-timecode-btn",
        text: `▶ ${tok}`,
        title: `从 ${tok} 开始播放`
      });
      tsBtn.addEventListener("click", () => {
        ctx.onClickTimecode(tok, ctx.currentEpisode);
      });
    } else {
      parentEl.appendChild(document.createTextNode(tok));
    }

    lastIdx = idx + tok.length;
  }

  if (lastIdx < text.length) {
    parentEl.appendChild(document.createTextNode(text.slice(lastIdx)));
  }
}

function renderFrontmatterDossier(hostEl, fields, ctx) {
  const fmCard = hostEl.createDiv("bm-nd-frontmatter-card");
  const coverVal = cleanFieldText(fields.cover);
  const coverUrl = coverVal ? resolveVaultImageUrl(ctx.app, coverVal, ctx.file.path) : "";
  if (coverUrl) {
    const coverWrap = fmCard.createDiv("bm-nd-fm-cover-wrap");
    const img = coverWrap.createEl("img", { cls: "bm-nd-fm-cover" });
    img.src = coverUrl;
    img.alt = cleanFieldText(fields.中文名 || fields.角色中文名) || ctx.file.basename;
    img.style.cursor = "zoom-in";
    img.addEventListener("click", () => openImageLightbox(hostEl.ownerDocument, coverUrl, img.alt));
  }

  const mainCol = fmCard.createDiv("bm-nd-fm-main");

  const titleName =
    cleanFieldText(fields.中文名 || fields.角色中文名 || fields.游戏名称) || ctx.file.basename || "";
  const origName = cleanFieldText(fields.日文名 || fields.角色原名 || fields.原名);
  const yearVal = cleanFieldText(fields.开播年份);
  const seasonVal = cleanFieldText(fields.开播季度);
  const subParts = [origName, yearVal && seasonVal ? `${yearVal} · ${seasonVal}` : yearVal || seasonVal].filter(Boolean);

  const heading = mainCol.createDiv("bm-nd-fm-heading");
  heading.createDiv({ cls: "bm-nd-fm-title", text: titleName });
  if (subParts.length > 0) {
    heading.createDiv({ cls: "bm-nd-fm-subtitle", text: subParts.join(" · ") });
  }

  // Up to 4 high-signal badges
  const badgesRow = mainCol.createDiv("bm-nd-fm-badges");
  const watchState = cleanFieldText(fields.观看状态 || fields.status);
  if (watchState) {
    badgesRow.createSpan({ cls: "bm-nd-fm-badge is-accent", text: watchState });
  }
  const { resolvePersonalScore, LEGACY_USER_SCORES } = require("../note-utils.js");
  const myScore = resolvePersonalScore(fields) ?? cleanFieldText(fields.个人喜爱度评分);
  if (myScore && !["未评分", "无"].includes(myScore)) {
    badgesRow.createSpan({ cls: "bm-nd-fm-badge", text: `我的评分 ${myScore}` });
  }
  const bgmScore = cleanFieldText(fields.BGM评分);
  if (bgmScore && !["无", "0"].includes(bgmScore)) {
    badgesRow.createSpan({ cls: "bm-nd-fm-badge", text: `Bangumi ${bgmScore}` });
  }
  const totalEp = cleanFieldText(fields.总集数);
  if (totalEp && totalEp !== "0") {
    badgesRow.createSpan({ cls: "bm-nd-fm-badge", text: `共 ${totalEp} 话` });
  }
  if (badgesRow.childElementCount === 0) {
    badgesRow.remove();
  }

  // Compact borderless 2-column metadata grid (skipping noisy fields)
  const metaKeys = [
    ["制作公司", "制作"],
    ["监督", "监督"],
    ["音乐", "音乐"],
    ["改编类型", "类型"],
    ["代表作品", "作品"],
    ["记录日期", "建档日期"]
  ];
  const shown = new Set([...LEGACY_USER_SCORES, "我的评分已清除", "中文名", "日文名", "角色中文名", "角色原名", "原名", "开播年份", "开播季度", "观看状态", "status", "我的评分", "个人喜爱度评分", "BGM评分", "总集数"]);
  const kvPairs = [];

  for (const [k, label] of metaKeys) {
    if (!isNoiseMetaValue(k, fields[k])) {
      const rawVal = k === "记录日期" ? formatRecordDateDisplay(fields[k]) : cleanFieldText(fields[k]);
      kvPairs.push([label, rawVal]);
      shown.add(k);
    }
  }
  for (const [k, v] of Object.entries(fields)) {
    if (shown.has(k) || isNoiseMetaValue(k, v)) continue;
    kvPairs.push([k, cleanFieldText(v)]);
  }

  if (kvPairs.length > 0) {
    const grid = mainCol.createDiv("bm-nd-fm-grid");
    kvPairs.slice(0, 8).forEach(([label, val]) => {
      const kv = grid.createDiv("bm-nd-fm-kv");
      kv.createSpan({ cls: "bm-nd-fm-key", text: label });
      kv.createSpan({ cls: "bm-nd-fm-val", text: val, title: val });
    });
  }

  // Restrained tags row (filter out boilerplate "bangumi" if other tags exist, collapse > 5)
  const rawTags = cleanFieldText(fields.tags);
  if (rawTags) {
    const tokens = rawTags
      .split(/[,，\s]+/)
      .map((t) => t.trim().replace(/^#/, ""))
      .filter(Boolean);
    const filtered = tokens.length > 1 ? tokens.filter((t) => t.toLowerCase() !== "bangumi") : tokens;
    if (filtered.length > 0) {
      const tagsWrap = mainCol.createDiv("bm-nd-fm-tags");
      const maxVisible = 5;
      let expanded = false;
      const paintTags = () => {
        tagsWrap.empty();
        const visible = expanded ? filtered : filtered.slice(0, maxVisible);
        visible.forEach((t) => {
          tagsWrap.createSpan({ cls: "bm-nd-fm-tag", text: `#${t}` });
        });
        if (!expanded && filtered.length > maxVisible) {
          const moreBtn = tagsWrap.createEl("button", {
            type: "button",
            cls: "bm-nd-fm-tag-more",
            text: `+${filtered.length - maxVisible} 个标签`
          });
          moreBtn.addEventListener("click", () => {
            expanded = true;
            paintTags();
          });
        }
      };
      paintTags();
    }
  }
}

function renderMarkdownDocument(hostEl, rawContent, ctx) {
  hostEl.empty();
  const text = String(rawContent || "");
  const fm = noteUtils.parseFrontmatter(text);
  let body = text;

  if (fm) {
    body = text.slice(fm.full.length).replace(/^\r?\n/, "");
    renderFrontmatterDossier(hostEl, fm.fields || {}, ctx);
  }

  // Strip HTML comments cleanly so internal hints don't leak into reading view
  body = body.replace(/<!--[\s\S]*?-->/g, "");

  const bodyEl = hostEl.createDiv("bm-nd-md-body");
  const lines = body.split(/\r?\n/);
  let i = 0;
  let currentEpisode = 1;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Handle plugin-generated HTML blocks (<div class="bangumi-netaba-controls"> / <iframe>) gracefully
    if (/^<div\b/i.test(trimmed)) {
      const htmlLines = [trimmed];
      let openDivs = (trimmed.match(/<div\b/gi) || []).length - (trimmed.match(/<\/div>/gi) || []).length;
      i++;
      while (i < lines.length && openDivs > 0) {
        const nextLine = lines[i].trim();
        htmlLines.push(nextLine);
        openDivs += (nextLine.match(/<div\b/gi) || []).length - (nextLine.match(/<\/div>/gi) || []).length;
        i++;
      }
      const blockHtml = htmlLines.join(" ");
      const iframeM = blockHtml.match(/<iframe[^>]*\bsrc=["']([^"']+)["']/i);
      if (iframeM && /^https?:\/\//i.test(iframeM[1])) {
        const extUrl = iframeM[1];
        const card = bodyEl.createDiv("bm-nd-embed-link-card");
        const meta = card.createDiv("bm-nd-embed-link-meta");
        meta.createDiv({
          cls: "bm-nd-embed-link-title",
          text: extUrl.includes("netaba") ? "Netaba 评分趋势图（外部网页）" : "嵌入式网页内容"
        });
        meta.createDiv({ cls: "bm-nd-embed-link-sub", text: extUrl });
        const openBtn = card.createEl("button", {
          type: "button",
          cls: "bm-nd-btn",
          text: "在浏览器打开 ↗"
        });
        openBtn.addEventListener("click", () => openExternalUrlInSystemBrowser(extUrl));
      }
      continue;
    }

    if (/^<iframe\b[^>]*\bsrc=["']([^"']+)["']/i.test(trimmed)) {
      const iframeM = trimmed.match(/src=["']([^"']+)["']/i);
      if (iframeM && /^https?:\/\//i.test(iframeM[1])) {
        const extUrl = iframeM[1];
        const card = bodyEl.createDiv("bm-nd-embed-link-card");
        const meta = card.createDiv("bm-nd-embed-link-meta");
        meta.createDiv({ cls: "bm-nd-embed-link-title", text: "嵌入式网页参考" });
        meta.createDiv({ cls: "bm-nd-embed-link-sub", text: extUrl });
        const openBtn = card.createEl("button", { type: "button", cls: "bm-nd-btn", text: "在浏览器打开 ↗" });
        openBtn.addEventListener("click", () => openExternalUrlInSystemBrowser(extUrl));
      }
      i++;
      continue;
    }

    // Code block
    if (trimmed.startsWith("```")) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const pre = bodyEl.createEl("pre", { cls: "bm-nd-code-block" });
      pre.createEl("code", { text: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      bodyEl.createEl("hr", { cls: "bm-nd-hr" });
      i++;
      continue;
    }

    // Heading
    const headingM = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingM) {
      const level = headingM[1].length;
      const titleText = headingM[2].trim();
      currentEpisode = extractEpisodeHint(titleText, currentEpisode);
      const hEl = bodyEl.createEl(`h${level}`, { cls: `bm-nd-h bm-nd-h${level}` });
      appendInlineMarkdown(hEl, titleText, { ...ctx, currentEpisode });
      i++;
      continue;
    }

    // Markdown Table
    if (trimmed.startsWith("|") && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|/.test(lines[i + 1])) {
      const tableLines = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const parseCells = (rowStr) =>
        rowStr
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const headers = parseCells(tableLines[0]);
      const table = bodyEl.createEl("table", { cls: "bm-nd-table" });
      const thead = table.createEl("thead");
      const hr = thead.createEl("tr");
      headers.forEach((hd) => hr.createEl("th", { text: hd }));
      const tbody = table.createEl("tbody");
      for (let r = 2; r < tableLines.length; r++) {
        const rowEl = tbody.createEl("tr");
        const cells = parseCells(tableLines[r]);
        headers.forEach((_, idx) => {
          const td = rowEl.createEl("td");
          appendInlineMarkdown(td, cells[idx] || "", { ...ctx, currentEpisode });
        });
      }
      continue;
    }

    // Blockquote / Callout
    if (trimmed.startsWith(">")) {
      const qLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      const bq = bodyEl.createEl("blockquote", { cls: "bm-nd-quote" });
      let quoteEp = currentEpisode;
      qLines.forEach((ql, qIdx) => {
        const calloutM = qIdx === 0 ? ql.match(/^\[!([^\]|]+)(?:\|[^\]]*)?\][+-]?\s*(.*)$/) : null;
        if (calloutM) {
          const calloutBody = (calloutM[2] || "").trim();
          const calloutKind = (calloutM[1] || "").trim();
          quoteEp = extractEpisodeHint(calloutBody, quoteEp);
          const headingText = calloutBody || (calloutKind.toLowerCase() === "bookinfo" ? "" : calloutKind);
          if (headingText) {
            const ch = bq.createDiv("bm-nd-quote-title");
            ch.style.fontWeight = "700";
            ch.style.marginBottom = "4px";
            appendInlineMarkdown(ch, headingText, { ...ctx, currentEpisode: quoteEp });
          }
          return;
        }
        quoteEp = extractEpisodeHint(ql, quoteEp);
        if (!ql) return;
        const p = bq.createDiv("bm-nd-quote-line");
        appendInlineMarkdown(p, ql, { ...ctx, currentEpisode: quoteEp });
      });
      continue;
    }

    // List items
    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const isOrdered = /^\d+\.\s+/.test(trimmed);
      const listEl = bodyEl.createEl(isOrdered ? "ol" : "ul", { cls: "bm-nd-list" });
      while (i < lines.length) {
        const cur = lines[i].trim();
        const itemMatch = isOrdered ? cur.match(/^\d+\.\s+(.+)$/) : cur.match(/^[-*+]\s+(.+)$/);
        if (!itemMatch) break;
        const li = listEl.createEl("li");
        const liEp = extractEpisodeHint(itemMatch[1], currentEpisode);
        appendInlineMarkdown(li, itemMatch[1], { ...ctx, currentEpisode: liEp });
        i++;
      }
      continue;
    }

    // Paragraph (preserve line breaks)
    const pLines = [trimmed];
    i++;
    while (i < lines.length) {
      const nxt = lines[i].trim();
      if (
        !nxt ||
        nxt.startsWith("#") ||
        nxt.startsWith(">") ||
        nxt.startsWith("```") ||
        nxt.startsWith("|") ||
        /^<(?:div|iframe)\b/i.test(nxt) ||
        /^[-*+]\s+/.test(nxt) ||
        /^\d+\.\s+/.test(nxt) ||
        /^(?:-{3,}|\*{3,}|_{3,})$/.test(nxt)
      ) {
        break;
      }
      pLines.push(nxt);
      i++;
    }
    const pEl = bodyEl.createEl("p", { cls: "bm-nd-p" });
    pLines.forEach((pl, pIdx) => {
      if (pIdx > 0) pEl.createEl("br");
      const lineEp = extractEpisodeHint(pl, currentEpisode);
      appendInlineMarkdown(pEl, pl, { ...ctx, currentEpisode: lineEp });
    });
  }
}

class NoteViewerDrawer {
  constructor(app, options = {}) {
    this.app = app;
    this.getPlugin = typeof options.getPlugin === "function" ? options.getPlugin : () => null;
    this.getController = typeof options.getController === "function" ? options.getController : () => null;
    this.file = null;
    this.mode = "read";
    this.rawContent = "";
    this.draftContent = "";
    this.dirty = false;
    this._pendingLeaveAction = null;
    this.backdropEl = null;
    this.drawerEl = null;
    this._dirtyBarEl = null;
    this._onKeyDown = null;
  }

  isOpen() {
    return Boolean(this.drawerEl && this.drawerEl.isConnected);
  }

  syncThemeAttrs() {
    if (!this.drawerEl || typeof document === "undefined") return;
    syncOverlayThemeAttrs(this.drawerEl, document);
  }

  async openFile(file) {
    if (!file || typeof document === "undefined" || !document.body) return;
    if (activeDrawerInstance && activeDrawerInstance !== this) {
      activeDrawerInstance.close({ force: true });
    }
    if (this.isOpen() && this.dirty && this.file && this.file.path !== file.path) {
      this._promptUnsavedLeave(() => this._loadAndOpen(file));
      return;
    }
    await this._loadAndOpen(file);
  }

  async _loadAndOpen(file) {
    activeDrawerInstance = this;
    this.file = file;
    this.mode = "read";
    this.dirty = false;
    this._pendingLeaveAction = null;
    this.rawContent = await this.app.vault.read(file).catch(() => "");
    this.draftContent = this.rawContent;

    if (!this.backdropEl) {
      this._mountDom();
    }
    this.syncThemeAttrs();
    this._renderAll();
  }

  async reloadFromDiskIfClean() {
    if (!this.isOpen() || !this.file || this.dirty || this.mode !== "read") return false;
    const nextText = await this.app?.vault?.read?.(this.file).catch(() => null);
    if (typeof nextText !== "string" || nextText === this.rawContent) return false;
    this.rawContent = nextText;
    this.draftContent = nextText;
    this._renderAll();
    return true;
  }

  _mountDom() {
    this.backdropEl = document.createElement("div");
    this.backdropEl.className = "bm-note-drawer-backdrop";
    this.backdropEl.addEventListener("click", (ev) => {
      if (ev.target === this.backdropEl) this.close();
    });

    this.drawerEl = document.createElement("aside");
    this.drawerEl.className = "bm-note-drawer bm7-root";
    this.drawerEl.setAttribute("role", "dialog");
    this.drawerEl.setAttribute("aria-label", "手札档案阅读与编辑");

    this.backdropEl.appendChild(this.drawerEl);
    document.body.appendChild(this.backdropEl);

    this._onKeyDown = (ev) => {
      if (document.querySelector(".bm-nd-lightbox")) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.close();
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s" && this.mode === "edit") {
        ev.preventDefault();
        this._saveDraft();
      }
    };
    document.addEventListener("keydown", this._onKeyDown, true);
  }

  _promptUnsavedLeave(onProceed) {
    this._pendingLeaveAction = onProceed;
    this._renderDirtyPromptBar();
  }

  _renderDirtyPromptBar() {
    if (!this._dirtyBarEl) return;
    this._dirtyBarEl.empty();
    if (typeof this._pendingLeaveAction !== "function" || !this.dirty) {
      this._dirtyBarEl.hidden = true;
      return;
    }
    this._dirtyBarEl.hidden = false;
    this._dirtyBarEl.createSpan({ text: "手札原文有尚未保存的修改，确定离开编辑吗？" });
    const acts = this._dirtyBarEl.createDiv("bm-nd-dirty-actions");

    const saveGoBtn = acts.createEl("button", { type: "button", cls: "bm-nd-btn is-accent", text: "保存并继续" });
    saveGoBtn.addEventListener("click", async () => {
      const nextAction = this._pendingLeaveAction;
      this._pendingLeaveAction = null;
      await this._saveDraft();
      if (typeof nextAction === "function") await nextAction();
    });

    const discardBtn = acts.createEl("button", { type: "button", cls: "bm-nd-btn", text: "放弃修改" });
    discardBtn.addEventListener("click", async () => {
      const nextAction = this._pendingLeaveAction;
      this._pendingLeaveAction = null;
      this.draftContent = this.rawContent;
      this.dirty = false;
      if (typeof nextAction === "function") await nextAction();
    });

    const stayBtn = acts.createEl("button", { type: "button", cls: "bm-nd-btn", text: "留在此页" });
    stayBtn.addEventListener("click", () => {
      this._pendingLeaveAction = null;
      this._renderDirtyPromptBar();
    });
  }

  _renderAll() {
    if (!this.drawerEl || !this.file) return;
    this.syncThemeAttrs();
    this.drawerEl.empty();

    const ctrl = this.getController();
    const obsidianInstalled = Boolean(ctrl?.appInfo?.obsidianInstalled);
    const inMemory = Boolean(this.app?.vault?.adapter?.inMemory);

    const header = this.drawerEl.createDiv("bm-nd-header");
    const titleRow = header.createDiv("bm-nd-title-row");
    const titleBlock = titleRow.createDiv("bm-nd-title-block");
    titleBlock.createDiv({ cls: "bm-nd-title", text: this.file.basename || this.file.name });
    const folderLabel = String(this.file.path || "").replace(/\//g, " / ");
    titleBlock.createDiv({ cls: "bm-nd-path", text: folderLabel });

    const closeBtn = titleRow.createEl("button", {
      type: "button",
      cls: "bm-nd-btn is-icon-only bm-nd-close-btn",
      title: "关闭手札抽屉 (Esc)",
      attr: { "aria-label": "关闭" }
    });
    setIcon(closeBtn, "x");
    closeBtn.addEventListener("click", () => this.close());

    const actions = header.createDiv("bm-nd-actions");

    const modeBtn = actions.createEl("button", {
      type: "button",
      cls: "bm-nd-btn"
    });
    const modeIcon = modeBtn.createSpan();
    setIcon(modeIcon, this.mode === "read" ? "pencil" : "book-open");
    modeBtn.createSpan({ text: this.mode === "read" ? "编辑原文" : "返回阅读" });
    modeBtn.addEventListener("click", () => {
      if (this.mode === "edit" && this.dirty) {
        this._promptUnsavedLeave(() => {
          this.mode = "read";
          this._renderAll();
        });
        return;
      }
      this.mode = this.mode === "read" ? "edit" : "read";
      this._renderAll();
    });

    if (this.mode === "edit") {
      const saveBtn = actions.createEl("button", {
        type: "button",
        cls: `bm-nd-btn is-primary${this.dirty ? " is-dirty" : ""}`
      });
      const saveIcon = saveBtn.createSpan();
      setIcon(saveIcon, "save");
      const saveLabel = saveBtn.createSpan({ text: this.dirty ? "保存修改" : "已保存" });
      saveBtn.disabled = !this.dirty;
      saveBtn.addEventListener("click", () => this._saveDraft());
      this._saveBtnEl = saveBtn;
      this._saveLabelEl = saveLabel;
    }

    if (!inMemory) {
      const openExtBtn = actions.createEl("button", {
        type: "button",
        cls: "bm-nd-btn",
        text: "默认软件打开"
      });
      openExtBtn.addEventListener("click", async () => {
        try {
          const abs = this.app.vault.adapter.getFullPath(this.file.path);
          await noteUtils.openLocalPathSafely(abs);
        } catch (_) {}
      });

      const showFolderBtn = actions.createEl("button", {
        type: "button",
        cls: "bm-nd-btn",
        text: "打开所在目录"
      });
      showFolderBtn.addEventListener("click", () => {
        this.app?.showInFolder?.(this.file.path);
      });

      if (obsidianInstalled && ctrl?.bridge?.openInObsidian) {
        const obsBtn = actions.createEl("button", {
          type: "button",
          cls: "bm-nd-btn",
          text: "在 Obsidian 中打开"
        });
        obsBtn.addEventListener("click", async () => {
          await ctrl.bridge.openInObsidian({
            vaultPath: ctrl.activeVaultPath,
            filePath: this.file.path
          });
        });
      }
    }

    this._dirtyBarEl = this.drawerEl.createDiv("bm-nd-dirty-bar");
    this._renderDirtyPromptBar();

    const bodyHost = this.drawerEl.createDiv("bm-nd-body");
    bodyHost.classList.toggle("is-editing", this.mode === "edit");
    if (this.mode === "read") {
      renderMarkdownDocument(bodyHost, this.rawContent, {
        app: this.app,
        file: this.file,
        onClickTimecode: (ts, ep) => this._handleTimecodeClick(ts, ep)
      });
    } else {
      const editor = bodyHost.createEl("textarea", {
        cls: "bm-nd-editor",
        attr: { spellcheck: "false" }
      });
      editor.value = this.draftContent;
      editor.addEventListener("input", () => {
        this.draftContent = editor.value;
        this.dirty = this.draftContent !== this.rawContent;
        if (this._saveBtnEl) {
          this._saveBtnEl.disabled = !this.dirty;
          this._saveBtnEl.classList.toggle("is-dirty", this.dirty);
        }
        if (this._saveLabelEl) {
          this._saveLabelEl.textContent = this.dirty ? "保存修改" : "已保存";
        }
        if (!this.dirty && this._pendingLeaveAction) {
          this._pendingLeaveAction = null;
          this._renderDirtyPromptBar();
        }
      });
    }
  }

  async _saveDraft() {
    if (!this.file || !this.dirty) return;
    try {
      await this.app.vault.modify(this.file, this.draftContent);
      this.rawContent = this.draftContent;
      this.dirty = false;
      new Notice(`已保存笔记：${this.file.basename}`);
      const plugin = this.getPlugin();
      if (plugin && typeof plugin.refreshOpenDashboardViews === "function") {
        plugin.refreshOpenDashboardViews().catch(() => {});
      }
      this._renderAll();
    } catch (err) {
      new Notice(`保存失败：${err.message || err}`);
    }
  }

  async _handleTimecodeClick(ts, ep) {
    const plugin = this.getPlugin();
    if (!plugin) return;
    try {
      const items = typeof plugin.collectDashboardItems === "function" ? await plugin.collectDashboardItems() : [];
      const item =
        items.find((it) => it && it.file && it.file.path === this.file.path) || {
          file: this.file,
          name: this.file.basename
        };
      const reviewSvc = require("../review-studio-service.js");
      if (reviewSvc && typeof reviewSvc.launchVideoAtEpisodeAndTimestamp === "function") {
        await reviewSvc.launchVideoAtEpisodeAndTimestamp(plugin, item, {
          episode: ep || 1,
          timestamp: ts
        });
      }
    } catch (err) {
      new Notice(`跳转时间点失败：${err?.message || err}`);
    }
  }

  close(opts = {}) {
    if (!opts.force && this.isOpen() && this.dirty) {
      this._promptUnsavedLeave(() => this.close({ force: true }));
      return;
    }
    this._pendingLeaveAction = null;
    if (this._onKeyDown && typeof document !== "undefined") {
      document.removeEventListener("keydown", this._onKeyDown, true);
      this._onKeyDown = null;
    }
    if (this.backdropEl) {
      this.backdropEl.remove();
      this.backdropEl = null;
    }
    this.drawerEl = null;
    this._dirtyBarEl = null;
    if (activeDrawerInstance === this) {
      activeDrawerInstance = null;
    }
  }
}

module.exports = {
  NoteViewerDrawer,
  renderMarkdownDocument,
  resolveVaultImageUrl
};
