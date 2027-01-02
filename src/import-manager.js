const Modal = globalThis.__BangumiManagerModal;
const Notice = globalThis.__BangumiManagerNotice;

if (!Modal || !Notice) {
  throw new Error("主插件没有传入 Modal 或 Notice。");
}

let obsidianMod = null;
try {
  obsidianMod = require("obsidian");
} catch (_) {}

const {
  tryRequireNode,
  isDesktopNodeAvailable,
  isMobileEnv,
  joinPosixPath
} = require("./platform-env.js");
const { setSamplePreviewActive } = require("./onboarding-sample-service.js");
const bangumiApi = require("./bangumi-api.js");
const noteManager = require("./note-manager.js");
const animeActivityService = require("./anime-activity-and-random-service.js");
const v07Core = require("./v07-core.js");
const v07Adapters = require("./v07-adapters.js");
const { stampMotionAttrs } = require("./v07-themes.js");
const { mountDraw, DRAW_STYLE } = require("./random-collection-ui");
const { libraryIndex, withSubjectLock } = require("./random-collection");
const { persistCover } = require("./random-collection-cover");

const WATCH_STATES2 = ["已看", "在看", "想看", "抛弃"];

const IMPORT_SOURCES = [
  { id: "bangumi", label: "Bangumi（默认）", hint: "华语信息最全，支持同步与评分追踪", placeholder: "输入中文名、日文原名或条目 ID（例如：芙莉莲 / 400602）" },
  { id: "anilist", label: "AniList（国际源）", hint: "海外新番 / 英文 / 罗马音检索兜底", placeholder: "输入英文、日文原名或罗马音（例如：Frieren / Monogatari）" },
  { id: "mal", label: "MyAnimeList", hint: "Jikan 公开接口 · 欧美全量番剧库", placeholder: "输入作品名检索 MAL（例如：Sousou no Frieren）" }
];

const ANILIST_IMPORT_QUERY = `
query ($search: String) {
  Page(page: 1, perPage: 10) {
    media(search: $search, type: ANIME, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
      id
      idMal
      format
      episodes
      averageScore
      meanScore
      siteUrl
      startDate { year month day }
      title { native romaji english }
      synonyms
      coverImage { extraLarge large }
      studios(isMain: true) { nodes { name } }
      genres
      source
    }
  }
}`;

async function crossFetchJson(url, opts = {}) {
  const timeoutMs = Math.max(3000, Number(opts.timeoutMs) || 12000);
  const reqUrl = obsidianMod && typeof obsidianMod.requestUrl === "function" ? obsidianMod.requestUrl : null;
  if (reqUrl) {
    let timer = null;
    try {
      const p = reqUrl({
        url,
        method: opts.method || "GET",
        headers: Object.assign(
          {
            Accept: "application/json",
            "User-Agent": "Curelove/Roxymi (https://github.com/Curelove/Roxymi)"
          },
          opts.headers || {}
        ),
        body: opts.body,
        contentType: opts.contentType,
        throw: false
      });
      p.catch(() => {});
      const resp = await Promise.race([
        p,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("请求超时")), timeoutMs);
        })
      ]);
      const status = Number(resp?.status) || 0;
      let data = resp?.json;
      if (data === undefined && typeof resp?.text === "string" && resp.text.trim()) {
        try { data = JSON.parse(resp.text); } catch (_) { data = null; }
      }
      if (status < 200 || status >= 300 || !data) {
        throw new Error(`HTTP ${status || "error"}`);
      }
      return data;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  const resp = await fetch(url, {
    method: opts.method || "GET",
    headers: Object.assign({ Accept: "application/json" }, opts.headers || {}),
    body: opts.body
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return await resp.json();
}

function mapExternalFormat(rawFmt) {
  const f = String(rawFmt || "").toUpperCase();
  if (f === "MOVIE") return "剧场版";
  if (f === "OVA") return "OVA";
  if (f === "ONA") return "WEB";
  if (f === "SPECIAL" || f === "TV_SHORT") return "TV";
  if (f === "TV") return "TV";
  return f || "TV";
}

function mapExternalAdaptSource(rawSrc) {
  const s = String(rawSrc || "").toUpperCase();
  if (s.includes("MANGA")) return "漫画改编";
  if (s.includes("NOVEL")) return "小说改编";
  if (s.includes("ORIGINAL")) return "原创";
  if (s.includes("GAME") || s.includes("VISUAL_NOVEL")) return "游戏改编";
  return "其他";
}

function pickBestChineseTitle(synonyms = [], fallback = "") {
  const list = Array.isArray(synonyms) ? synonyms : [];
  const cjk = list.find((s) => /[\u4e00-\u9fff]/.test(String(s || "")) && !/[\u3040-\u30ff]/.test(String(s || "")));
  return String(cjk || fallback || "").trim();
}

function formatYmdDate(y, m, d) {
  const yr = parseInt(y, 10);
  if (!Number.isFinite(yr) || yr < 1900) return "未知";
  const mo = parseInt(m, 10);
  const dy = parseInt(d, 10);
  if (Number.isFinite(mo) && mo >= 1 && mo <= 12) {
    if (Number.isFinite(dy) && dy >= 1 && dy <= 31) {
      return `${yr}年${String(mo).padStart(2, "0")}月${String(dy).padStart(2, "0")}日`;
    }
    return `${yr}年${String(mo).padStart(2, "0")}月01日`;
  }
  return `${yr}年01月01日`;
}

async function searchAniListForImport(keyword) {
  const data = await crossFetchJson("https://graphql.anilist.co", {
    method: "POST",
    contentType: "application/json",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: ANILIST_IMPORT_QUERY, variables: { search: keyword } }),
    timeoutMs: 12000
  });
  const list = data?.data?.Page?.media || [];
  return list.map((m) => {
    const nativeTitle = String(m.title?.native || "").trim();
    const romajiTitle = String(m.title?.romaji || "").trim();
    const englishTitle = String(m.title?.english || "").trim();
    const cnGuess = pickBestChineseTitle(m.synonyms, englishTitle || romajiTitle || nativeTitle);
    const dateStr = formatYmdDate(m.startDate?.year, m.startDate?.month, m.startDate?.day);
    const score10 = Number(m.averageScore || m.meanScore) > 0 ? (Number(m.averageScore || m.meanScore) / 10).toFixed(1) : "";
    const studioName = String(m.studios?.nodes?.[0]?.name || "").trim() || "未知";
    const fmt = mapExternalFormat(m.format);
    return {
      sourceId: "anilist",
      externalId: String(m.id || ""),
      malId: m.idMal ? String(m.idMal) : "",
      title: cnGuess || romajiTitle || nativeTitle || "未命名动画",
      description: [
        nativeTitle && nativeTitle !== cnGuess ? nativeTitle : "",
        fmt,
        m.startDate?.year ? `${m.startDate.year}年` : "",
        m.episodes ? `${m.episodes}集` : "",
        score10 ? `AniList ${score10}` : ""
      ].filter(Boolean).join(" · "),
      url: String(m.siteUrl || `https://anilist.co/anime/${m.id}`),
      rawInfo: {
        isExternalSource: true,
        isCustom: true,
        sourceName: "AniList",
        subjectId: "",
        url: "",
        referenceUrl: String(m.siteUrl || `https://anilist.co/anime/${m.id}`),
        referenceScore: score10,
        referenceScoreSource: "AniList",
        CN: cnGuess || englishTitle || romajiTitle || nativeTitle || "未命名动画",
        JP: nativeTitle || romajiTitle || "",
        Poster: String(m.coverImage?.extraLarge || m.coverImage?.large || ""),
        PosterFallback: String(m.coverImage?.large || ""),
        type: fmt,
        category: mapExternalAdaptSource(m.source),
        episode: m.episodes ? String(m.episodes) : "未知",
        date: dateStr,
        studio: studioName,
        director: "未知",
        music: "未知",
        rating: score10 || "未知",
        tags: Array.isArray(m.genres) ? m.genres.slice(0, 6) : []
      }
    };
  });
}

async function searchMalForImport(keyword) {
  let list = [];
  try {
    const url = `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(keyword)}&limit=10`;
    const data = await crossFetchJson(url, { method: "GET", timeoutMs: 10000 });
    list = Array.isArray(data?.data) ? data.data : [];
  } catch (jikanErr) {
    // Jikan 偶发 TLS 抖动或限流时自动经 AniList idMal 映射兜底，保障 MAL 检索始终可用
    console.warn("[MAL Import] Jikan 暂不可达，已切换 MAL-ID 镜像兜底:", jikanErr?.message || jikanErr);
    const alFallback = await searchAniListForImport(keyword);
    return alFallback
      .filter((x) => x.malId)
      .map((x) => {
        const malUrl = `https://myanimelist.net/anime/${x.malId}`;
        return Object.assign({}, x, {
          sourceId: "mal",
          externalId: x.malId,
          url: malUrl,
          rawInfo: Object.assign({}, x.rawInfo, {
            sourceName: "MyAnimeList",
            referenceUrl: malUrl,
            referenceScoreSource: "MyAnimeList"
          })
        });
      });
  }
  return list.map((m) => {
    const jp = String(m.title_japanese || "").trim();
    const en = String(m.title_english || m.title || "").trim();
    const synList = Array.isArray(m.titles) ? m.titles.map((t) => t?.title).filter(Boolean) : [];
    const cnGuess = pickBestChineseTitle(synList, en || jp);
    const airedFrom = String(m.aired?.from || "");
    const ymdMatch = airedFrom.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const dateStr = ymdMatch
      ? formatYmdDate(ymdMatch[1], ymdMatch[2], ymdMatch[3])
      : m.year
      ? formatYmdDate(m.year, 1, 1)
      : "未知";
    const score10 = Number(m.score) > 0 ? Number(m.score).toFixed(2) : "";
    const studioName = String(m.studios?.[0]?.name || "").trim() || "未知";
    const fmt = mapExternalFormat(m.type);
    const posterLarge = String(m.images?.jpg?.large_image_url || m.images?.webp?.large_image_url || m.images?.jpg?.image_url || "");
    return {
      sourceId: "mal",
      externalId: String(m.mal_id || ""),
      title: cnGuess || en || jp || "未命名动画",
      description: [
        jp && jp !== cnGuess ? jp : "",
        fmt,
        m.year ? `${m.year}年` : "",
        m.episodes ? `${m.episodes}集` : "",
        score10 ? `MAL ${score10}` : ""
      ].filter(Boolean).join(" · "),
      url: String(m.url || `https://myanimelist.net/anime/${m.mal_id}`),
      rawInfo: {
        isExternalSource: true,
        isCustom: true,
        sourceName: "MyAnimeList",
        subjectId: "",
        url: "",
        referenceUrl: String(m.url || `https://myanimelist.net/anime/${m.mal_id}`),
        referenceScore: score10,
        referenceScoreSource: "MyAnimeList",
        CN: cnGuess || en || jp || "未命名动画",
        JP: jp || String(m.title || ""),
        Poster: posterLarge,
        PosterFallback: String(m.images?.jpg?.image_url || ""),
        type: fmt,
        category: mapExternalAdaptSource(m.source),
        episode: m.episodes ? String(m.episodes) : "未知",
        date: dateStr,
        studio: studioName,
        director: "未知",
        music: "未知",
        rating: score10 || "未知",
        tags: Array.isArray(m.genres) ? m.genres.map((g) => g?.name).filter(Boolean).slice(0, 6) : []
      }
    };
  });
}

const IMPORT_STYLE_ID = "bm-intake-hub-style";
function ensureImportModalStyles(document) {
  if (!document || document.getElementById(IMPORT_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = IMPORT_STYLE_ID;
  style.textContent = `
${DRAW_STYLE}
.bm-intake-src-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin: 0 0 10px; }
.bm-intake-src-seg { display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px; border-radius: 9px; background: var(--bm7-seg-bg, var(--background-secondary)); border: 1px solid var(--bm7-line, var(--background-modifier-border)); }
.bm-intake-src-btn { appearance: none !important; border: none !important; background: transparent !important; color: var(--bm7-ink-2, var(--text-muted)) !important; padding: 4px 10px !important; border-radius: 6px !important; font-size: 12px !important; font-weight: 600 !important; cursor: pointer; box-shadow: none !important; }
.bm-intake-src-btn.is-active { background: var(--bm7-seg-active-bg, var(--bm7-surface, var(--background-primary))) !important; color: var(--bm7-seg-active-ink, var(--bm7-accent, var(--interactive-accent))) !important; font-weight: 700 !important; box-shadow: 0 1px 4px rgba(0,0,0,0.12) !important; }
.bm-intake-src-hint { font-size: 12px; color: var(--bm7-ink-3, var(--text-faint)); }
.bm-intake-detail-card { padding: 14px 16px; border-radius: 12px; border: 1px solid var(--bm7-line, var(--background-modifier-border)); background: var(--bm7-surface-2, var(--background-secondary)); display: flex; flex-direction: column; gap: 10px; }
.bm-intake-detail-head { display: flex; gap: 14px; align-items: flex-start; }
.bm-intake-detail-cover { width: 76px; height: 108px; object-fit: cover; border-radius: 7px; border: 1px solid var(--bm7-line, var(--background-modifier-border)); flex-shrink: 0; background: var(--bm7-surface, var(--background-primary)); }
.bm-intake-detail-meta { flex: 1 1 auto; min-width: 0; font-size: 12.5px; line-height: 1.6; color: var(--bm7-ink-2, var(--text-muted)); }
.bm-intake-detail-meta h3 { margin: 0 0 4px; font-size: 16px; color: var(--bm7-ink, var(--text-normal)); }
.bm-intake-fallback-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
`;
  document.head.appendChild(style);
}

async function openSingleAnimeImport2(app, plugin, options = {}) {
  new SingleAnimeImportModal(app, plugin, options).open();
}

const SingleAnimeImportModal = class extends Modal {
  constructor(app, plugin, options = {}) {
    super(app);
    this.plugin = plugin;
    this.initialQuery = String(options?.initialQuery || "").trim();
    this.activeSource = ["bangumi", "anilist", "mal"].includes(options?.initialSource) ? options.initialSource : "bangumi";
    this.results = [];
    this.selectedInfo = null;
  }

  onOpen() {
    const { contentEl } = this;
    const doc = contentEl.ownerDocument;
    ensureImportModalStyles(doc);
    contentEl.empty();

    if (this.modalEl) {
      this.modalEl.classList.add("bm7-root", "bm-intake-modal");
      const sourceRoot = doc.querySelector(".curator-desk-root");
      try {
        const ap = v07Adapters.getAppearance(this.plugin);
        stampMotionAttrs(this.modalEl, ap, sourceRoot);
      } catch (_) {}
      if (!isMobileEnv()) {
        this.modalEl.style.width = "min(780px, 92vw)";
        this.modalEl.style.maxWidth = "92vw";
        this.modalEl.style.maxHeight = "90vh";
        this.modalEl.style.overflowY = "auto";
      }
    }
    contentEl.style.width = "100%";
    contentEl.style.boxSizing = "border-box";

    contentEl.createEl("h2", { text: "收录番剧", attr: { style: "margin:0 0 10px;font-size:18px;font-weight:800;" } });

    // Top unified intake route switcher (replaces hidden Obsidian sidebar menu!)
    const routeBar = contentEl.createDiv("bm-intake-route-bar");
    const addRouteBtn = (label, iconName, active, onClick) => {
      const b = routeBar.createEl("button", {
        type: "button",
        cls: `bm-intake-route-btn ${active ? "is-active" : ""}`.trim()
      });
      b.appendChild(v07Core.icon(iconName, 13));
      b.createSpan({ text: label });
      if (typeof onClick === "function") b.onclick = onClick;
      return b;
    };

    const searchRoute = addRouteBtn("在线搜番", "search", true, () => switchMode(false));
    const randomRoute = addRouteBtn("随机一部", "dice", false, () => switchMode(true));
    searchRoute.setAttribute("aria-pressed", "true");
    randomRoute.setAttribute("aria-pressed", "false");
    if (typeof this.plugin?.openBatchAnimeImportModal === "function") {
      addRouteBtn("批量导入", "refresh", false, () => {
        this.close();
        this.plugin.openBatchAnimeImportModal();
      });
    }
    if (typeof this.plugin?.openCustomAnimeModal === "function") {
      addRouteBtn("手动建档", "pen", false, () => {
        const kw = keywordInput ? keywordInput.value.trim() : "";
        this.close();
        this.plugin.openCustomAnimeModal({ initialName: kw });
      });
    }
    if (!isMobileEnv() && isDesktopNodeAvailable() && typeof this.plugin?.openLocalMediaLinkerModal === "function") {
      addRouteBtn("本地扫描", "folder", false, () => {
        this.close();
        this.plugin.openLocalMediaLinkerModal(null);
      });
    }

    const drawPane = contentEl.createDiv("rx-draw");
    drawPane.hidden = true;
    const searchPane = contentEl.createDiv("bm-intake-search");
    this._draw = mountDraw(drawPane, this.plugin, (subject, cover) => {
      const info = bangumiApi.animeInfoFromSubject(subject);
      return this.createNote(info, "想看", false, { subject, cover });
    });
    const switchMode = draw => {
      if (this._saving || draw === searchPane.hidden) return;
      searchPane.hidden = draw;
      drawPane.hidden = !draw;
      for (const route of [searchRoute, randomRoute]) {
        const active = route === (draw ? randomRoute : searchRoute);
        route.classList.toggle("is-active", active);
        route.setAttribute("aria-pressed", String(active));
      }
      if (draw) this._draw.open();
      else keywordInput.focus();
    };

    // Keep any unfinished search and its selection when switching modes.
    const srcBar = searchPane.createDiv("bm-intake-src-bar");
    const srcSeg = srcBar.createDiv("bm-intake-src-seg");
    const srcHint = srcBar.createSpan({ cls: "bm-intake-src-hint" });

    const keywordInput = searchPane.createEl("input");
    keywordInput.type = "text";
    keywordInput.setAttribute("aria-label", "动画名称或条目 ID");
    keywordInput.style.width = "100%";

    const actionRow = searchPane.createDiv();
    actionRow.style.display = "flex";
    actionRow.style.flexWrap = "wrap";
    actionRow.style.alignItems = "center";
    actionRow.style.gap = "8px";
    actionRow.style.marginTop = "10px";

    const searchButton = actionRow.createEl("button", { cls: "mod-cta", text: "搜索 Bangumi" });
    const customFallbackBtn = actionRow.createEl("button", { text: "搜不到？手动新建自定义动画" });
    customFallbackBtn.onclick = () => {
      const kw = keywordInput.value.trim();
      this.close();
      if (typeof this.plugin?.openCustomAnimeModal === "function") {
        this.plugin.openCustomAnimeModal({ initialName: kw });
      }
    };

    const resultList = searchPane.createDiv();
    resultList.style.maxHeight = "40vh";
    resultList.style.overflowY = "auto";
    resultList.style.overflowX = "hidden";
    resultList.style.marginTop = "12px";
    resultList.style.paddingRight = "4px";
    resultList.style.boxSizing = "border-box";
    const detailArea = searchPane.createDiv();
    detailArea.style.marginTop = "14px";

    const srcButtons = new Map();
    const syncSourceUi = () => {
      const def = IMPORT_SOURCES.find((s) => s.id === this.activeSource) || IMPORT_SOURCES[0];
      srcButtons.forEach((btn, id) => btn.classList.toggle("is-active", id === def.id));
      srcHint.textContent = def.hint;
      keywordInput.placeholder = def.placeholder;
      if (!searchButton.disabled) {
        searchButton.textContent =
          def.id === "anilist" ? "搜索 AniList" : def.id === "mal" ? "搜索 MyAnimeList" : "搜索 Bangumi";
      }
    };

    IMPORT_SOURCES.forEach((src) => {
      const btn = srcSeg.createEl("button", {
        type: "button",
        cls: `bm-intake-src-btn ${this.activeSource === src.id ? "is-active" : ""}`.trim(),
        text: src.label
      });
      btn.dataset.importSource = src.id;
      btn.onclick = () => {
        if (this.activeSource === src.id) return;
        this.activeSource = src.id;
        syncSourceUi();
        if (keywordInput.value.trim()) {
          search();
        }
      };
      srcButtons.set(src.id, btn);
    });
    syncSourceUi();

    const search = async () => {
      const keyword = keywordInput.value.trim();
      if (!keyword) {
        new Notice("请先输入动画名称。", 5000);
        return;
      }
      const sourceId = this.activeSource;
      const searchSeq = (this._searchSeq = (this._searchSeq || 0) + 1);
      this._selectSeq = (this._selectSeq || 0) + 1;
      searchButton.disabled = true;
      searchButton.textContent = "正在搜索……";
      resultList.empty();
      detailArea.empty();
      try {
        let fetchedResults = [];
        if (sourceId === "anilist") {
          fetchedResults = await searchAniListForImport(keyword);
        } else if (sourceId === "mal") {
          fetchedResults = await searchMalForImport(keyword);
        } else {
          fetchedResults = await bangumiApi.searchBangumi(keyword);
        }
        if (searchSeq !== this._searchSeq) return;
        this.results = fetchedResults || [];
        if (this.results.length === 0) {
          const srcLabel = IMPORT_SOURCES.find((s) => s.id === sourceId)?.label || sourceId;
          resultList.createEl("p", {
            text: `没有在 ${srcLabel} 找到「${keyword}」。你可以切换其他动画源继续查找，或直接手动建档：`
          });
          const fbRow = resultList.createDiv("bm-intake-fallback-row");
          IMPORT_SOURCES.filter((s) => s.id !== sourceId).forEach((alt) => {
            const altBtn = fbRow.createEl("button", { text: `改用 ${alt.label} 搜索` });
            altBtn.onclick = () => {
              this.activeSource = alt.id;
              syncSourceUi();
              search();
            };
          });
          const directCustomBtn = fbRow.createEl("button", {
            cls: "mod-cta",
            text: `手动新建《${keyword}》自定义动画 →`
          });
          directCustomBtn.onclick = () => {
            this.close();
            if (typeof this.plugin?.openCustomAnimeModal === "function") {
              this.plugin.openCustomAnimeModal({ initialName: keyword });
            }
          };
          return;
        }

        const candidateRows = [];
        const foldHandleWrap = resultList.createDiv();
        foldHandleWrap.style.display = "none";
        foldHandleWrap.style.marginTop = "4px";
        const foldHandleBtn = foldHandleWrap.createEl("button", { text: "" });
        foldHandleBtn.style.display = "flex";
        foldHandleBtn.style.alignItems = "center";
        foldHandleBtn.style.justifyContent = "space-between";
        foldHandleBtn.style.width = "calc(100% - 12px)";
        foldHandleBtn.style.margin = "-2px auto 8px";
        foldHandleBtn.style.height = "auto";
        foldHandleBtn.style.minHeight = "34px";
        foldHandleBtn.style.padding = "7px 12px";
        foldHandleBtn.style.fontSize = "12px";
        foldHandleBtn.style.borderRadius = "0 0 10px 10px";

        let folded = false;
        let pickedRowIdx = -1;
        const applyListFoldState = () => {
          const total = candidateRows.length;
          candidateRows.forEach((btnEl, i) => {
            const isPicked = i === pickedRowIdx;
            btnEl.style.borderColor = isPicked ? "var(--interactive-accent)" : "";
            btnEl.style.boxShadow = isPicked
              ? "0 0 0 2px color-mix(in srgb, var(--interactive-accent) 24%, transparent)"
              : "";
            btnEl.style.display = folded && pickedRowIdx >= 0 && !isPicked ? "none" : "block";
          });
          if (pickedRowIdx >= 0 && total > 1) {
            foldHandleWrap.style.display = "block";
            foldHandleBtn.textContent = folded
              ? `已折叠其余 ${total - 1} 条搜索结果 · 点击展开重选 ▾`
              : `收起其余 ${total - 1} 条搜索结果 ▴`;
          } else {
            foldHandleWrap.style.display = "none";
          }
        };
        foldHandleBtn.onclick = () => {
          folded = !folded;
          applyListFoldState();
        };

        this.results.forEach((result, idx) => {
          const button = resultList.createEl("button");
          button.style.display = "block";
          button.style.width = "100%";
          button.style.height = "auto";
          button.style.minHeight = "38px";
          button.style.boxSizing = "border-box";
          button.style.padding = "8px 12px";
          button.style.textAlign = "left";
          button.style.margin = "6px 0";
          button.style.whiteSpace = "normal";
          button.style.overflow = "visible";
          button.style.overflowWrap = "anywhere";
          button.style.wordBreak = "break-word";
          button.style.lineHeight = "1.45";
          button.textContent = result.title + (result.description ? "  " + result.description : "");
          button.onclick = async () => {
            pickedRowIdx = idx;
            folded = this.results.length > 1;
            applyListFoldState();
            await this.selectResult(result, detailArea);
          };
          candidateRows.push(button);
        });
        resultList.appendChild(foldHandleWrap);
      } catch (error) {
        if (searchSeq !== this._searchSeq) return;
        console.error("动画搜索失败:", error);
        resultList.createEl("p", {
          text: `搜索失败（${error?.message || "网络超时"}），可以尝试切换其他动画源或检查网络连接：`
        });
        const fbRow = resultList.createDiv("bm-intake-fallback-row");
        IMPORT_SOURCES.filter((s) => s.id !== sourceId).forEach((alt) => {
          const altBtn = fbRow.createEl("button", { text: `改用 ${alt.label} 搜索` });
          altBtn.onclick = () => {
            this.activeSource = alt.id;
            syncSourceUi();
            search();
          };
        });
      } finally {
        if (searchSeq === this._searchSeq) {
          searchButton.disabled = false;
          syncSourceUi();
        }
      }
    };

    searchButton.onclick = search;
    keywordInput.onkeydown = (event) => {
      if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229) {
        search();
      }
    };
    if (this.initialQuery) {
      keywordInput.value = this.initialQuery;
      this._initialTimer = setTimeout(() => { if (!searchPane.hidden) search(); }, 30);
    } else {
      this._initialTimer = setTimeout(() => { if (!searchPane.hidden) keywordInput.focus(); }, 40);
    }
  }

  onClose() {
    clearTimeout(this._initialTimer);
    this._searchSeq = (this._searchSeq || 0) + 1;
    this._selectSeq = (this._selectSeq || 0) + 1;
    this._draw?.close();
  }

  async selectResult(result, detailArea) {
    const selectSeq = (this._selectSeq = (this._selectSeq || 0) + 1);
    detailArea.empty();

    if (result && result.rawInfo && result.rawInfo.isExternalSource) {
      const info = Object.assign({}, result.rawInfo);
      this.selectedInfo = info;
      this.renderDetail(detailArea, info);
      return;
    }

    detailArea.createEl("p", { text: "正在读取动画资料……" });
    try {
      const info = await bangumiApi.getAnimeDetail(result.url);
      if (selectSeq !== this._selectSeq) return;
      if (!info) {
        detailArea.empty();
        detailArea.createEl("p", { text: "无法读取该作品的动画资料。" });
        return;
      }

      cacheImportedScoreData(this.plugin, info);
      await this.plugin.saveSettings();
      if (selectSeq !== this._selectSeq) return;

      this.selectedInfo = info;
      this.renderDetail(detailArea, info);
    } catch (error) {
      if (selectSeq !== this._selectSeq) return;
      console.error("读取动画详情失败:", error);
      detailArea.empty();
      detailArea.createEl("p", { text: "读取动画详情失败，请稍后重试。" });
    }
  }

  renderDetail(detailArea, info) {
    detailArea.empty();
    const card = detailArea.createDiv("bm-intake-detail-card");
    const head = card.createDiv("bm-intake-detail-head");

    if (info.Poster) {
      const img = head.createEl("img", { cls: "bm-intake-detail-cover" });
      img.src = info.Poster;
      img.alt = info.CN || info.JP || "";
      img.onerror = () => {
        if (info.PosterFallback && img.src !== info.PosterFallback) img.src = info.PosterFallback;
        else img.style.display = "none";
      };
    }

    const meta = head.createDiv("bm-intake-detail-meta");
    meta.createEl("h3", {
      text: `已选择：《${info.CN}》${info.isExternalSource ? `（${info.sourceName}）` : ""}`
    });
    const ratingLabel = info.isExternalSource
      ? `${info.referenceScoreSource || "参考"} 评分：${info.referenceScore || "暂无"}`
      : `BGM 评分：${info.rating}`;
    meta.createDiv({
      text: `原名：${info.JP || "未知"} · 类型：${info.type || "TV"} · 集数：${info.episode || "未知"}`
    });
    meta.createDiv({
      text: `开播：${info.date || "未知"} · 制作：${info.studio || "未知"} · ${ratingLabel}`
    });

    // External sources (AniList/MAL) let user polish the Chinese display title right before saving
    let customTitleInput = null;
    if (info.isExternalSource) {
      const cnRow = card.createDiv();
      const cnLbl = cnRow.createEl("label", {
        text: "归档显示名称（可改为你习惯的中文译名）：",
        attr: { style: "display:block;font-size:12.5px;margin-bottom:4px;font-weight:600;" }
      });
      void cnLbl;
      customTitleInput = cnRow.createEl("input", { type: "text", value: info.CN || "" });
      customTitleInput.style.width = "100%";
      customTitleInput.oninput = () => {
        info.CN = customTitleInput.value.trim() || info.JP || "未命名动画";
        updatePreview();
      };
    }

    const ctrlRow = card.createDiv({ attr: { style: "display:flex;align-items:center;gap:10px;flex-wrap:wrap;" } });
    ctrlRow.createSpan({ text: "观看状态：", attr: { style: "font-size:13px;font-weight:600;" } });
    const stateSelect = ctrlRow.createEl("select", { cls: "dropdown" });
    for (const state of WATCH_STATES2) {
      stateSelect.createEl("option", { text: state, value: state });
    }

    const canCreateLocal = isDesktopNodeAvailable();
    const configuredRoot = String(this.plugin.settings.localAnimeRoot || "").trim();
    const folderLabel = card.createEl("label");
    folderLabel.style.display = canCreateLocal ? "block" : "none";
    const folderCheckbox = folderLabel.createEl("input");
    folderCheckbox.type = "checkbox";
    folderCheckbox.checked = Boolean(canCreateLocal && configuredRoot);
    folderCheckbox.disabled = !configuredRoot;
    folderLabel.appendText(" 创建本地动画文件夹");

    const pathPreview = card.createEl("div");
    pathPreview.style.display = canCreateLocal ? "block" : "none";
    pathPreview.style.fontSize = "12px";
    pathPreview.style.color = "var(--text-muted)";

    const updatePreview = () => {
      const seasonInfo = noteManager.getSeasonInfo(info.date);
      const folderName = noteManager.getSafeFileName(info.CN || info.JP);
      const base = String(this.plugin.settings.localAnimeRoot || "").replace(/[\\/]+$/, "");
      if (!base) {
        pathPreview.textContent = "尚未设置「新下载默认保存目录」，本次仅创建动画笔记（日后可随时通过「本地视频关联」绑定已有视频）。";
        return;
      }
      if (!folderCheckbox.checked || !seasonInfo.year || seasonInfo.season === "未知季度") {
        pathPreview.textContent = "本次不创建本地动画文件夹。";
        return;
      }
      pathPreview.textContent = "预计路径：" + base + "/" + seasonInfo.year + "/" + seasonInfo.season + "/" + folderName;
    };
    folderCheckbox.onchange = updatePreview;
    updatePreview();

    const createButton = card.createEl("button", {
      cls: "mod-cta is-save-ready-pulse",
      text: "创建动画笔记"
    });
    createButton.style.alignSelf = "flex-start";
    requestAnimationFrame(() => {
      if (createButton.isConnected && typeof createButton.scrollIntoView === "function") {
        createButton.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
    createButton.onclick = async () => {
      if (customTitleInput && customTitleInput.value.trim()) {
        info.CN = customTitleInput.value.trim();
      }
      createButton.disabled = true;
      createButton.textContent = "正在创建……";
      try {
        await this.createNote(info, stateSelect.value, folderCheckbox.checked);
      } catch (error) {
        console.error("创建动画笔记失败:", error);
        new Notice("创建失败：" + error.message, 8000);
        createButton.disabled = false;
        createButton.textContent = "创建动画笔记";
      }
    };
  }

  async createNote(info, watchState, shouldCreateFolder, draw = null) {
    if (this._saving) return;
    this._saving = true;
    const routes = this.contentEl.querySelectorAll(".bm-intake-route-btn");
    routes.forEach(b => b.disabled = true);
    try {
      const vault = this.app.vault, root = this.plugin.settings.noteRootFolder;
      return await withSubjectLock(vault, info.subjectId, async () => {
        if (draw && (await libraryIndex(this.plugin, true))(draw.subject)) {
          throw Object.assign(new Error("这部作品已经收录。"), { code: "duplicate" });
        }
        if (draw && (vault !== this.app.vault || root !== this.plugin.settings.noteRootFolder)) {
          throw new Error("资料库已切换，请重新打开收录窗口。");
        }
        return this.writeNote(info, watchState, shouldCreateFolder, draw);
      });
    } finally {
      this._saving = false;
      routes.forEach(b => b.disabled = false);
    }
  }

  async writeNote(info, watchState, shouldCreateFolder, draw) {
    const seasonInfo = noteManager.getSeasonInfo(info.date);
    info.state = watchState;
    info.recordDate = getTodayString();
    info.year = seasonInfo.year;
    info.season = seasonInfo.season;

    if (draw) {
      const { filePath } = noteManager.resolveAnimeNotePath(this.plugin.settings, info);
      if (this.app.vault.getAbstractFileByPath(filePath)) {
        throw new Error("同名笔记已存在，未覆盖原笔记。可以换一部。");
      }
      info.cover = await persistCover(this.plugin, info, draw.cover);
    } else if (info.isExternalSource) {
      info.cover = "";
      if (info.Poster) {
        try {
          info.cover = await noteManager.saveCustomCoverFromUrl(
            this.app,
            this.plugin.settings.coverFolder,
            info.CN || info.JP || "external",
            info.Poster
          );
        } catch (coverErr) {
          console.warn("[External Import] 封面下载失败，将创建无封面笔记:", coverErr);
          info.cover = "";
        }
      }
    } else {
      info.cover = await noteManager.saveCoverLocally(
        this.app,
        this.plugin.settings.coverFolder,
        info.subjectId,
        info.Poster,
        info.PosterFallback || ""
      );
      if (!info.cover) {
        throw new Error("没有可用的封面地址，无法创建笔记。");
      }
    }

    info.userRating = null;
    const bangumiUserId = String(this.plugin.settings.bangumiUserId || "").trim();
    // A random pick is anonymous, including offline confirmation.
    if (!draw && /^\d+$/.test(bangumiUserId) && info.subjectId) {
      try {
        info.userRating = await bangumiApi.getUserRatingForSubject(bangumiUserId, info.subjectId);
        if (info.userRating !== null) {
          const ratingCache = Object.assign({}, this.plugin.settings.bangumiRatingCache || {});
          ratingCache[info.subjectId] = String(info.userRating);
          this.plugin.settings.bangumiRatingCache = ratingCache;
          await this.plugin.saveSettings();
        }
      } catch (_) {
        info.userRating = null;
      }
    }

    let downloadPath = "无";
    if (shouldCreateFolder) {
      try {
        downloadPath = createDownloadFolder(this.plugin.settings, info);
      } catch (folderErr) {
        console.warn("[Bangumi Import] 创建本地下载目录失败，已降级仅创建笔记:", folderErr);
        new Notice(
          "未能创建本地下载文件夹（" + (folderErr?.message || "路径不可用") + "），已正常为您生成动画笔记。",
          6000
        );
        downloadPath = "无";
      }
    }

    const result = await noteManager.createAnimeNote(
      this.app,
      this.plugin.settings,
      info,
      {
        arrivalFor: this.plugin,
        isCustom: Boolean(info.isExternalSource),
        referenceUrl: info.referenceUrl || "",
        referenceScore: info.referenceScore || "",
        referenceScoreSource: info.referenceScoreSource || "",
        watchedEpisodes: "0",
        watchUrl: "",
        personalSummary: "",
        downloadPath,
        netabaEmbedEnabled: this.plugin.settings.netabaEmbedEnabled,
        animeInfoCollapsedByDefault: this.plugin.settings.animeInfoCollapsedByDefault === true,
        netabaCollapsedByDefault: this.plugin.settings.netabaCollapsedByDefault,
        netabaUserId: this.plugin.settings.netabaUserId,
        netabaCompareUrl: this.plugin.settings.netabaCompareUrl,
        netabaCompareTitle: this.plugin.settings.netabaCompareTitle,
        netabaDefaultPage: this.plugin.settings.netabaDefaultPage,
        showBangumiUserScore: this.plugin.settings.showBangumiUserScore,
        showPersonalScore: this.plugin.settings.showPersonalScore,
        useBangumiPreciseScore: this.plugin.settings.showBangumiPreciseScore === true
      }
    );
    if (!result.created) {
      new Notice("同名动画笔记已经存在，未覆盖原笔记。", 7000);
      this.close();
      return;
    }
    if (draw) cacheImportedScoreData(this.plugin, info);
    setSamplePreviewActive(this.plugin, false);
    animeActivityService
      .recordAnimeActivity(this.plugin, {
        type: "import",
        animeName: info.CN || info.JP || result.filePath,
        filePath: result.filePath || "",
        cover: info.Poster || "",
        status: info.state || "",
        detail: `导入番剧卡片（${info.state || "想看"}${info.isExternalSource ? ` · ${info.sourceName}` : ""}）`
      })
      .catch(() => {});
    this.close();
    await require("./library-arrival").finishImport(this.plugin, result, info.CN || info.JP, Notice);

  }
};

function cacheImportedScoreData(plugin, info) {
  const subjectId = String((info && info.subjectId) || "").trim();
  if (!subjectId) return;
  const publicScore = Number(info.rating);
  if (Number.isFinite(publicScore)) {
    const publicCache = Object.assign({}, plugin.settings.bangumiPublicRatingCache || {});
    publicCache[subjectId] = String(info.rating);
    plugin.settings.bangumiPublicRatingCache = publicCache;
  }
  const preciseScore = Number(info && info.preciseRating);
  if (Number.isFinite(preciseScore) && preciseScore > 0) {
    const preciseCache = Object.assign({}, plugin.settings.bangumiPreciseRatingCache || {});
    preciseCache[subjectId] = String(info.preciseRating);
    plugin.settings.bangumiPreciseRatingCache = preciseCache;
  }
}

function getTodayString() {
  const now = new Date();
  return (
    String(now.getFullYear()) +
    String(now.getMonth() + 1).padStart(2, "0") +
    String(now.getDate()).padStart(2, "0")
  );
}

function createDownloadFolder(settings, info) {
  const fs = tryRequireNode("fs");
  const path = tryRequireNode("path");
  if (!fs || !isDesktopNodeAvailable()) return "无";
  const root = String(settings.localAnimeRoot || "").trim();
  if (!root || !info.year || !info.season || info.season === "未知季度") return "无";
  const folderName = noteManager.getSafeFileName(info.CN || info.JP || info.fileName);
  const folderPath = path
    ? path.join(root, info.year, info.season, folderName)
    : joinPosixPath(root, info.year, info.season, folderName);
  try {
    fs.mkdirSync(folderPath, { recursive: true });
    return folderPath.replace(/\\/g, "/");
  } catch (error) {
    throw new Error("创建本地动画文件夹失败：" + error.message);
  }
}

module.exports = {
  openSingleAnimeImport: openSingleAnimeImport2,
  searchAniListForImport,
  searchMalForImport
};
