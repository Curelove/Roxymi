"use strict";

/**
 * 「继续看」统一排序与最近观看时间戳追踪
 * -------------------------------------------------------------------------
 * 排序优先级（完全符合直觉，不被后台文件同步/导入修改时间打乱）：
 *   1. 最近实际观看/点击播放/断点更新/记集手札时间（降序）
 *   2. 已看集数 watchedEpisodes（降序，杜绝 0 集未看番排在已看番前面）
 *   3. 观看进度比例（降序）
 *   4. 笔记修改时间 mtime（仅作同级兜底）→ 中文片名排序
 */

const MAX_RECENT_WATCH_ENTRIES = 400;
const BACKGROUND_EVENT_TYPES = new Set(["download", "sync", "rating_sync", "local_status"]);

function parseRecordDateInfo(raw) {
  if (raw === null || raw === undefined || raw === "") return { ts: 0, dateOnly: false };
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) && t > 0 ? { ts: t, dateOnly: false } : { ts: 0, dateOnly: false };
  }
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return { ts: 0, dateOnly: false };
    // 8-digit integer like 20260930
    if (raw >= 19700101 && raw <= 21001231 && Math.floor(raw) === raw) {
      return parseRecordDateInfo(String(raw));
    }
    return { ts: raw, dateOnly: false };
  }
  const str = String(raw).trim();
  if (!str) return { ts: 0, dateOnly: false };

  // Compact 8-digit YYYYMMDD (common in frontmatter `收录日期: "20260930"`)
  const m8 = str.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m8) {
    const y = Number(m8[1]);
    const mo = Number(m8[2]);
    const da = Number(m8[3]);
    if (y >= 1970 && y <= 2100 && mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      const dt = new Date(y, mo - 1, da, 12, 0, 0);
      if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === da) {
        return { ts: dt.getTime(), dateOnly: true };
      }
    }
    return { ts: 0, dateOnly: false };
  }

  // Date-only string YYYY-MM-DD / YYYY/M/D / YYYY.M.D / YYYY年M月D日
  const mDateOnly = str.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
  if (mDateOnly) {
    const y = Number(mDateOnly[1]);
    const mo = Number(mDateOnly[2]);
    const da = Number(mDateOnly[3]);
    if (y >= 1970 && y <= 2100 && mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      const dt = new Date(y, mo - 1, da, 12, 0, 0);
      if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === da) {
        return { ts: dt.getTime(), dateOnly: true };
      }
    }
    return { ts: 0, dateOnly: false };
  }

  // Full datetime string
  const normalized = str.replace(/\./g, "-").replace(/年/g, "-").replace(/月/g, "-").replace(/日/g, "");
  const parsed = Date.parse(normalized);
  if (Number.isFinite(parsed) && parsed > 0) {
    return { ts: parsed, dateOnly: false };
  }
  return { ts: 0, dateOnly: false };
}

function parseRecordDateMs(raw) {
  return parseRecordDateInfo(raw).ts;
}

function getCanonicalAnimeWatchKey(item) {
  if (!item || typeof item !== "object") return "";
  if (item.subjectId) return `bgm:${String(item.subjectId).trim()}`;
  const fp = item.file && item.file.path ? String(item.file.path).trim() : "";
  if (fp) return `path:${fp}`;
  const name = String(item.name || "").trim();
  return name ? `name:${name}` : "";
}

function getCandidateAnimeWatchKeys(item) {
  if (!item || typeof item !== "object") return [];
  const keys = [];
  if (item.subjectId) {
    const sid = String(item.subjectId).trim();
    keys.push(`bgm:${sid}`, sid);
  }
  const fp = item.file && item.file.path ? String(item.file.path).trim().replace(/\\/g, "/") : "";
  if (fp) keys.push(`path:${fp}`, `note:${fp}`, fp);
  const name = String(item.name || "").trim();
  if (name) keys.push(`name:${name}`, `title:${name.toLowerCase()}`, name);
  return keys;
}

function getAnimeCompanionResumeTimestamp(plugin, item) {
  if (!plugin || !item || typeof item !== "object") return 0;
  const map =
    plugin.settings &&
    plugin.settings.animeCompanion &&
    plugin.settings.animeCompanion.resumePositions &&
    typeof plugin.settings.animeCompanion.resumePositions === "object"
      ? plugin.settings.animeCompanion.resumePositions
      : null;
  if (!map) return 0;

  const keySet = new Set(getCandidateAnimeWatchKeys(item));
  const itemName = String(item.name || "").trim();
  let best = 0;
  for (const [rk, rec] of Object.entries(map)) {
    if (!rec || typeof rec !== "object") continue;
    const prefix = String(rk || "").split("::ep::")[0].trim();
    const recKey = String(rec.animeKey || "").trim();
    const recName = String(rec.animeName || "").trim();
    const matched =
      (recKey && keySet.has(recKey)) ||
      (prefix && keySet.has(prefix)) ||
      (itemName && recName && recName === itemName);
    if (!matched) continue;
    const v = Number(rec.updatedAtMs || rec.updatedAt || rec.ts || 0) || 0;
    if (v > best) best = v;
  }
  return best;
}

function recordRecentAnimeWatch(plugin, item, opts = {}) {
  if (!plugin || !item || item.isSamplePreviewItem) return 0;
  const key = getCanonicalAnimeWatchKey(item);
  if (!key) return 0;
  const ts = Number.isFinite(Number(opts.timestampMs)) && Number(opts.timestampMs) > 0
    ? Math.floor(Number(opts.timestampMs))
    : Date.now();

  if (!plugin.settings || typeof plugin.settings !== "object") return ts;
  if (
    !plugin.settings.recentAnimeWatchTimestamps ||
    typeof plugin.settings.recentAnimeWatchTimestamps !== "object" ||
    Array.isArray(plugin.settings.recentAnimeWatchTimestamps)
  ) {
    plugin.settings.recentAnimeWatchTimestamps = {};
  }

  const store = plugin.settings.recentAnimeWatchTimestamps;
  const prev = Number(store[key]) || 0;
  if (ts >= prev) {
    store[key] = ts;
  }

  // Keep storage bounded to most recent MAX_RECENT_WATCH_ENTRIES entries
  const entries = Object.entries(store);
  if (entries.length > MAX_RECENT_WATCH_ENTRIES) {
    entries
      .sort((a, b) => (Number(b[1]) || 0) - (Number(a[1]) || 0))
      .slice(MAX_RECENT_WATCH_ENTRIES)
      .forEach(([oldKey]) => {
        delete store[oldKey];
      });
  }

  if (!opts.skipSave && typeof plugin.saveSettings === "function") {
    if (plugin._recentWatchSaveTid) clearTimeout(plugin._recentWatchSaveTid);
    plugin._recentWatchSaveTid = setTimeout(() => {
      plugin._recentWatchSaveTid = null;
      plugin.saveSettings().catch(() => {});
    }, 350);
  }
  return ts;
}

function getRecentWatchTimestamp(plugin, item, realEventMap = null) {
  if (!item || typeof item !== "object") return 0;
  const keys = getCandidateAnimeWatchKeys(item);
  let best = 0;

  const store =
    plugin &&
    plugin.settings &&
    plugin.settings.recentAnimeWatchTimestamps &&
    typeof plugin.settings.recentAnimeWatchTimestamps === "object"
      ? plugin.settings.recentAnimeWatchTimestamps
      : null;

  if (store) {
    for (const k of keys) {
      const v = Number(store[k]) || 0;
      if (v > best) best = v;
    }
  }

  // Also respect active media-companion resume breakpoint timestamps
  const resumeStore =
    plugin &&
    plugin.settings &&
    plugin.settings.mediaCompanion &&
    plugin.settings.mediaCompanion.resumeByAnime &&
    typeof plugin.settings.mediaCompanion.resumeByAnime === "object"
      ? plugin.settings.mediaCompanion.resumeByAnime
      : null;

  if (resumeStore) {
    for (const k of keys) {
      const rec = resumeStore[k];
      if (!rec || typeof rec !== "object") continue;
      const v = Number(rec.updatedAt || rec.updatedAtMs || rec.ts || 0) || 0;
      if (v > best) best = v;
    }
  }

  // Also respect v1.x animeCompanion.resumePositions (real video playback breakpoints)
  const companionResumeTs = getAnimeCompanionResumeTimestamp(plugin, item);
  if (companionResumeTs > best) best = companionResumeTs;

  // Real user watch events (episode / review / play — excludes background import/plan/mtime)
  if (realEventMap && typeof realEventMap.get === "function") {
    for (const k of keys) {
      const rawVal = realEventMap.get(k);
      const v = typeof rawVal === "object" && rawVal !== null ? Number(rawVal.ts) || 0 : Number(rawVal) || 0;
      if (v > best) best = v;
    }
  }

  return best;
}

function buildRealWatchEventMap(events) {
  const map = new Map();
  if (!Array.isArray(events)) return map;
  const WATCH_TYPES = new Set(["episode", "review", "play"]);
  for (const ev of events) {
    if (!ev || ev.derived === true) continue;
    if (!WATCH_TYPES.has(ev.type)) continue;
    const key = String(ev.key || "").trim();
    if (!key) continue;
    const ts = ev._d && typeof ev._d.getTime === "function"
      ? ev._d.getTime()
      : Number(ev.ts || ev.timestamp || 0);
    if (!Number.isFinite(ts) || ts <= 0) continue;
    const prev = map.get(key) || 0;
    if (ts > prev) map.set(key, ts);
  }
  return map;
}

/**
 * 构建所有「真实用户行为」事件索引（episode / review / play / rate / complete / start / plan / drop），
 * 严格排除基于文件 mtime 推导的 derived 事件和后台下载/同步事件。
 */
function buildRealActivityEventMap(events) {
  const map = new Map();
  if (!Array.isArray(events)) return map;
  for (const ev of events) {
    if (!ev || ev.derived === true) continue;
    const type = String(ev.type || "").toLowerCase();
    if (!type || BACKGROUND_EVENT_TYPES.has(type)) continue;
    const key = String(ev.key || "").trim();
    if (!key) continue;
    const ts = ev._d && typeof ev._d.getTime === "function"
      ? ev._d.getTime()
      : Number(ev.ts || ev.timestamp || 0);
    if (!Number.isFinite(ts) || ts <= 0) continue;
    const prev = map.get(key);
    if (!prev || ts > prev.ts) {
      map.set(key, { ts, type });
    }
  }
  return map;
}

/**
 * 计算某部动画最近一次「真实用户活动」时间戳（绝不读取文件 OS mtime，避免后台评分/本地状态同步伪造“刚刚”）：
 *   1. 非 derived 的真实行为事件（看集/打分/手札/改状态/导入）
 *   2. 最近观看/点击播放记录（recentAnimeWatchTimestamps）
 *   3. 媒体伴侣真实视频断点时间（animeCompanion.resumePositions / mediaCompanion.resumeByAnime）
 *   4. 笔记内手札显式日期（review.date / createdAt / updatedAt）
 *   5. 若上述全无，则回退到 frontmatter 收录日期（kind: "record_date"），绝不使用 mtime
 */
function getLastUserActivityInfo(plugin, item, eventsOrMap = null) {
  if (!item || typeof item !== "object") {
    return { ts: 0, kind: "none", dateOnly: false };
  }
  const keys = getCandidateAnimeWatchKeys(item);
  let bestTs = 0;
  let bestKind = "none";
  let bestDateOnly = false;

  const consider = (ts, kind, dateOnly = false) => {
    const n = Number(ts) || 0;
    if (!Number.isFinite(n) || n <= 0) return;
    // Prefer exact-timestamp user events over date-only review approximations on the same day
    if (bestTs > 0 && !bestDateOnly && dateOnly) {
      if (Math.abs(n - bestTs) < 86400000) return;
    }
    if (n > bestTs || (n === bestTs && bestDateOnly && !dateOnly)) {
      bestTs = n;
      bestKind = kind;
      bestDateOnly = Boolean(dateOnly);
    }
  };

  // 1) Real non-derived events
  const evMap =
    eventsOrMap && typeof eventsOrMap.get === "function"
      ? eventsOrMap
      : Array.isArray(eventsOrMap)
        ? buildRealActivityEventMap(eventsOrMap)
        : null;
  if (evMap) {
    for (const k of keys) {
      const rec = evMap.get(k);
      if (!rec) continue;
      if (typeof rec === "object") {
        consider(rec.ts, rec.type || "event", false);
      } else {
        consider(rec, "event", false);
      }
    }
  }

  // 2) Explicit watch clicks / play launches
  const watchStore =
    plugin &&
    plugin.settings &&
    plugin.settings.recentAnimeWatchTimestamps &&
    typeof plugin.settings.recentAnimeWatchTimestamps === "object"
      ? plugin.settings.recentAnimeWatchTimestamps
      : null;
  if (watchStore) {
    for (const k of keys) {
      consider(watchStore[k], "play", false);
    }
  }

  // 3) Video playback breakpoints
  const companionTs = getAnimeCompanionResumeTimestamp(plugin, item);
  if (companionTs > 0) consider(companionTs, "play", false);

  const legacyResume =
    plugin &&
    plugin.settings &&
    plugin.settings.mediaCompanion &&
    plugin.settings.mediaCompanion.resumeByAnime &&
    typeof plugin.settings.mediaCompanion.resumeByAnime === "object"
      ? plugin.settings.mediaCompanion.resumeByAnime
      : null;
  if (legacyResume) {
    for (const k of keys) {
      const rec = legacyResume[k];
      if (!rec || typeof rec !== "object") continue;
      consider(rec.updatedAt || rec.updatedAtMs || rec.ts || 0, "play", false);
    }
  }

  // 4) Explicit dated reviews inside note (never falling back to file.stat.mtime)
  if (Array.isArray(item.reviews)) {
    for (const rv of item.reviews) {
      if (!rv || typeof rv !== "object") continue;
      const body = String(rv.text || rv.content || "").trim();
      if (!body) continue;
      const rawDate = rv.createdAt || rv.updatedAt || rv.date || rv.timestamp;
      const parsed = parseRecordDateInfo(rawDate);
      if (parsed.ts > 0) {
        consider(parsed.ts, "review", parsed.dateOnly);
      }
    }
  }

  if (bestTs > 0) {
    return { ts: bestTs, kind: bestKind, dateOnly: bestDateOnly };
  }

  // 5) Honest fallback: frontmatter recordDate (never OS mtime)
  const recInfo = parseRecordDateInfo(item.recordDate);
  if (recInfo.ts > 0) {
    return { ts: recInfo.ts, kind: "record_date", dateOnly: true };
  }

  return { ts: 0, kind: "none", dateOnly: false };
}

function sortContinueWatchingItems(items, opts = {}) {
  const list = Array.isArray(items) ? items.slice() : [];
  const plugin = opts.plugin || null;
  const eventMap = opts.eventMap || (Array.isArray(opts.events) ? buildRealWatchEventMap(opts.events) : null);

  return list.sort((a, b) => {
    // 1. 最近实际观看/点击播放时间优先（降序）
    const ta = getRecentWatchTimestamp(plugin, a, eventMap);
    const tb = getRecentWatchTimestamp(plugin, b, eventMap);
    if (tb !== ta) return tb - ta;

    // 2. 其次按已观看集数排序（降序），未看（0 集）绝不压在已看番剧前面
    const wa = Math.max(0, Number(a?.watchedEpisodes) || 0);
    const wb = Math.max(0, Number(b?.watchedEpisodes) || 0);
    if (wb !== wa) return wb - wa;

    // 3. 集数相同时比较完成度比例
    const totA = Math.max(0, Number(a?.totalEpisodes) || 0);
    const totB = Math.max(0, Number(b?.totalEpisodes) || 0);
    const ratioA = totA > 0 ? wa / totA : 0;
    const ratioB = totB > 0 ? wb / totB : 0;
    if (Math.abs(ratioB - ratioA) > 1e-6) return ratioB - ratioA;

    // 4. 同为未看或进度完全一致时，优先按收录日期，再按笔记修改时间与中文名稳定兜底
    const ra = parseRecordDateMs(a?.recordDate);
    const rb = parseRecordDateMs(b?.recordDate);
    if (rb !== ra) return rb - ra;

    const ma = Number(a?.file?.stat?.mtime) || 0;
    const mb = Number(b?.file?.stat?.mtime) || 0;
    if (mb !== ma) return mb - ma;

    return String(a?.name || "").localeCompare(String(b?.name || ""), "zh-CN");
  });
}

module.exports = {
  parseRecordDateMs,
  getCanonicalAnimeWatchKey,
  getCandidateAnimeWatchKeys,
  getAnimeCompanionResumeTimestamp,
  recordRecentAnimeWatch,
  getRecentWatchTimestamp,
  buildRealWatchEventMap,
  buildRealActivityEventMap,
  getLastUserActivityInfo,
  sortContinueWatchingItems
};
