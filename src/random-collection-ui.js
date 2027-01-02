"use strict";

const { createDrawSession } = require("./random-collection");
const { loadCover } = require("./random-collection-cover");
const { requestSubjects } = require("./online-ratings-data");
const { openExternalUrlInSystemBrowser } = require("./platform-env");
const { icon } = require("./v07-core");

const DRAW_STYLE = `
.bm-intake-modal {
  --rx-paper: var(--bm7-surface,var(--background-primary));
  --rx-ink: var(--bm7-ink,var(--text-normal));
  --rx-muted: var(--bm7-ink-2,var(--text-muted));
  --rx-accent: var(--bm7-accent,var(--interactive-accent));
  --rx-tint: color-mix(in srgb, var(--rx-accent) 9%,var(--rx-paper));
  --rx-line: var(--bm7-line,var(--background-modifier-border));
  color: var(--rx-ink) !important;
  background: var(--rx-paper) !important;
}
.bm-intake-modal .modal-content { padding: 15px 20px 18px; container: intake / inline-size; color:var(--rx-ink) }
.bm-intake-modal .modal-content [hidden] { display: none !important }
.bm-intake-modal h2 { color:var(--rx-ink)!important }
.bm-intake-modal .bm-intake-route-bar {
  display:flex; flex-wrap:wrap; gap:3px; padding:4px; margin:0 0 16px;
  background:color-mix(in srgb,var(--rx-ink) 6%,transparent); border-radius:10px
}
.bm-intake-modal button.bm-intake-route-btn,.bm-intake-modal .rx-draw button {
  appearance:none!important; display:inline-flex!important; min-width:0; justify-content:center; cursor:pointer;
  align-items:center; gap:5px; color:var(--rx-muted)!important;
  font-weight:600!important; font-size:13px!important; line-height:1.35!important;
  height:auto!important; border:0!important; border-radius:7px!important;
  padding:8px 6px!important; box-shadow:none!important; background:transparent!important
}
.bm-intake-modal button.bm-intake-route-btn { flex:1 1 auto }
.bm-intake-modal .bm-intake-route-btn:hover,.bm-intake-modal .rx-draw button:hover {
  color:var(--rx-ink)!important; background:color-mix(in srgb,var(--rx-ink) 7%,transparent)!important
}
.bm-intake-modal button.bm-intake-route-btn.is-active {
  color:var(--rx-ink)!important; background:var(--rx-paper)!important;
  box-shadow:0 1px 4px #0001!important
}
.bm-intake-modal button.bm-intake-route-btn.is-active svg {color:var(--rx-accent)}
.bm-intake-modal .rx-draw { font-size:14px; color:var(--rx-ink); line-height:1.65 }
.bm-intake-modal .rx-draw-preview {
  display:grid; grid-template-columns:clamp(136px,26%,178px) minmax(0,1fr);
  column-gap:22px; row-gap:10px; align-items:start; grid-template-rows:min-content 1fr;
  padding: 6px 0 0
}
.bm-intake-modal .rx-draw-figure {
  display:flex; grid-row:1 / span 2; position:relative; aspect-ratio:7/10; width:100%; overflow:hidden;
  align-items:center; justify-content:center; flex-direction:column; border-radius:6px;
  color:var(--rx-muted); font-size:12px; background:linear-gradient(150deg,var(--rx-tint),var(--rx-paper));
  box-shadow:0 1px 2px #0002,0 9px 24px -12px #24181255
}
.bm-intake-modal .rx-draw-figure>img {
  position:absolute; inset:0; display:block; margin:0!important; height:100%!important; width:100%!important; object-fit:cover
}
.bm-intake-modal .rx-draw-loading { display:flex; align-items:center; justify-content:center; gap:12px;
  color:var(--rx-muted); min-height:clamp(156px,34cqi,254px); background:linear-gradient(110deg,var(--rx-tint),transparent); border-radius:8px }
.bm-intake-modal .rx-draw-loading svg { flex:none; color:var(--rx-accent) }
.bm-intake-modal .rx-draw-title { font-size:clamp(18px,3.25cqi,24px); font-weight:700; line-height:1.38; overflow-wrap:anywhere }
.bm-intake-modal .rx-draw-heading:not(.is-expanded) :is(.rx-draw-title,.rx-draw-subtitle) {
  display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden
}
.bm-intake-modal .rx-draw-heading:not(.is-expanded) .rx-draw-subtitle { -webkit-line-clamp:1 }
.bm-intake-modal .rx-draw-subtitle,.bm-intake-modal .rx-draw-meta { color:var(--rx-muted); font-size:13px; margin-top:4px; overflow-wrap:anywhere }
.bm-intake-modal .rx-draw-meta { display:flex; flex-wrap:wrap; align-items:center; gap:2px 12px; margin-top:10px }
.bm-intake-modal .rx-draw a {
  color:color-mix(in srgb,var(--rx-accent) 66%,var(--rx-ink))!important; font-weight:600;
  background:none!important; padding:0!important; text-decoration:none!important; border:0!important; cursor:pointer
}
.bm-intake-modal .rx-draw a:hover {text-decoration:underline!important}
.bm-intake-modal .rx-draw-summary {overflow-wrap:anywhere; white-space:normal; line-height:1.8; font-size:14px}
.bm-intake-modal .rx-draw-summary.is-short { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:5; overflow:hidden }
.bm-intake-modal .rx-draw button.rx-draw-read { padding:5px 0!important; background:transparent!important; font-size:12px!important; text-decoration:underline; text-underline-offset:3px }
.bm-intake-modal .rx-draw-foot { position:sticky; bottom:0; background:var(--rx-paper); display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between;
  border-top:1px dashed var(--rx-line); margin-top:20px; padding-top:14px }
.bm-intake-modal .rx-draw-status { font-size:12px; line-height:1.55; color:var(--rx-muted); flex:1 1 120px; overflow-wrap:anywhere }
.bm-intake-modal .rx-draw-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px }
.bm-intake-modal .rx-draw-actions button { padding:10px 15px!important; font-size:14px!important; color:var(--rx-ink)!important; background:var(--rx-tint)!important }
.bm-intake-modal .rx-draw-actions button.rx-draw-prev { color:var(--rx-muted)!important; background:transparent!important }
.bm-intake-modal .rx-draw-actions button.rx-draw-prev:hover { color:var(--rx-ink)!important; text-decoration:underline }
.bm-intake-modal .rx-draw-actions button.rx-draw-add { background:var(--rx-accent)!important; color:var(--bm7-accent-ink,var(--text-on-accent))!important }
.bm-intake-modal .rx-draw-actions button.rx-draw-add:hover { background:color-mix(in srgb,var(--rx-accent) 88%,var(--rx-ink))!important }
.bm-intake-modal .rx-draw button:disabled,.bm-intake-modal button.bm-intake-route-btn:disabled { opacity:.62; cursor:default }
@container intake (max-width:550px) {
  .bm-intake-modal .bm-intake-route-bar { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)) }
  .bm-intake-modal button.bm-intake-route-btn { grid-column:span 3; padding-inline:2px!important }
  .bm-intake-modal .bm-intake-route-bar:has(>:nth-child(5)) .bm-intake-route-btn:nth-child(n+3) { grid-column:span 2 }
  .bm-intake-modal .rx-draw-preview { grid-template-columns:clamp(78px,30%,124px) minmax(0,1fr); column-gap:14px; row-gap:14px }
  .bm-intake-modal .rx-draw-figure {grid-row:auto}
  .bm-intake-modal .rx-draw-loading { min-height:clamp(216px,37vh,342px); flex-direction:column }
  .bm-intake-modal .rx-draw-blurb {grid-column:1 / -1}
  .bm-intake-modal .rx-draw-foot { margin-top:12px; padding-top:10px }
  .bm-intake-modal .rx-draw-actions { flex:1 1 100% }
  .bm-intake-modal .rx-draw-actions button { flex:1; padding-inline:4px!important }
  .bm-intake-modal .rx-draw-status { flex:1 1 100% }
  .bm-intake-modal .rx-draw-meta { margin-top:5px; font-size:12px }
}
@media (max-height:660px) {
  .bm-intake-modal .rx-draw-summary.is-short { -webkit-line-clamp:3 }
}
@container intake (max-width:290px) {
  .bm-intake-modal .bm-intake-route-btn svg,.bm-intake-modal .rx-draw-actions button svg { display:none }
  .bm-intake-modal button.bm-intake-route-btn { font-size:12px!important }
}
`;

function mountDraw(root, plugin, onCollect) {
  const doc = root.ownerDocument, win = doc.defaultView;
  const draw = createDrawSession(plugin, win, requestSubjects);
  const el = (parent, tag, cls, label = "") => {
    const node = doc.createElement(tag);
    node.className = cls;
    node.textContent = label;
    if (tag === "button") node.type = "button";
    parent.appendChild(node);
    return node;
  };
  // Only this open window remembers skipped cards. Returning to the search
  // tab does not discard a pick. Closing the modal forgets the sequence.
  const history = [];
  const vault = plugin.app.vault, noteRoot = plugin.settings.noteRootFolder;
  let current, cover, observer, cursor = -1, closed = false, state = "initial";
  const loading = el(root, "div", "rx-draw-loading", "正在挑一部未收录的动画…");
  loading.prepend(icon("dice", 26));
  const preview = el(root, "div", "rx-draw-preview");
  const footer = el(root, "div", "rx-draw-foot");
  const status = el(footer, "div", "rx-draw-status");
  const actions = el(footer, "div", "rx-draw-actions");
  const previous = el(actions, "button", "rx-draw-prev", "上一部");
  previous.prepend(icon("chevronLeft", 15));
  const next = el(actions, "button", "rx-draw-next");
  const save = el(actions, "button", "rx-draw-add", "确认收录");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  preview.hidden = true;

  function showState(value, message) {
    state = value;
    root.dataset.drawState = state;
    const busy = state === "loading" || state === "saving";
    root.setAttribute("aria-busy", String(busy));
    status.textContent = message;
    loading.hidden = !!current || state !== "loading";
    previous.hidden = cursor <= 0;
    previous.disabled = busy;
    next.disabled = busy;
    save.hidden = !current;
    save.disabled = busy || !!current?.duplicate;
    save.textContent = state === "saving" ? "正在收录…" : "确认收录";
    if (current) save.title = "确认收录《" + (current.subject.name_cn || current.subject.name) + "》到想看";
    next.textContent = state === "loading" ? "正在抽取…" : state === "failed" ? "重试" :
      state === "empty" ? "再找一批" : cursor + 1 < history.length ? "下一部" : "换一部";
    next.prepend(icon("shuffle", 15));
  }

  function render(entry) {
    const row = entry.subject;
    const title = row.name_cn || row.name;
    observer?.disconnect();
    preview.hidden = false;
    preview.replaceChildren();
    const fig = el(preview, "div", "rx-draw-figure");
    const heading = el(preview, "div", "rx-draw-heading");
    const blurb = el(preview, "div", "rx-draw-blurb");
    const mainTitle = el(heading, "div", "rx-draw-title", title);
    const subtitle = row.name && row.name !== title ? el(heading, "div", "rx-draw-subtitle", row.name) : null;
    const showName = el(heading, "button", "rx-draw-read", "展开番名");
    const meta = el(heading, "div", "rx-draw-meta");
    el(meta, "span", "", [row.date.slice(0, 4), row.platform, row.eps > 0 ? row.eps + " 集" : ""].filter(Boolean).join(" · "));
    const source = el(meta, "a", "", "Bangumi" + (row.rating.score ? " " + row.rating.score.toFixed(1) : "") + " ↗");
    source.href = "https://bgm.tv/subject/" + row.id;
    source.setAttribute("aria-label", "前往 Bangumi 查看《" + title + "》");
    source.onclick = e => { e.preventDefault(); openExternalUrlInSystemBrowser(source.href); };

    const summary = el(blurb, "div", "rx-draw-summary", row.summary);
    // Expose an expansion button only where text is actually clipped at
    // the current width. Include the original title in the same toggle.
    const read = el(blurb, "button", "rx-draw-read", "展开简介");
    summary.classList.add("is-short");
    const clipped = el => el && el.scrollHeight > el.clientHeight + 1;
    const measure = () => {
      if (!preview.clientWidth) return;
      showName.hidden = !heading.classList.contains("is-expanded") && !clipped(mainTitle) && !clipped(subtitle);
      read.hidden = summary.classList.contains("is-short") && !clipped(summary);
    };
    showName.setAttribute("aria-expanded", "false");
    showName.onclick = () => {
      const open = heading.classList.toggle("is-expanded");
      showName.textContent = open ? "收起番名" : "展开番名";
      showName.setAttribute("aria-expanded", String(open));
      measure();
    };
    read.setAttribute("aria-expanded", "false");
    read.onclick = () => {
      const collapsed = summary.classList.toggle("is-short");
      read.textContent = collapsed ? "展开简介" : "收起简介";
      read.setAttribute("aria-expanded", String(!collapsed));
      measure();
    };
    measure();
    if (win.ResizeObserver) {
      observer = new win.ResizeObserver(measure);
      observer.observe(preview);
    }
    const load = async () => {
      fig.replaceChildren();
      const caption = el(fig, "span", "", "加载封面…");
      const image = await loadCover(win, row);
      if (closed || current !== entry || !fig.isConnected) return;
      const failed = () => {
        caption.textContent = "暂无封面";
        el(fig, "button", "rx-draw-read", "重试封面").onclick = load;
      };
      if (!image) return failed();
      const img = doc.createElement("img");
      img.alt = title + "封面";
      img.onload = () => {
        if (closed || current !== entry) return;
        cover = image;
        fig.replaceChildren(img);
      };
      img.onerror = failed;
      img.src = image.src;
    };
    load();
  }

  function select(index) {
    cursor = index;
    current = history[cursor];
    cover = null;
    render(current);
    const stamp = current.cached ? " · 本机缓存 " + new Date(current.at).toLocaleDateString("zh-CN") : "";
    if (current.duplicate) showState("duplicate", "这部已经收录，换一部试试吧。");
    else showState("ready", "确认后加入「想看」" + stamp);
  }

  async function pick() {
    if (closed || state === "loading" || state === "saving") return;
    if (cursor + 1 < history.length) return select(cursor + 1);
    showState("loading", "来源 · Bangumi");
    try {
      const entry = await draw.draw();
      if (closed) return;
      if (!entry) return showState("empty", "这批作品都已收录或抽过了。");
      history.push(entry);
      if (history.length > 24) history.shift();
      select(history.length - 1);
    } catch (err) {
      if (!closed) showState("failed", err.message);
    }
  }
  previous.onclick = () => {
    if (closed || previous.disabled || cursor < 1) return;
    select(cursor - 1);
  };
  next.onclick = pick;
  save.onclick = async () => {
    if (!current || closed || root.hidden || save.disabled) return;
    if (plugin.app.vault !== vault || plugin.settings.noteRootFolder !== noteRoot) {
      showState("write-error", "资料库已切换，请重新打开收录窗口。");
      return;
    }
    showState("saving", "正在核对本地番单…");
    try {
      await onCollect(current.subject, cover);
    } catch (err) {
      if (closed) return;
      current.duplicate = err.code === "duplicate";
      showState(current.duplicate ? "duplicate" : "write-error",
        err.code === "duplicate" ? "已收录这部作品。换一部试试吧。" : "未能收录，请重试。" + (err.message || ""));
    }
  };
  return {
    open() { if (state === "initial") pick(); },
    close() { closed = true; observer?.disconnect(); }
  };
}

module.exports = { mountDraw, DRAW_STYLE };
