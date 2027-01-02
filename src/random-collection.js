"use strict";

const CATALOG = "roxymi:draw:catalog:v1";
const DAY = 86400000;
const PAGE = 24;
const MAX_ROWS = 64;
// Start with a well-populated slice; subsequent batches can also surface
// lesser-known titles using the total from the same public listing.
const FIRST_PAGES = 120;
const rankPages = new WeakMap();
const activeWrites = new WeakMap();

function text(value, max = 140) {
  return typeof value === "string"
    ? value.replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069\s]+/gu, " ").trim().slice(0, max)
    : "";
}

function posterUrl(raw, id) {
  if (typeof raw !== "string" || raw.length > 300) return "";
  const match = /^https:\/\/lain\.bgm\.tv\/(?:r\/\d+\/)?pic\/cover\/[lmsgc]\/[\da-f]{2}\/[\da-f]{2}\/(\d+)(?:_\w+)?\.(?:jpe?g|png|webp)$/i.exec(raw);
  return match && Number(match[1]) === id ? raw : "";
}

const MATURE = /(?:^成人$|成人向|成人动画|成人指定|仅限成人|18岁以上|18歳以上|十八禁|里番|裏番|肉番|色情|无码|無碼|エロアニメ|アダルト|hentai|nsfw|^h动画$|^hgame$|^工口$|^性描写$|^卖肉$|^福利$|^黄油改$|(?:^|[^\d])18\s*[+禁]|[rx][-\s]?18)/i;
const unsafeRating = value => MATURE.test(text(value, 4096).normalize("NFKC"));
const BOX_FIELDS = /^(?:别名|別名|中文名|英文名|其他译名|又名|原作|原案|话数|导演|总导演|动画制作|製作|制作|音乐|音乐制作)$/u;

// Reject ambiguous audience ratings, not just the explicit adult flag.
// Only project the public fields used by the preview and the note maker.
// Recheck the projection on cache reads; never accept URLs from note contents.
function candidate(row) {
  if (row?.type !== 2 || row.nsfw !== false || row.locked || !Number.isSafeInteger(row.id) || row.id < 1 || row.id > 2147483647) return null;
  const { id } = row;
  const name = text(row.name), name_cn = text(row.name_cn), summary = text(row.summary, 920);
  if (!(name || name_cn) || !summary) return null;
  // The title becomes a vault file name and a Markdown cover label.
  if ([name, name_cn].some(s => /\]\(|\[\[|https?:\/\/|<[^>]+>/i.test(s))) return null;
  const tags = (Array.isArray(row.tags) ? row.tags : []).map(t => ({
    name: text(typeof t === "string" ? t : t?.name, 40), count: Number(t?.count) || 0
  })).filter(t => t.name);
  const meta_tags = (Array.isArray(row.meta_tags) ? row.meta_tags : []).map(t => text(t, 40));
  if ([name, name_cn, row.summary, ...tags.map(t => t.name), ...meta_tags].some(unsafeRating)) return null;
  const common = posterUrl(row.images?.common, id);
  const medium = posterUrl(row.images?.medium, id);
  const large = posterUrl(row.images?.large, id) || medium || common;
  if (!large || typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
      !Number.isFinite(Date.parse(row.date)) || new Date(row.date).toISOString().slice(0, 10) !== row.date) return null;
  const infobox = [];
  for (const f of Array.isArray(row.infobox) ? row.infobox : []) {
    if (typeof f?.key !== "string") continue;
    if (/分级|评级|年龄|年齢|指定|制限|别名|別名|又名/.test(f.key)) {
      const values = Array.isArray(f.value) ? f.value : [f.value];
      if (values.some(v => unsafeRating(typeof v === "string" ? v : v?.v || v?.k))) return null;
    }
    if (!BOX_FIELDS.test(f.key) || infobox.length >= 18) continue;
    const value = Array.isArray(f.value)
      ? f.value.slice(0, 6).map(v => text(typeof v === "string" ? v : v?.v || v?.k)).filter(Boolean)
      : text(f.value);
    infobox.push({ key: f.key, value });
  }
  const rating = { score: Number(row.rating?.score), total: Number(row.rating?.total) || 0, count: {} };
  if (!(rating.score > 0 && rating.score <= 10)) rating.score = 0;
  for (let i = 1; i <= 10; i++) rating.count[i] = Number(row.rating?.count?.[i]) || 0;
  return {
    id, type: 2, nsfw: false, name, name_cn, summary, date: row.date,
    platform: text(row.platform, 30), images: { large, medium, common },
    eps: Number(row.eps || row.total_episodes) || 0, rating,
    tags: tags.slice(0, 18), meta_tags: meta_tags.slice(0, 16), infobox
  };
}

function readCatalog(win) {
  try {
    const rows = JSON.parse(win.localStorage.getItem(CATALOG));
    const now = Date.now();
    return Array.isArray(rows) ? rows.slice(0, MAX_ROWS).flatMap(r => {
      const subject = candidate(r?.subject);
      return subject && Number.isFinite(r?.at) && r.at <= now && r.at > now - 90 * DAY ? [{ subject, at: r.at }] : [];
    }) : [];
  } catch { return []; }
}

// The online ratings page can fill the same public cache. No profile, local
// exclusions, watch history, access tokens, or library paths are serialized.
function seedCatalog(win, data) {
  if (!Array.isArray(data)) return [];
  const at = Date.now();
  const rows = new Map();
  const replaced = new Set();
  for (const raw of data) {
    if (Number.isSafeInteger(raw?.id)) replaced.add(raw.id);
    const subject = candidate(raw);
    if (subject) rows.set(subject.id, { subject, at });
    if (rows.size >= MAX_ROWS) break;
  }
  if (!replaced.size) return [];
  const incoming = Array.from(rows.values());
  try {
    const kept = readCatalog(win).filter(r => !replaced.has(r.subject.id));
    win.localStorage.setItem(CATALOG, JSON.stringify(incoming.concat(kept).slice(0, MAX_ROWS)));
  } catch { /* Disabled or full storage: keep this draw usable in memory. */ }
  return incoming;
}

const key = s => text(s).normalize("NFKC").toLowerCase().replace(/[\s*"/\\<>:|?]+/g, "");

async function libraryIndex(plugin, fresh = false) {
  const { cleanValue, parseFrontmatter } = require("./note-utils");
  const vault = plugin.app.vault;
  const ids = new Set(), custom = new Set();
  const files = plugin.getAnimeMarkdownFiles();
  const read = async file => {
    let fields = !fresh && plugin.app.metadataCache?.getFileCache?.(file)?.frontmatter;
    if (!fields) {
      const data = await (fresh || !vault.cachedRead ? vault.read(file) : vault.cachedRead(file));
      fields = parseFrontmatter(String(data).replace(/^\uFEFF/, ""))?.fields;
    }
    if (!fields) return;
    const link = cleanValue(fields.BGM链接);
    const id = /\/subject\/(\d+)/i.exec(link)?.[1];
    if (id) ids.add(Number(id));
    else for (const title of [fields.中文名, fields.日文名]) {
      const k = key(cleanValue(title));
      if (k && k !== "未知") custom.add(k);
    }
  };
  try {
    for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map(read));
  } catch {
    throw new Error("暂时读不到部分笔记，请稍后重试，以免重复收录。");
  }
  return row => ids.has(row.id) || custom.has(key(row.name)) || custom.has(key(row.name_cn));
}

// Share this short-lived lock with the ordinary single-import form. The vault
// remains the source of truth, including after a failed write or a note removal.
async function withSubjectLock(vault, subjectId, fn) {
  if (!subjectId) return fn();
  if (!activeWrites.has(vault)) activeWrites.set(vault, new Set());
  const pending = activeWrites.get(vault), id = String(subjectId);
  if (pending.has(id)) throw new Error("这部作品正在收录，请稍候。");
  pending.add(id);
  try { return await fn(); }
  finally { pending.delete(id); }
}

function createDrawSession(plugin, win, requestSubjects, random = Math.random) {
  let pool = [], page = -1, lastFailure = false;
  const seen = new Set();
  async function draw() {
    let contains = await libraryIndex(plugin);
    const available = r => !seen.has(r.subject.id) && !contains(r.subject);
    pool = pool.filter(available);
    if (!pool.length) {
      const cached = readCatalog(win).filter(available);
      pool = cached.map(r => ({ ...r, cached: true }));
      const useCache = pool.length && (lastFailure || win.navigator?.onLine === false ||
        pool.some(r => r.at > Date.now() - DAY));
      if (!pool.length && win.navigator?.onLine === false)
        throw new Error("离线时没有可抽的缓存作品。联网后再试一次。");
      if (!useCache) {
        const pages = rankPages.get(win) || FIRST_PAGES;
        const next = Math.floor(random() * pages);
        page = page === next ? (page + 1) % pages : next;
        try {
          const { data, total } = await requestSubjects({ sort: "rank", limit: PAGE, offset: page * PAGE });
          if (Number.isSafeInteger(total) && total > 0) rankPages.set(win, Math.ceil(total / PAGE));
          const incoming = seedCatalog(win, data).filter(available);
          if (incoming.length) pool = incoming;
          else {
            const replaced = new Set(data.map(row => row?.id));
            pool = pool.filter(r => !replaced.has(r.subject.id));
          }
          lastFailure = false;
        } catch (error) {
          lastFailure = true;
          if (!pool.length) throw new Error(error?.status === 429
            ? "Bangumi 请求较多，请稍后再试。"
            : "暂时连不上 Bangumi，本机也没有可抽的缓存。联网后再试一次。");
        }
        // A second window may have imported a candidate during the request.
        contains = await libraryIndex(plugin);
        pool = pool.filter(available);
      }
    }
    if (!pool.length) return null;
    const [picked] = pool.splice(Math.floor(random() * pool.length), 1);
    seen.add(picked.subject.id);
    return picked;
  }
  return { draw };
}

module.exports = { seedCatalog, readCatalog, createDrawSession, libraryIndex, withSubjectLock, candidate };
