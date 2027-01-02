"use strict";

// This module has no transport. The computer keeps the note map. A phone can
// return only a row number and one or two changed scalar fields for that batch.
const { getSubjectOnairSites } = require("./watch-source-catalog-core");
const { noteFieldIssues } = require("./note-scope");
const { sameMobileReceipt } = require("./settings-snapshot");
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_EPISODES = 99999;
const FORMAT = "roxymi.changes/1";
const busy = new WeakSet();

const playback = [
  [/^https:\/\/(?:www\.|m\.)?bilibili\.com\/(?:bangumi\/(?:play\/(?:ss|ep)\d+|media\/md\d+)|video\/(?:BV[\da-zA-Z]+|av\d+))\/?$/, "哔哩哔哩"],
  [/^https:\/\/v\.qq\.com\/x\/(?:cover\/[a-zA-Z0-9]+(?:\/[a-zA-Z0-9]+)?|page\/[a-zA-Z0-9]+)\.html$/, "腾讯视频"],
  [/^https:\/\/www\.iqiyi\.com\/[av]_[a-zA-Z0-9_-]+\.html$/, "爱奇艺"],
  [/^https:\/\/v\.youku\.com\/v_show\/id_[a-zA-Z0-9=_-]+\.html$/, "优酷"],
  [/^https:\/\/www\.mgtv\.com\/[bh]\/\d+(?:\/\d+)?\.html$/, "芒果 TV"],
  [/^https:\/\/www\.netflix\.com\/(?:title|watch)\/\d+$/, "Netflix"]
];
function publicWatchUrl(input) {
  if (typeof input !== "string" || input.length > 260 || /[\s\\]/.test(input)) return null;
  const match = playback.find(([pattern]) => pattern.test(input));
  return match ? { url: input, site: match[1] } : null;
}

function safeName(value) {
  const s = String(value || "").trim();
  if (/[\r\n]|:\/\/|[A-Za-z]:\\|\\\\|(?:token|password|secret|apikey)\s*=/i.test(s)) return "";
  return s.slice(0, 190);
}
function stateName(s) {
  return /^(?:在看|看过|想看|搁置|抛弃|已看|看完|追番中|已看完|未看|弃番|观看中|未设置)$/.test(s) ? s : "其他";
}
// Dashboard tags can include arbitrary private labels. Keep only familiar genre
// names, never the original tag list or notes.
const genres = new Set(("日常 校园 青春 热血 搞笑 恋爱 爱情 喜剧 剧情 科幻 奇幻 玄幻 魔法 魔法少女 冒险 " +
  "异世界 悬疑 推理 犯罪 历史 机战 机甲 战斗 动作 竞技 运动 足球 篮球 排球 棒球 " +
  "音乐 乐队 偶像 舞蹈 治愈 治愈系 温馨 感动 催泪 友情 亲情 百合 轻百合 纯爱 " +
  "美食 旅行 职场 社团 生活 家庭 成长 战争 军事 游戏 穿越 转生 宫廷 古风 武侠 童话 神话 " +
  "妖怪 神魔 恐怖 惊悚 黑暗 心理 哲理 科学 原创 漫改 小说改 轻改 游戏改").split(" "));
function facets(item) {
  const year = [item.year, item.airDate].map(field => String(field || "")
    .match(/^((?:18|19|20|21)\d{2})(?:年|[-./]|$)/)?.[1]).find(Boolean) || "";
  const genre = [...new Set(String(item.tags || "").split(/[,，、#;；\s]+/).filter(t => genres.has(t)))].slice(0,6);
  return { year, genre };
}
function validScore(n) {
  return n === null || (Number.isFinite(n) && n >= 0.1 && n <= 10 && Number.isInteger(n * 10));
}
function baseline(item) {
  const total = Number(item.totalEpisodes);
  return {
    path: item.file.path, subject: String(item.subjectId || ""),
    title: safeName(item.name), state: stateName(item.state),
    total: Number.isInteger(total) && total > 0 && total <= MAX_EPISODES ? total : null,
    watchedEpisodes: Number(item.watchedEpisodes ?? 0), score: item.personalScore ?? null,
    cleared: !!item.personalScoreCleared
  };
}
function transferScope(options) {
  return { watchingOnly: options?.watchingOnly === true, includeScores: options?.includeScores !== false };
}
function makeBatch(items, map, batch, options) {
  const scope = transferScope(options);
  const rows = [], list = [], paths = new Set();
  if (!/^[0-9a-f]{32}$/.test(batch)) throw Error("生成本次编号失败，请重新导出。");
  let skipped = 0;
  const sorted = items.filter(i => i?.file?.path && !i.isSamplePreviewItem)
    .sort((a, b) => Number(b.state === "在看") - Number(a.state === "在看"));
  for (const item of sorted) {
    if (scope.watchingOnly && !["在看", "追番中", "观看中"].includes(item.state)) continue;
    const row = baseline(item);
    if (!scope.includeScores) {
      delete row.score;
      delete row.cleared;
    }
    const { title, state, total, score, watchedEpisodes } = row;
    if (!title || (scope.includeScores && !validScore(score)) || !Number.isFinite(watchedEpisodes) ||
        watchedEpisodes < 0 || watchedEpisodes > MAX_EPISODES || paths.has(row.path)) {
      skipped++;
      continue;
    }
    const watch = publicWatchUrl(item.watchUrl) ||
      getSubjectOnairSites(map, item.subjectId).map(s => publicWatchUrl(s.url)).find(Boolean);
    paths.add(row.path);
    list.push({ id: rows.length, title, alias: safeName(item.japaneseName), ...facets(item), state, total,
      ...(scope.includeScores ? {score} : {}), watchedEpisodes, watch: watch || null });
    rows.push(row);
  }
  if (!rows.length && scope.watchingOnly) throw Error("没有可导出的在看作品。请切换到「全部番剧」或先在电脑标为在看。");
  if (!rows.length) throw Error("没有可导出的作品。请先在电脑收录番剧，示例样片不会导出。");
  if (rows.length > 20000) throw Error("作品超过 2 万部，暂时无法生成单份手机清单。");
  return { receipt: { batch, rows, scope }, page: { batch, list, scope, format: FORMAT }, skipped };
}

function ownKeysOnly(value, allowed) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).every(k => allowed.includes(k));
}
function parseChanges(text, receipt) {
  if (!receipt?.rows) throw Error("这台电脑还没有对应的手机清单，请先导出。");
  if (typeof text !== "string" || text.length > MAX_BYTES) throw Error("回传内容不能超过 2 MB。");
  let data;
  try { data = JSON.parse(text.trim()); } catch { throw Error("请选择手机导出的 JSON 文件，或粘贴完整的回传文字。"); }
  if (!ownKeysOnly(data, ["batch","format","changes"]) || data.format !== FORMAT ||
      !Array.isArray(data.changes))
    throw Error("文件格式不匹配，请用手机页面底部的导出功能。");
  if (data.batch !== receipt.batch) throw Error("编号不符。旧清单已失效，请用本机最新编号的清单回传。");
  if (data.changes.length > receipt.rows.length) throw Error("变更作品数超过本轮清单，请在手机重新导出。");
  const seen = new Set();
  for (const change of data.changes) {
    if (!ownKeysOnly(change, ["id","score","watchedEpisodes"]) || !Number.isInteger(change.id) ||
        change.id < 0 || change.id >= receipt.rows.length || seen.has(change.id) ||
        (change.score === undefined && change.watchedEpisodes === undefined))
      throw Error("作品编号重复、无效或包含未知字段，已取消整份导入。");
    seen.add(change.id);
    const row = receipt.rows[change.id];
    if (change.score !== undefined && receipt.scope?.includeScores === false)
      throw Error("本轮只接收进度，不能回传评分。请使用这份清单导出的文件。");
    if (change.score !== undefined && (!validScore(change.score) || change.score === row.score))
      throw Error("评分无效或没有变化，请在手机重新导出。");
    const ep = change.watchedEpisodes;
    if (ep !== undefined && (!Number.isInteger(ep) || ep < 0 || ep > (row.total || MAX_EPISODES) ||
        ep === row.watchedEpisodes)) throw Error("集数无效或没有变化，请在手机重新导出。");
  }
  return data.changes;
}

function compareField(key, base, now, value, issues) {
  const before = base[key], computer = now[key];
  const progress = key === "watchedEpisodes";
  let kind = "ready", reason = "";
  if (issues[key]) {
    kind = "blocked"; reason = issues[key];
  } else if (computer === value) {
    kind = "same";
  } else if (progress && (now.total !== base.total || now.state !== base.state)) {
    // The meaning/range of a progress value may have changed. The score is independent.
    kind = "blocked";
    reason = now.total !== base.total ? "总集数已变，请重新导出清单" : "观看状态已变，请重新导出清单";
  } else if (progress ? !Number.isFinite(computer) || computer < 0 || computer > (now.total || MAX_EPISODES)
                      : !validScore(computer)) {
    kind = "blocked"; reason = "请先核对电脑里的记录";
  } else if (before !== computer || (!progress && now.cleared !== base.cleared)) {
    kind = "conflict"; reason = "两端都改过";
  } else if (value === null || (progress && value < computer)) {
    kind = "confirm"; reason = value === null ? "手机清除了评分" : "手机进度更早";
  }
  return Object.freeze({ key, before, computer, phone: value, kind, reason });
}

function canSelect(field) {
  return field.kind === "ready" || field.kind === "conflict" || field.kind === "confirm";
}

// The selection contains field objects created locally, never keys or
// replacement values supplied by a phone. Rebuild one patch per note.
function selectedPatch(fields, selected) {
  const patch = { _skipAutoPush: true };
  for (const field of fields) {
    if (canSelect(field) && selected.has(field)) patch[field.key] = field.phone;
  }
  return Object.keys(patch).length > 1 ? patch : null;
}

// A retry must not reselect a ready value the user deliberately left on the
// computer, or bring back an already written row with the same display name.
function failedDraft(plan, outcomes) {
  const changes = [];
  for (const row of plan.rows) {
    if (outcomes.get(row) !== "failed") continue;
    const change = { id: row.change.id };
    for (const f of row.fields) {
      if (canSelect(f) && plan.selected.has(f)) change[f.key] = f.phone;
    }
    if (Object.keys(change).length > 1) changes.push(change);
  }
  return JSON.stringify({ format: FORMAT, batch: plan.receipt.batch, changes });
}

async function inspectRow(plugin, base, change) {
  const result = { title: base.title, kind: "conflict", details: [], fields: [] };
  const vault = plugin.app.vault;
  const file = vault.getAbstractFileByPath(base.path);
  if (!file || file.path !== base.path) return { ...result, reason: "笔记移动或已移除" };
  const expected = await vault.read(file);
  const items = await plugin.collectDashboardItems({ onlyFile: file, skipTagHydration: true });
  const item = items.find(i => i?.file?.path === base.path && !i.isSamplePreviewItem);
  if (!item) return { ...result, reason: "找不到原作品" };
  const now = baseline(item);
  if (now.title !== base.title || now.subject !== base.subject)
    return { ...result, reason: "原笔记的作品已变更" };
  const issues = noteFieldIssues(expected, now.watchedEpisodes, now.score);
  const fields = [];
  for (const key of ["watchedEpisodes", "score"]) {
    if (change[key] === undefined) continue;
    const field = compareField(key, base, now, change[key], issues);
    fields.push(field);
    if (field.kind !== "same") {
      result.details.push((key === "score" ? "评分 " : "已看 ") +
        (field.computer ?? "未评") + " → " + (field.phone ?? "清除"));
    }
  }
  if (fields.every(f => f.kind === "same")) return { ...result, kind: "same", fields };
  if (base.used) return { ...result, reason: "这部作品已写入过，请重新导出清单" };
  if (!fields.some(canSelect)) return { ...result, fields, reason: fields.find(f => f.reason)?.reason };
  const issue = fields.find(f => f.kind === "conflict" || f.kind === "blocked");
  const patch = selectedPatch(fields, new Set(fields.filter(f => f.kind === "ready")));
  return { ...result, kind: issue ? "conflict" : "ready", reason: issue?.reason,
    fields, item, patch, expected, base, now, change: Object.freeze(change) };
}

// A filesystem change can arrive before the host's debounced settings event.
// Read only the persisted receipt for comparison. A desktop peek must not
// advance its settings merge base or consume the pending external change.
async function checkPersistedReceipt(plugin, expected) {
  let stored;
  try {
    if (typeof plugin.app?._peekMobileReceipt === "function") {
      stored = await plugin.app._peekMobileReceipt();
    } else if (typeof plugin.loadData === "function") {
      stored = (await plugin.loadData())?.mobileSyncReceipt;
    } else {
      stored = plugin.settings.mobileSyncReceipt;
    }
  } catch {
    throw Error("未能读取电脑上的清单编号，请稍后重新核对。");
  }
  if (plugin.unloaded || expected !== plugin.settings.mobileSyncReceipt ||
      (expected == null ? stored != null : !sameMobileReceipt(expected, stored))) {
    throw Error("编号已更换、作废或清单有变化，请重新预览。");
  }
}

async function previewChanges(plugin, text) {
  const receipt = plugin.settings.mobileSyncReceipt;
  const changes = parseChanges(text, receipt);
  await checkPersistedReceipt(plugin, receipt);
  const rows = [], selected = new Set();
  for (const change of changes) {
    if (plugin.unloaded || receipt !== plugin.settings.mobileSyncReceipt) throw Error("编号已更换，请重新预览。");
    try {
      const row = await inspectRow(plugin, receipt.rows[change.id], change);
      rows.push(row);
      for (const field of row.fields) if (field.kind === "ready") selected.add(field);
    } catch {
      rows.push({ title: receipt.rows[change.id].title, kind: "conflict",
        reason: "无法读取笔记", details: [], fields: [] });
    }
  }
  if (plugin.unloaded || receipt !== plugin.settings.mobileSyncReceipt) throw Error("编号已更换，请重新预览。");
  return { rows, receipt, selected };
}

async function exclusive(plugin, action) {
  if (busy.has(plugin)) throw Error("正在处理另一份清单，请稍后重试。");
  busy.add(plugin);
  try { return await action(); }
  finally { busy.delete(plugin); }
}

async function prepareExport(plugin, crypto, options, expected = plugin.settings.mobileSyncReceipt) {
  return exclusive(plugin, async () => {
    const previous = plugin.settings.mobileSyncReceipt;
    const priorScope = plugin.settings.mobileSyncScope;
    if (plugin.unloaded || previous !== expected) throw Error("编号已变化，请核对后再导出。");
    const items = await plugin.collectDashboardItems({ skipTagHydration: true });
    const batch = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,"0")).join("");
    const payload = makeBatch(items, plugin._bm11OnairMap, batch, options);
    if (plugin.unloaded || previous !== plugin.settings.mobileSyncReceipt) throw Error("编号已变化，请核对后再导出。");
    await checkPersistedReceipt(plugin, previous);
    plugin.settings.mobileSyncReceipt = payload.receipt;
    plugin.settings.mobileSyncScope = payload.receipt.scope;
    try { await plugin.saveSettings(); }
    catch {
      if (plugin.settings.mobileSyncReceipt === payload.receipt) {
        plugin.settings.mobileSyncReceipt = previous ?? null;
        plugin.settings.mobileSyncScope = priorScope;
      }
      throw Error("电脑未能保存本次编号，已取消导出。");
    }
    const stored = plugin.settings.mobileSyncReceipt;
    if (plugin.unloaded || stored?.batch !== batch) throw Error("其他窗口已更换编号，请重新核对。");
    return { ...payload, receipt:stored };
  });
}

async function invalidateReceipt(plugin, expected) {
  return exclusive(plugin, async () => {
    if (!expected || plugin.unloaded || expected !== plugin.settings.mobileSyncReceipt)
      throw Error("原编号已变化，请重新核对。");
    await checkPersistedReceipt(plugin, expected);
    plugin.settings.mobileSyncReceipt = null;
    try { await plugin.saveSettings(); }
    catch {
      if (plugin.settings.mobileSyncReceipt === null) plugin.settings.mobileSyncReceipt = expected;
      throw Error("作废编号失败，请保留原文件后重试。");
    }
    if (plugin.unloaded || plugin.settings.mobileSyncReceipt)
      throw Error("编号已变化，请重新核对。");
  });
}

async function applyPreview(plugin, plan) {
  return exclusive(plugin, async () => {
    const current = () => !plugin.unloaded && plan.receipt === plugin.settings.mobileSyncReceipt;
    if (!current()) throw Error("编号已更换，请重新预览。");
    const applied = [], failed = [], selected = new Set(plan.selected), outcomes = new Map();
    const consumed = [];
    await checkPersistedReceipt(plugin, plan.receipt);
    let checkedAt = Date.now();
    for (const row of plan.rows) {
      const patch = selectedPatch(row.fields, selected);
      if (!patch || !row.base) continue;
      const { base, item, expected, change } = row;
      let ok = false;
      try {
        if (current() && !base.used && item.file.path === base.path && plan.receipt.rows[change.id] === base) {
          // The personal score can come from a local cache even when the file
          // is identical. Refresh it before the final, guarded text update.
          const fresh = await inspectRow(plugin, base, change);
          if (fresh.item && fresh.expected === expected && fresh.item.file === item.file &&
              Object.keys(row.now).every(k => fresh.now[k] === row.now[k]) && current() && !base.used) {
            // Large imports can take longer than the settings watcher. Keep
            // checking without re-parsing the entire settings file per row.
            if (Date.now() - checkedAt >= 400) {
              await checkPersistedReceipt(plugin, plan.receipt);
              checkedAt = Date.now();
            }
            ok = await plugin.quickUpdateAnimeNote(fresh.item, patch, {
              mobileExpectedContent: expected, path: base.path, current
            });
          }
        }
      } catch { /* Leave this row available for a fresh preview. */ }
      outcomes.set(row, ok ? "applied" : "failed");
      if (ok) {
        consumed.push(base);
        applied.push(row.title);
      } else failed.push(row.title);
    }
    if (applied.length) {
      // Commit the use markers, activity and score cache together. A new
      // export in a second app must survive a change during this import.
      try {
        await checkPersistedReceipt(plugin, plan.receipt);
        for (const base of consumed) base.used = true;
        await plugin.saveSettings();
        await checkPersistedReceipt(plugin, plan.receipt);
      } catch {
        for (const base of consumed) base.used = true;
        return { applied, failed, outcomes, historyError: true };
      }
    }
    return { applied, failed, outcomes };
  });
}
module.exports = { MAX_BYTES, transferScope, invalidateReceipt, canSelect, failedDraft, makeBatch, publicWatchUrl, parseChanges, previewChanges, applyPreview, prepareExport };
