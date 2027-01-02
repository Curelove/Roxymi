"use strict";

const { rankSubjects, aliasesFromSubject } = require("./animation-title-search");
const { withSubjectLock } = require("./random-collection");
const { loadCover, persistCover } = require("./random-collection-cover");
const { rating } = require("./reading-score");

const AGENT = "Curelove/Roxymi (https://github.com/Curelove/Roxymi)";
const SORTS = new Set(["match", "heat", "rank", "score"]);
const BOX = /^(?:别名|別名|英文名|其他译名|又名|导演|总导演|动画制作|製作|制作|音乐|音乐制作|原作|原案)$/u;
const RESTRICTED = /成人向|成人动画|成人指定|仅限成人|^成人$|18[岁歳]以上|十八禁|里番|裏番|肉番|色情|无码|無碼|エロアニメ|アダルト|hentai|nsfw|^h动画$|^工口$|(?:^|\D)18\s*[+禁]|[rx][- ]?18/i;
const count = (n, max = 2147483647) => Number.isSafeInteger(n) && n > 0 && n <= max ? n : 0;
const plain = (s, max) => typeof s === "string" ? s.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, max) : "";
const mature = value => RESTRICTED.test(plain(value, 4096).normalize("NFKC"));
const sourceUrl = id => "https://bgm.tv/subject/" + id;

// A synopsis may contain compound emoji. Keep only their joiners, not
// arbitrary control characters. Titles, paths and query rules are unchanged.
function synopsis(raw) {
  if (typeof raw !== "string") return "";
  const clean = raw.replace(/[\p{Cc}\p{Cf}]/gu, (ch, i, text) => {
    if (ch === "\u200d" && /\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?$/u.test(text.slice(Math.max(0, i-5), i)) &&
        /^\p{Extended_Pictographic}/u.test(text.slice(i+1, i+3))) return ch;
    return " ";
  }).replace(/\s+/gu, " ").trim();
  let clipped = clean;
  if (clean.length > 2200) {
    const head = clean.slice(0, 2224);
    const end = typeof Intl !== "undefined" && Intl.Segmenter ?
      new Intl.Segmenter("zh", { granularity:"grapheme" }).segment(head).containing(2199).index :
      2199 - Number(/[\uD800-\uDBFF]/.test(head[2198]));
    clipped = clean.slice(0,end).trimEnd() + "…";
  }
  return clipped.replace(/<[^>]*>/g, "");
}

// A title is also a future filename, Markdown caption and link label.
function label(value, max = 140) {
  const s = plain(value, max);
  return /(?:\]\s*[(\[]|\[\[|[<>\x60]|(?:https?|file|javascript|data|obsidian):)/i.test(s) ? "" : s;
}

function imageUrl(raw, id) {
  if (typeof raw !== "string" || raw.length > 300) return "";
  const match = /^https:\/\/lain\.bgm\.tv\/(?:r\/\d+\/)?pic\/cover\/[lmsgc]\/[\da-f]{2}\/[\da-f]{2}\/(\d+)(?:_\w+)?\.(?:jpe?g|png|webp)$/i.exec(raw);
  return match && match[1] === String(id) ? raw : "";
}

// Unlike a random pick, an announced series can have no date, synopsis or
// artwork. Keep it discoverable without supplying invented metadata.
function subjectOf(row) {
  if (row?.type !== 2 || row.nsfw !== false || row.locked || !count(row.id)) return null;
  const id = row.id, name = label(row.name), name_cn = label(row.name_cn);
  if (!(name || name_cn) || [row.name, row.name_cn, row.summary].some(mature)) return null;
  const tags = [], meta_tags = [], infobox = [];
  for (const t of Array.isArray(row.tags) ? row.tags.slice(0, 100) : []) {
    const value = typeof t === "string" ? t : t?.name;
    if (mature(value)) return null;
    const name = label(value, 40);
    if (name && tags.length < 20) tags.push({ name, count: count(t?.count) });
  }
  for (const value of Array.isArray(row.meta_tags) ? row.meta_tags.slice(0, 100) : []) {
    if (mature(value)) return null;
    const tag = label(value, 40);
    if (tag && meta_tags.length < 20) meta_tags.push(tag);
  }
  for (const f of Array.isArray(row.infobox) ? row.infobox.slice(0, 160) : []) {
    const key = plain(f?.key, 30);
    if (!BOX.test(key) && !/分级|评级|年龄|年齢|指定|制限|中文名/.test(key)) continue;
    const values = (Array.isArray(f.value) ? f.value.slice(0, 30) : [f.value])
      .map(v => typeof v === "string" ? v : v?.v || v?.k);
    if (values.some(mature)) return null;
    if (BOX.test(key)) infobox.push({ key, value: values.map(v => label(v)).filter(Boolean).slice(0, 8) });
  }
  const date = typeof row.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
    Number.isFinite(Date.parse(row.date)) && new Date(row.date).toISOString().slice(0, 10) === row.date ? row.date : "";
  const images = {};
  for (const size of ["common", "medium", "large"]) images[size] = imageUrl(row.images?.[size], id);
  const scores = { score: Number.isFinite(row.rating?.score) ? rating(row.rating, "score") : null,
    total: count(row.rating?.total), count: {} };
  let votes = 0;
  for (let i = 1; i <= 10; i++) votes += (scores.count[i] = count(row.rating?.count?.[i]));
  if (scores.total !== votes) scores.count = {};
  return { id, type: 2, nsfw: false, name, name_cn, date, platform: label(row.platform, 32),
    summary: synopsis(row.summary), tags, meta_tags, infobox, images,
    eps: count(row.eps, 99999) || count(row.total_episodes, 99999), rating: scores };
}

const key = s => plain(s, 180).normalize("NFKC").toLowerCase().replace(/[\s*"/\\<>:|?]+/g, "");
const states = new Map([["已看","看过"],["看完","看过"],["已看完","看过"],["collect","看过"],
  ["追番中","在看"],["观看中","在看"],["do","在看"],["待看","想看"],["wish","想看"],
  ["暂停","搁置"],["on_hold","搁置"],["弃番","抛弃"],["已弃","抛弃"],["dropped","抛弃"]]);

// Resolve locally, with the same file path used by getShelf. A custom note
// without a Bangumi ID can match by name. Two different IDs never do.
async function localIndex(plugin, fresh, signal) {
  const ids = new Map(), titles = new Map();
  function add(path, id, state, names) {
    if (!path) return;
    const entry = { localId: path, status: states.get(state) || state || "未设置" };
    if (id) ids.set(String(id), entry);
    else for (const name of names) {
      const k = key(name);
      if (k && k !== "未知") titles.set(k, entry);
    }
  }
  if (typeof plugin?.getAnimeMarkdownFiles === "function") {
    const { cleanValue, parseFrontmatter } = require("./note-utils");
    const { vault, metadataCache } = plugin.app;
    const files = plugin.getAnimeMarkdownFiles();
    async function read(file) {
      let fields = !fresh && metadataCache?.getFileCache?.(file)?.frontmatter;
      if (!fields) {
        const body = await (fresh || !vault.cachedRead ? vault.read(file) : vault.cachedRead(file));
        fields = parseFrontmatter(String(body).replace(/^\uFEFF/, ""))?.fields;
      }
      if (!fields) return;
      const id = /\/subject\/(\d+)/.exec(cleanValue(fields.BGM链接))?.[1];
      add(file.path, id, cleanValue(fields.观看状态), [cleanValue(fields.中文名), cleanValue(fields.日文名)]);
    }
    for (let i = 0; i < files.length && !signal.aborted; i += 8) await Promise.all(files.slice(i, i + 8).map(read));
  } else {
    for (const a of await plugin.collectDashboardItems({ skipTagHydration: true })) {
      if (a && !a.isSamplePreviewItem) add(a.file?.path || a.filePath, a.subjectId, a.state, [a.name, a.japaneseName]);
    }
  }
  return row => ids.get(String(row.id)) || titles.get(key(row.name_cn)) || titles.get(key(row.name));
}

function shelfItem(row, local) {
  const field = pattern => row.infobox.find(x => pattern.test(x.key))?.value.join(" / ") || "";
  // The room displays adaptation and release format separately, as it does
  // for the local shelf. The hostless read-only probe has no Obsidian API.
  let info;
  try { info = require("./bangumi-api").animeInfoFromSubject(row); }
  catch { /* Public metadata remains usable without a note-writing host. */ }
  const tags = info?.tags || [...new Set([...row.meta_tags, ...row.tags.map(t => t.name)])]
    .filter(t => t !== row.platform && !/^\d{4}/.test(t)).slice(0, 10);
  return {
    id: "bgm:" + row.id, subjectId: String(row.id), title: row.name_cn || row.name, original: row.name,
    titleAliases: aliasesFromSubject(row), year: row.date.slice(0, 4), airDate: row.date,
    animeType: info?.catego && info.catego !== "其它" ? info.catego : "",
    mediaFormat: row.platform, total: row.eps, publicScore: row.rating.score, tags,
    director: field(/^(?:总)?导演$/), studio: field(/^动画制作$/),
    summary: row.summary, synopsis: row.summary, cover: "", url: sourceUrl(row.id),
    localId: local?.localId || "", status: local?.status || ""
  };
}

function bounded(promise, signal, timeout) {
  // requestUrl is not abortable on every host. Retire the view immediately
  // and keep rejection handlers attached to the underlying request.
  let timer, abort;
  const stop = new Promise((_, reject) => {
    abort = () => reject(new Error("cancelled"));
    timer = setTimeout(() => reject(new Error("timeout")), timeout);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
  return Promise.race([promise, stop]).finally(() => {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  });
}

const outcome = (status, message = "", localId = "") => ({ status, message, localId });
const inactive = () => outcome("cancelled");

// Use the normal note writer and arrival acknowledgement. There is no
// account lookup, watching-history upload, media download or modal search.
async function writeWant(plugin, row, image, active) {
  const { app, settings } = plugin;
  const vault = app.vault;
  const notes = require("./note-manager");
  const info = require("./bangumi-api").animeInfoFromSubject(row);
  const season = notes.getSeasonInfo(info.date);
  const now = new Date();
  info.recordDate = String(now.getFullYear()) + String(now.getMonth() + 1).padStart(2, "0") +
    String(now.getDate()).padStart(2, "0");
  info.state = "想看";
  info.year = season.year;
  info.season = season.season;
  info.userRating = null;
  const conflict = () => outcome("error", "已有同名笔记。请先在本地书架核对。");
  const { filePath } = notes.resolveAnimeNotePath(settings, info);
  if (app.vault.getAbstractFileByPath(filePath)) return conflict();
  info.cover = await persistCover(plugin, info, image);
  if (!active()) return inactive();
  const result = await notes.createAnimeNote(app, settings, info, {
    arrivalFor: plugin, watchedEpisodes: "0", watchUrl: "", personalSummary: "", downloadPath: "无",
    netabaEmbedEnabled: settings.netabaEmbedEnabled, netabaCollapsedByDefault: settings.netabaCollapsedByDefault,
    animeInfoCollapsedByDefault: settings.animeInfoCollapsedByDefault === true,
    netabaUserId: settings.netabaUserId, netabaCompareUrl: settings.netabaCompareUrl,
    netabaCompareTitle: settings.netabaCompareTitle, netabaDefaultPage: settings.netabaDefaultPage,
    showBangumiUserScore: settings.showBangumiUserScore, showPersonalScore: settings.showPersonalScore,
    useBangumiPreciseScore: settings.showBangumiPreciseScore === true
  });
  if (!result.created) return conflict();
  // A delayed receipt must never turn a committed write into a retry.
  if (!plugin.unloaded && vault === plugin.app?.vault) {
    try {
      require("./onboarding-sample-service").setSamplePreviewActive(plugin, false);
      const activity = require("./anime-activity-and-random-service");
      activity.recordAnimeActivity(plugin, { type: "import", animeName: info.CN, filePath: result.filePath,
        cover: info.Poster, status: info.state, detail: "导入番剧卡片（想看）" }).catch(() => {});
    } catch { /* The note is already visible to the vault. */ }
    try {
      await require("./library-arrival").finishImport(plugin, result, info.CN, require("obsidian").Notice, { announce: !active() });
    } catch { /* The room also receives the saved path below. */ }
  }
  return outcome("created", "已收录为想看", result.filePath);
}

function createReadingOnline(plugin, options = {}) {
  const request = options.request || (args => require("obsidian").requestUrl(args));
  const navigator = options.navigator || globalThis.navigator;
  const vault = plugin?.app?.vault, root = plugin?.settings?.noteRootFolder;
  let controller, disposed = false, results = new WeakMap();
  const valid = () => !disposed && !plugin?.unloaded && vault === plugin?.app?.vault &&
    root === plugin?.settings?.noteRootFolder;
  const active = signal => valid() && !signal.aborted;
  function cancel() {
    controller?.abort();
    results = new WeakMap();
  }

  // Constructing the adapter, opening the room and typing do no I/O.
  async function search(query, { page = 1, limit = 12, tag = "", sort = "match" } = {}) {
    cancel();
    const reply = (status, message = "") => ({ status, message, items: [], page, total: 0, hasMore: false });
    if (!valid()) return reply("cancelled");
    controller = new AbortController();
    const signal = controller.signal;
    const keyword = plain(query, 141), category = plain(tag, 41);
    if (!keyword && !category) return reply("empty", "输入番名或选择一个标签");
    if (keyword.length > 140 || category.length > 40) return reply("error", "请缩短番名或标签后再搜索。");
    if (!count(page, 1000) || !count(limit, 24) || (page - 1) * limit >= 1000)
      return reply("error", "已超出可浏览范围，请换个关键词或标签。");
    if (navigator?.onLine === false) return reply("offline", "当前离线。联网后请重新搜索。");

    const offset = (page - 1) * limit;
    const filter = { type: [2] };
    if (category) filter.tag = [category];
    if (!SORTS.has(sort)) sort = "match";
    if (!keyword && sort === "match") sort = "heat";
    const limited = () => reply("limited", "Bangumi 暂时限制了搜索次数，请稍后重试。");
    try {
      const response = await bounded(request({
        url: "https://api.bgm.tv/v0/search/subjects?limit=" + limit + "&offset=" + offset,
        method: "POST", headers: { "User-Agent": AGENT, Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ keyword, sort, filter }), throw: false
      }), signal, options.timeoutMs || 14000);
      if (!active(signal)) return reply("cancelled");
      if (response?.status === 429) return limited();
      if (response?.status !== 200) return reply("error", "暂时无法连接 Bangumi，请稍后重试。");
      const payload = response.json ?? (response.text && JSON.parse(response.text));
      const { data, total } = payload || {};
      if (!Array.isArray(data) || data.length > limit || !Number.isSafeInteger(total) || total < 0 ||
          (payload.offset != null && payload.offset !== offset)) {
        return reply("error", "Bangumi 返回的数据不完整，请重试。");
      }
      const rows = data.map(subjectOf).filter(Boolean);
      const hits = sort === "match" ? rankSubjects(keyword, rows).map(x => x.item) : rows;
      const hasMore = data.length > 0 && offset + limit < Math.min(total, 1000);
      const items = [];
      let lookup, message = "";
      if (hits.length) {
        try { lookup = await bounded(localIndex(plugin, false, signal), signal, 4500); }
        catch { message = "暂时读不到本地书架，收录时会重新检查。"; }
        if (!active(signal)) return reply("cancelled");
        const seen = new Set();
        for (const row of hits) {
          if (seen.has(row.id)) continue;
          seen.add(row.id);
          const item = shelfItem(row, lookup?.(row));
          results.set(item, { row, signal });
          items.push(item);
        }
      } else {
        message = hasMore ? "这页没有可展示的动画，请试试下一页。" : "没有找到动画，请换个番名或标签。";
      }
      return { status: items.length ? "ok" : "empty", message, items, page, total, hasMore };
    } catch (err) {
      if (!active(signal)) return reply("cancelled");
      if (err?.status === 429) return limited();
      if (navigator?.onLine === false) return reply("offline", "当前离线。联网后请重新搜索。");
      if (err?.message === "timeout" || err?.code === "ETIMEDOUT") return reply("timeout", "搜索超时，请重试。");
      return reply("error", "未能读取 Bangumi 搜索结果，请稍后重试。");
    }
  }

  // Use the host's cross-origin bridge and checked image decoder. Keep this
  // session's requests separate from the persistent random-discovery cache.
  let cache, loading = 0;
  const imageHost = { navigator, localStorage: { getItem: () => cache, setItem: (_, value) => { cache = value; } } };
  const queue = [];
  function pump() {
    while (loading < 3 && queue.length) {
      const { meta, done } = queue.shift();
      if (!active(meta.signal)) { done(null); continue; }
      loading++;
      const { common, medium, large } = meta.row.images;
      // Prefer a readable book texture. Retry a different public size only
      // on a missing object, never on throttling or timeout.
      const url = medium || common || large;
      loadCover(imageHost, { images: { medium: url } }, async req => {
        let res = await bounded(request(req), meta.signal, 6400);
        const fallback = common || large;
        if (res?.status === 404 && fallback && fallback !== url && active(meta.signal)) {
          res = await bounded(request({ ...req, url: fallback }), meta.signal, 6400);
        }
        const type = res?.headers?.["content-type"] || res?.headers?.["Content-Type"];
        if (type && !/^(?:image\/(?:jpeg|png|webp)|application\/octet-stream)(?:;|$)/i.test(type)) return null;
        return res;
      }).then(image => done(active(meta.signal) ? image : null), () => done(null))
        .finally(() => { loading--; pump(); });
    }
  }
  function fetchPoster(meta) {
    if (!Object.values(meta.row.images).some(Boolean)) return null;
    if (!meta.pending) meta.pending = new Promise(done => { queue.push({ meta, done }); pump(); });
    return meta.pending;
  }
  async function cover(item) {
    const meta = results.get(item);
    if (!meta || !active(meta.signal)) return "";
    const image = await fetchPoster(meta);
    return active(meta.signal) ? image?.src || "" : "";
  }

  async function openSource(item) {
    const meta = results.get(item);
    if (!meta || !active(meta.signal)) return false;
    try {
      const open = options.openExternal || require("./platform-env").openExternalUrlInSystemBrowser;
      return Boolean(await open(sourceUrl(meta.row.id)));
    } catch { return false; }
  }

  async function collect(item) {
    const meta = results.get(item);
    if (!meta || !active(meta.signal)) return inactive();
    if (!vault || !plugin?.settings) return outcome("error", "书架暂时不可用，请重试。");
    const { row, signal } = meta;
    const busy = () => outcome("busy", "正在收录，请稍候。");
    let entered = false;
    try {
      const result = await withSubjectLock(vault, row.id, async () => {
        entered = true;
        // Check for a note *after* any slow image request. A second host
        // could have saved the same ID under another name while it loaded.
        // A slow poster queue must not hold the import lock. The note writer
        // can retain the validated public URL when no local image is ready.
        const image = item.localId ? null : await bounded(fetchPoster(meta), signal, 2400).catch(() => null);
        if (!active(signal)) return inactive();
        const find = await bounded(localIndex(plugin, true, signal), signal, 20000);
        if (!active(signal)) return inactive();
        const existing = find(row);
        if (existing) {
          item.status = existing.status;
          return outcome("existing", "已在本地书架", existing.localId);
        }
        return writeWant(plugin, row, image, () => active(signal));
      });
      // Cancellation after the note was committed cannot roll it back.
      // Let the owner refresh the same local library without resurrecting
      // a dismissed query or carrying an ID across a vault switch.
      if (!active(signal)) return valid() && result.status === "created" ? result : inactive();
      if (result.localId) {
        item.localId = result.localId;
        if (result.status === "created") item.status = "想看";
      }
      return result;
    } catch {
      if (!active(signal)) return inactive();
      if (!entered) return busy();
      return outcome("error", "未能确认收录结果，请检查本地书架后重试。");
    }
  }
  function dispose() { disposed = true; cancel(); cache = undefined; }
  return { search, cover, openSource, collect, cancel, dispose };
}

module.exports = { createReadingOnline };
