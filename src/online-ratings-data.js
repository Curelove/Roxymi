"use strict";
// Public monthly pages and explicit subject lookups share one anonymous rate limiter.
// Do not pass the user's headers, title searches, watchlist or local paths here.
const { rating } = require("./reading-score.js");
const API = "https://api.bgm.tv/v0/subjects";
const UA = "Curelove/Roxymi (https://github.com/Curelove/Roxymi)";
const CLIENTS = new WeakMap();
const LIMIT = 50;
const PAGE_BUDGET = 18;
const MAX_ROWS = LIMIT * PAGE_BUDGET;
const DEFAULT_MIN = 50;
const MAX_SELECTIONS = 600;
const stamp = n => Number.isSafeInteger(n) && n > 0;
const safeCount = n => Number.isSafeInteger(n) && n >= 0;
const validID = n => stamp(n) && n <= 2147483647;
const two = n => String(n).padStart(2, "0");
const compact = (s, len) => typeof s === "string"
  ? s.replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]+/g, " ").trim().slice(0, len)
  : "";

function failure(code, status = 0) {
  return Object.assign(new Error(code), { code, status });
}

function requestSubjects(args = {}, request = require("obsidian").requestUrl) {
  const {year, month, limit = LIMIT, offset = 0, sort} = args;
  const byMonth = year !== undefined || month !== undefined;
  if (!Number.isInteger(limit) || limit < 1 || limit > LIMIT || !safeCount(offset) ||
      (sort !== undefined && !["date", "rank"].includes(sort)) ||
      (byMonth && (!Number.isInteger(year) || year < 1900 || year > 2199 ||
        !Number.isInteger(month) || month < 1 || month > 12))) {
    return Promise.reject(failure("query"));
  }
  const url = API + "?type=2" + (byMonth ? "&year=" + year + "&month=" + month : "") +
    (sort ? "&sort=" + sort : "") + "&limit=" + limit + "&offset=" + offset;
  return requestJSON(url, request, byMonth ? 66000 : 14000).then(page => {
    if (!Array.isArray(page?.data) || page.data.length > limit || !safeCount(page.total) ||
        page.total < page.data.length ||
        (page.offset !== undefined && page.offset !== offset) ||
        (page.limit !== undefined && (!stamp(page.limit) || page.limit > limit))) {
      throw failure("format");
    }
    return {data:page.data, total:page.total, offset, limit:page.limit ?? limit};
  });
}

// Deliberately only called for an explicit jump. Never send a name, notes or personal scores.
// Some films appear in the release quarter even when the local file records the premiere.
async function requestTarget(id, request = require("obsidian").requestUrl) {
  if (!validID(id)) throw failure("query");
  const raw = await requestJSON(API + "/" + id, request);
  if (raw?.id !== id || typeof raw.date !== "string") throw failure("format");
  const row = publicRow(raw, Date.now(), raw.date.slice(0,7));
  if (!row) throw failure("format");
  const dates = Array.isArray(raw.infobox) ? raw.infobox : [];
  function dateOf(key) {
    const date = dates.find(item => item?.key === key)?.value;
    const parsed = typeof date === "string" && date.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日/);
    if (!parsed) return "";
    const iso = parsed[1] + "-" + two(parsed[2]) + "-" + two(parsed[3]);
    return periodOf(iso) ? iso : "";
  }
  return {row, release:dateOf("发售日期") === row.date, premiere:dateOf("上映年度")};
}

// A comparison to another quarter never inserts a title into its rows or changes ranks.
function compareOutside(row, model, minimum) {
  if (!row || row.score === null || !row.votes || row.votes < minimum || !model.eligible) return null;
  let lower = 0, tied = 0;
  for (const candidate of model.rows) {
    if (candidate.id === row.id) return null;
    if (!candidate.rank) continue;
    if (candidate.score < row.score) lower++;
    else if (candidate.score === row.score) tied++;
  }
  return {lower, tied, total:model.eligible};
}

function requestJSON(url, request, timeout = 14000, body) {
  if (!CLIENTS.has(request)) CLIENTS.set(request, {pending:new Map(), until:0});
  const client = CLIENTS.get(request);
  const key = body ? url + "\n" + body : url;
  if (client.pending.has(key)) return client.pending.get(key);
  if (client.until > Date.now()) return Promise.reject(failure("limited", 429));
  function failed(status, headers) {
    if (status === 429) {
      const seconds = Number(headers?.["retry-after"] ?? headers?.["Retry-After"]);
      client.until = Date.now() + 1000 * Math.min(3600, Math.max(30, seconds || 60));
      return failure("limited", status);
    }
    if ([408,504,522,524].includes(status)) return failure("timeout", status);
    if ([502,503,521,523].includes(status)) return failure("service", status);
    return failure("network", status);
  }
  const job = (async () => {
    let timer;
    try {
      const query = {url, method:"GET", headers:{"User-Agent":UA, Accept:"application/json"}, throw:false};
      if (body) {
        query.method = "POST";
        query.headers["Content-Type"] = "application/json";
        query.body = body;
      }
      let response;
      try {
        response = await Promise.race([
          request(query),
          new Promise((_, reject) => { timer = setTimeout(() => reject(failure("timeout")), timeout); })
        ]);
      } catch (error) {
        if (error?.status) throw failed(error.status,error.headers);
        if (/timeout|timed[ _-]*out/i.test(String(error?.code)+" "+String(error?.message))) throw failure("timeout");
        throw failure("network");
      }
      if (response?.status !== 200) throw failed(response?.status, response?.headers);
      try { return response.json || (response.text && JSON.parse(response.text)); }
      catch (_) { throw failure("format"); }
    } finally { clearTimeout(timer); }
  })().finally(() => client.pending.delete(key));
  client.pending.set(key, job);
  return job;
}

function currentSeason(now = new Date()) {
  return now.getFullYear() + "-" + two(Math.floor(now.getMonth() / 3) * 3 + 1);
}
function periodOf(date) {
  if (!/^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(date)) return "";
  const check = Date.parse(date + "T00:00:00Z");
  if (!Number.isFinite(check) || new Date(check).toISOString().slice(0, 10) !== date) return "";
  return date.slice(0,5) + two(1 + 3 * Math.floor((Number(date.slice(5,7)) - 1) / 3));
}
const validSeason = key => /^(?:19|20|21)\d{2}-(01|04|07|10)$/.test(key);

function publicRow(raw, at, month) {
  if (!raw || raw.type !== 2 || raw.nsfw !== false || raw.locked || !validID(raw.id) ||
      typeof raw.date !== "string" || !raw.date.startsWith(month + "-") || !periodOf(raw.date)) return null;
  const cn = compact(raw.name_cn, 180);
  const native = compact(raw.name, 180);
  if (!cn && !native) return null;
  const votes = safeCount(raw.rating?.total) ? raw.rating.total : null;
  const score = votes !== 0 && typeof raw.rating?.score === "number" && raw.rating.score >= 1
    ? rating(raw.rating, "score") : null;
  return {
    id:raw.id, title:cn || native, alias:cn && cn !== native ? native : "",
    date:raw.date, format:compact(raw.platform, 24) || "其他", score, votes, at
  };
}

const validAt = (at, now) => stamp(at) && at <= now + 5 * 60000;
function readRow(row, now) {
  if (!validID(row?.id) || !validAt(row.at, now) || typeof row.date !== "string" || !periodOf(row.date) ||
      !compact(row.title, 180) || !compact(row.format, 24) ||
      (row.score !== null && (typeof row.score !== "number" || row.score < 1 || row.votes === 0 || rating(row, "score") !== row.score)) ||
      (row.votes !== null && !safeCount(row.votes))) return null;
  return {id:row.id, title:compact(row.title, 180), alias:compact(row.alias, 180),
    date:row.date, format:compact(row.format, 24), score:row.score, votes:row.votes, at:row.at};
}

// A complete snapshot means all three months were read to the final page.
// Visibility, validity and deduplication are reported separately from raw coverage.
async function readMonthPages(key, options = {}) {
  if (!validSeason(key)) throw failure("query");
  const {active = () => true, progress, onPage, request, now = Date.now} = options;
  const year = Number(key.slice(0,4)), start = Number(key.slice(5));
  const records = new Map();
  const at = now();
  let seen = 0, total = 0, months = 0, pages = 0, attempts = 0, incomplete = "";
  const snapshot = reason => ({key, at, seen, total, months, pages, reason, items:[...records.values()]});
  const queue = [start,start+1,start+2].map(month=>({month, offset:0}));
  const stalled = [];
  // Confirm the first request before pipelining. Keep each month's cursor sequential.
  // Cursors remain independent if one month stalls. Never continue after a rate limit.
  while (queue.length || (pages && stalled.length)) {
    // The provider may time out a cold page while other months still work.
    // Retry only that cursor once, after confirmed progress, within the same budget.
    if (!queue.length) queue.push(...stalled.splice(0));
    if (!active()) throw failure("cancelled");
    if (attempts >= PAGE_BUDGET) return snapshot("budget");
    const batch = queue.splice(0, Math.min(PAGE_BUDGET-attempts, pages || stalled.length ? 2 : 1));
    attempts += batch.length;
    progress?.({months, pages, seen, total, loading:batch.map(x=>x.month), retry:batch.some(x=>x.retry),
      partial:pages ? snapshot("stopped") : null});
    if (!active()) throw failure("cancelled");
    const settled = await Promise.allSettled(batch.map(({month,offset})=>
      requestSubjects({year, month, limit:LIMIT, offset, sort:"date"}, request)
    ));
    if (!active()) throw failure("cancelled");
    let failureReason = "";
    for (let i=0;i<settled.length;i++) {
      const step = batch[i], result = settled[i];
      if (result.status === "rejected") {
        const code = result.reason?.code;
        if (code === "timeout" || code === "service") {
          if (step.retry) incomplete = code;
          else stalled.push({...step,retry:code});
        } else if (failureReason !== "limited") {
          failureReason = ["limited","format"].includes(code) ? code : "network";
        }
        continue;
      }
      const {month,offset} = step;
      const response = result.value;
      const page = response.data;
      const expected = step.expected ?? response.total;
      if (offset === 0) total += expected;
      if (expected !== response.total || expected < offset + page.length ||
          (!page.length && offset < expected)) {
        failureReason = failureReason || "changed";
        continue;
      }
      pages++;
      for (const raw of page) {
        const row = publicRow(raw, at, year + "-" + two(month));
        if (row) records.set(row.id, row);
      }
      seen += page.length;
      if (offset + page.length < expected) {
        queue.unshift({month, offset:offset + page.length, expected});
      } else months++;
      // The random pool validates its own fields and evicts newly locked entries.
      if (page.length && onPage) {
        try { onPage(page); } catch (_) { /* It must not affect the ranking. */ }
      }
    }
    if (failureReason) return snapshot(failureReason);
  }
  return snapshot(incomplete || stalled[0]?.retry || "");
}

// A heat search and a calendar listing do not cover exactly the same works.
// Never merge them, use a sample for a final rank, or replace a complete cache.
const SAMPLE_LIMIT = 20;
async function searchPreview(key, {request = require("obsidian").requestUrl, now = Date.now}) {
  const year = Number(key.slice(0,4)), end = Number(key.slice(5)) + 2;
  const lastDay = new Date(Date.UTC(year,end,0)).toISOString().slice(0,10);
  const body = JSON.stringify({keyword:"", sort:"heat", filter:{
    type:[2], air_date:[">="+key+"-01","<="+lastDay]
  }});
  const url = "https://api.bgm.tv/v0/search/subjects?limit="+SAMPLE_LIMIT+"&offset=0";
  const result = await requestJSON(url, request, 24000, body);
  if (!Array.isArray(result?.data) || result.data.length > SAMPLE_LIMIT ||
      !safeCount(result.total) || result.total < result.data.length ||
      (result.offset !== undefined && result.offset !== 0)) return null;
  const at = now(), records = new Map();
  for (const raw of result.data) {
    if (periodOf(raw?.date) !== key) continue;
    const row = publicRow(raw,at,raw.date.slice(0,7));
    if (row) records.set(row.id,row);
  }
  return records.size ? {key, at, items:[...records.values()], months:0, pages:0, source:"heat",
    seen:result.data.length, total:result.total, reason:"stopped"} : null;
}

async function fetchSeason(key, options = {}) {
  if (!validSeason(key)) throw failure("query");
  if (!options.quick) return readMonthPages(key,options);
  const {progress, active = () => true} = options;
  let timer, pending, sample, limited = false, done = false, hasRows = false;
  function preview() {
    if (pending || hasRows || done || !active()) return;
    pending = searchPreview(key,options).then(snapshot => {
      if (!snapshot || done || hasRows || !active()) return;
      sample = snapshot;
      progress?.({partial:snapshot,loading:[],seen:0,months:0,pages:0});
    }).catch(error => { limited = error?.code === "limited"; });
  }
  timer = setTimeout(preview,2500);
  try {
    const full = await readMonthPages(key,{...options,progress:report=>{
      if (report.partial?.items.length) {
        hasRows = true;
        // Preserve the user's target until its chronological page arrives.
        if (sample && options.target && sample.items.some(x=>x.id===options.target) &&
            !report.partial.items.some(x=>x.id===options.target)) {
          progress?.({...report,partial:sample});
          return;
        }
      }
      progress?.(report);
    }});
    clearTimeout(timer);
    if (full.reason && !full.items.length && ["timeout","service","network"].includes(full.reason)) {
      preview();
      await pending;
      if (!active()) throw failure("cancelled");
      if (limited) full.reason = "limited";
    }
    if (!full.items.length && full.reason && sample) return {...sample,reason:full.reason};
    return full;
  } finally {
    clearTimeout(timer);
    done = true;
  }
}

function cacheUsable(snap, now) {
  if (!snap || !validSeason(snap.key) || !validAt(snap.at, now) ||
      !safeCount(snap.seen) || snap.seen > MAX_ROWS || !safeCount(snap.total) || snap.seen > snap.total ||
      !safeCount(snap.months) || snap.months > 3 || !safeCount(snap.pages) || snap.pages > PAGE_BUDGET ||
      !Array.isArray(snap.items) || snap.items.length > snap.seen ||
      (snap.source !== undefined && (snap.source !== "heat" || !snap.reason || snap.months || snap.pages || snap.seen > SAMPLE_LIMIT)) ||
      !["","budget","network","limited","timeout","service","format","changed","stopped"].includes(snap.reason) ||
      (!snap.reason && (snap.months !== 3 || snap.seen !== snap.total || snap.pages < 3))) return null;
  const items = snap.items.map(row => readRow(row, now));
  if (items.some(row => !row || row.at !== snap.at || periodOf(row.date) !== snap.key) ||
      new Set(items.map(row => row.id)).size !== items.length) return null;
  const {key, at, seen, total, months, pages, reason} = snap;
  return {key, at, seen, total, months, pages, reason, items, ...(snap.source ? {source:snap.source} : {})};
}

const CACHE = "roxymi:rating-seasons:v1";
const LAST_SEASONS = 5;
function readJSON(storage, key) {
  try { return JSON.parse(storage?.getItem(key) || "null"); } catch (_) { return null; }
}
function writeJSON(storage, key, val) {
  try { storage.setItem(key, JSON.stringify(val)); return true; } catch (_) { return false; }
}

function readSeason(storage, key, now = Date.now()) {
  const history = readJSON(storage, CACHE);
  if (!Array.isArray(history)) return null;
  return cacheUsable(history.find(s => s?.key === key), now);
}

function rememberSeason(storage, snapshot, now = Date.now()) {
  const incoming = cacheUsable(snapshot, now);
  if (!incoming || (incoming.reason && !incoming.items.length)) return false;
  const old = readJSON(storage, CACHE);
  const history = Array.isArray(old)
    ? old.slice(0, LAST_SEASONS).map(x => cacheUsable(x, now)).filter(Boolean) : [];
  const previous = history.find(s => s.key === incoming.key);
  if (previous && (previous.at > incoming.at || (incoming.reason &&
      (!previous.reason || previous.items.length > incoming.items.length)))) return true;
  const next = [incoming, ...history.filter(s => s.key !== incoming.key)].slice(0, LAST_SEASONS);
  // Only discard our older snapshots when the device runs short of space.
  return writeJSON(storage, CACHE, next) || (next.length > 1 && writeJSON(storage, CACHE, [incoming]));
}

function isFresh(snapshot, now = Date.now()) {
  if (!snapshot || snapshot.reason || !validAt(snapshot.at, now)) return false;
  const historical = snapshot.key < currentSeason(new Date(now));
  return now - snapshot.at < (historical ? 24 : 6) * 3600000;
}

// The selection retains just the public row for an explicitly picked work.
// This preserves a cross-season selection independently of the five-season cache.
const shelfKey = vault => "roxymi:rating-picks:v1:" + String(vault || "local");
function readPicks(storage, vault, now = Date.now()) {
  const selected = new Map();
  const source = readJSON(storage, shelfKey(vault));
  if (Array.isArray(source)) {
    for (const raw of source.slice(0, MAX_SELECTIONS)) {
      const row = readRow(raw, now);
      if (row && (raw.pin === true || raw.pick === true)) {
        selected.set(row.id, {...row, pin:raw.pin === true, pick:raw.pick === true});
      }
    }
  }
  return selected;
}
function writePicks(storage, vault, selected, now = Date.now()) {
  if (selected.size > MAX_SELECTIONS) return false;
  const safe = [];
  for (const raw of selected.values()) {
    const row = readRow(raw, now);
    if (!row) return false;
    if (raw.pin || raw.pick) safe.push({...row, pin:!!raw.pin, pick:!!raw.pick});
  }
  return writeJSON(storage, shelfKey(vault), safe);
}
function updatePicks(selected, rows) {
  let changed = false;
  for (const row of rows) {
    const old = selected.get(row.id);
    if (old && row.at > old.at) {
      selected.set(row.id, {...row, pin:old.pin, pick:old.pick});
      changed = true;
    }
  }
  return changed;
}
function switchPick(selected, row, field) {
  if (field !== "pick" && field !== "pin") throw failure("choice");
  const old = selected.get(row.id);
  if (!old && selected.size >= MAX_SELECTIONS) return false;
  const next = old ? {...old} : {...row, pin:false, pick:false};
  next[field] = !next[field];
  if (!next.pin && !next.pick) selected.delete(row.id);
  else selected.set(row.id, next);
  return true;
}

const bands = [
  {label:"低于 5", range:"低于 5 分", hi:5},
  {label:"5 分段", range:"5.0 – 5.9 分", hi:6},
  {label:"6 分段", range:"6.0 – 6.9 分", hi:7},
  {label:"7 分段", range:"7.0 – 7.9 分", hi:8},
  {label:"8 分段", range:"8.0 – 8.9 分", hi:9},
  {label:"9–10", range:"9.0 – 10.0 分", hi:11}
];

// Ties use competition ranking at the displayed precision, e.g. 1, 1, 3.
// Votes order a tie visually only. Search, highlights and personal marks never change rank.
function rankRows(input, {minimum = DEFAULT_MIN, format = ""} = {}) {
  const rows = [];
  const bins = bands.map(b => ({...b, count:0}));
  const seen = new Set();
  let low = 0, missing = 0;
  for (const row of input) {
    if (seen.has(row.id) || (format && row.format !== format)) continue;
    seen.add(row.id);
    let reason = "";
    if (row.score === null || row.votes === null || !row.votes) {
      missing++;
      reason = row.votes === null ? "人数未知" : "暂无评分";
    } else if (row.votes < minimum) {
      low++;
      reason = "样本不足";
    }
    rows.push({...row, reason, rank:null, band:-1});
  }
  rows.sort((a, b) => Number(!!a.reason) - Number(!!b.reason) ||
    (b.score || 0) - (a.score || 0) || (b.votes || 0) - (a.votes || 0) || a.id - b.id);
  let previous = null;
  let eligible = 0;
  for (const row of rows) {
    if (row.reason) break;
    row.rank = row.score === previous?.score ? previous.rank : eligible + 1;
    row.band = bins.findIndex(bin => row.score < bin.hi);
    bins[row.band].count++;
    eligible++;
    previous = row;
  }
  // "Ahead" counts only strictly lower scores. A tie does not overtake another equal score.
  for (let i = eligible - 1; i >= 0; i--) {
    rows[i].ahead = rows[i + 1]?.rank === rows[i].rank ? rows[i + 1].ahead : eligible - i - 1;
  }
  const median = eligible ? (rows[Math.floor((eligible - 1) / 2)].score + rows[Math.floor(eligible / 2)].score) / 2 : null;
  return {rows, eligible, low, missing, median, bins};
}

const searchKey = s => String(s || "").normalize("NFKC").toLowerCase().replace(/\s+/g, "");
function visibleRows(rows, query = "", band = -1, onlyPins = false, picks = new Map()) {
  const term = searchKey(query);
  const inRange = row => band === -2 ? row.reason === "样本不足"
    : band === -3 ? !!row.reason && row.reason !== "样本不足" : band === -1 || row.band === band;
  return rows.filter(row => inRange(row) && (!onlyPins || picks.get(row.id)?.pin) &&
    (!term || searchKey(row.title).includes(term) || searchKey(row.alias).includes(term) || String(row.id) === term));
}
function subjectNumber(item) {
  const n = typeof item?.subjectId === "string" && /^\d+$/.test(item.subjectId)
    ? Number(item.subjectId) : item?.subjectId;
  return validID(n) ? n : null;
}
// Existing "new anime" shelf labels can place December in next January.
// Resolve a calendar quarter only from the actual air date, never from those labels.
function localTarget(item, year = new Date().getFullYear()) {
  const id = subjectNumber(item);
  if (!id) return null;
  const match = String(item.airDate || "").trim()
    .match(/^(\d{4})\s*(?:年|[-/.])\s*(\d{1,2})(?:(?:\s*月\s*(?:(\d{1,2})日?)?)|(?:[-/.](\d{1,2})))?(?=$|\s|[（(T])/);
  if (!match || Number(match[1]) > year + 1) return null;
  const key = periodOf(match[1] + "-" + two(match[2]) + "-" + two(match[3] || match[4] || "1"));
  return key ? {key,id} : null;
}
function indexLibrary(items) {
  const matches = new Map();
  const duplicates = new Set();
  for (const item of items) {
    const id = subjectNumber(item);
    if (!id || duplicates.has(id)) continue;
    if (matches.has(id)) { matches.delete(id); duplicates.add(id); continue; }
    matches.set(id, rating(item, "personalScore"));
  }
  return matches;
}

module.exports = {
  requestSubjects, requestTarget, compareOutside, currentSeason, periodOf, fetchSeason,
  readSeason, rememberSeason, isFresh, readPicks, writePicks, updatePicks, switchPick,
  rankRows, visibleRows, indexLibrary, localTarget, DEFAULT_MIN, MAX_SELECTIONS
};
