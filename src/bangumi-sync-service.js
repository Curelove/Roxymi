/**
 * Bangumi 个人令牌（PAT）可选双向同步与双栏校书对账服务（v0.9.11「校书与拾音之章」）
 * -------------------------------------------------------------------------
 * 设计原则：
 * 1. 无感兼容：未填写 PAT 时，原有纯用户 ID 只读导入与评分同步 100% 原样工作，零弹窗打扰。
 * 2. Bangumi v0 写接口严谨避坑：
 *    - 收藏写入先 PATCH /v0/users/-/collections/{subject_id}，若 404 自动改调 POST 建档收藏；
 *    - 章节进度先拉取 GET /v0/episodes?subject_id=...&type=0 获取内部 episode_id，再 PATCH .../episodes
 *      （前 N 话 type:2，撤回进度时将多出的后续话数设为 type:0）；
 *    - 小数分防抹平锁：本地 9.5 / 8.7 推送时四舍五入为整数提交；拉回对账时若开启护锁且
 *      Math.round(local) === remote || Math.floor(local) === remote，一律判定已对齐，绝不覆盖本地小数精度。
 * 3. 100% 保护本地笔记正文与观片手札：拉回本地时仅修改状态、集数、评分字段，绝不覆写 Markdown 正文。
 * 4. 跨端安全：严禁裸调 Node 内置模块，兼容桌面端与移动端。
 */

const { isMobileEnv, isStandaloneDesktop, openExternalUrlInSystemBrowser } = require("./platform-env.js");
const credentials = require("./bangumi-credentials.js");
const v07Core = require("./v07-core.js");
const v07Themes = require("./v07-themes.js");

let obsidianMod = null;
try {
  obsidianMod = require("obsidian");
} catch (_) {}

const BGM_API_BASE = "https://api.bgm.tv";
const BGM_USER_AGENT = "Curelove/Roxymi (https://github.com/Curelove/Roxymi)";
const BGM_TOKEN_GENERATE_URL = "https://next.bgm.tv/demo/access-token";
const BGM_TOKEN_REQUIRED_SCOPES = [
  {
    scope: "read:collection",
    label: "获取用户收藏",
    reason: "拉取你的云端追番清单（含私密收藏）与本地核对"
  },
  {
    scope: "write:collection",
    label: "修改用户收藏",
    reason: "把本地更新的观看状态、看到第几话、评分与可选短评写回 Bangumi"
  },
  {
    scope: "read:user",
    label: "获取账号设置",
    reason: "验证令牌归属并只读识别昵称与账号 ID（不修改账号设置）"
  }
];
const AUTO_PUSH_DEBOUNCE_MS = 2500;
const EPISODE_LIST_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_SHORT_COMMENT_LEN = 380;
const SYNC_MODAL_STYLE_ID = "bm11-bangumi-sync-modal-style";

const DEFAULT_BANGUMI_SYNC_SETTINGS = {
  accessToken: "",
  verifiedUser: null, // { id, username, nickname, avatar, verifiedAtMs }
  autoPushOnEdit: false,
  shortCommentPushMode: "manual", // "manual" | "latest_short"
  protectLocalDecimalScore: true,
  pendingQueue: [],
  lastSyncAtMs: 0
};

const LOCAL_TO_BGM_TYPE = {
  想看: 1,
  已看: 2,
  在看: 3,
  搁置: 4,
  抛弃: 5,
  已弃: 5
};

const BGM_TYPE_TO_LOCAL = {
  1: "想看",
  2: "已看",
  3: "在看",
  4: "搁置",
  5: "抛弃"
};

const _episodeListCache = new Map();

/* ==================== 本地 1.75px 单色线性 SVG 辅助图标 ==================== */

const EXTRA_SVG_PATHS = {
  shield: '<path d="M12 3.5 5 6.3v5.4c0 4.5 3 8.1 7 9.3 4-1.2 7-4.8 7-9.3V6.3z"/><path d="m9.2 12.2 2 2 3.8-4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  arrowUp: '<path d="M12 18.5V5.5M6.5 11 12 5.5 17.5 11"/>',
  arrowDown: '<path d="M12 5.5v13M6.5 13 12 18.5 17.5 13"/>',
  key: '<circle cx="8.2" cy="14.2" r="3.7"/><path d="m11 11.4 7.5-7.4M15.8 6.7l2.4 2.4M13.3 9.2l2 2"/>',
  eyeOff: '<path d="M3.5 3.5 20.5 20.5"/><path d="M10.6 5.7A9.4 9.4 0 0 1 12 5.5c5.5 0 9.5 6.5 9.5 6.5a16.5 16.5 0 0 1-3.1 3.7"/><path d="M6.4 8.2A16 16 0 0 0 2.5 12s4 6.5 9.5 6.5c1.3 0 2.6-.3 3.7-.8"/>',
  upload: '<path d="M12 15.5V4.5m0 0-4 4m4-4 4 4"/><path d="M4.5 17.5v1.2a1.8 1.8 0 0 0 1.8 1.8h11.4a1.8 1.8 0 0 0 1.8-1.8v-1.2"/>'
};

function syncIcon(name, size = 15, extraCls = "") {
  if (EXTRA_SVG_PATHS[name]) {
    const markup = `<svg class="bm7-ico ${extraCls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EXTRA_SVG_PATHS[name]}</svg>`;
    return v07Core.svgEl(markup);
  }
  return v07Core.icon(name, size, extraCls);
}

/* ==================== 设置校验与基础映射纯函数 ==================== */

function ensureBangumiSyncSettings(plugin) {
  if (!plugin || !plugin.settings || typeof plugin.settings !== "object") {
    return Object.assign({}, DEFAULT_BANGUMI_SYNC_SETTINGS, { pendingQueue: [] });
  }
  const raw =
    plugin.settings.bangumiSync && typeof plugin.settings.bangumiSync === "object"
      ? plugin.settings.bangumiSync
      : {};
  const verifiedRaw = raw.verifiedUser && typeof raw.verifiedUser === "object" ? raw.verifiedUser : null;
  const verifiedUser =
    verifiedRaw && (verifiedRaw.id || verifiedRaw.username)
      ? {
          id: Number(verifiedRaw.id) || 0,
          username: String(verifiedRaw.username || "").trim(),
          nickname: String(verifiedRaw.nickname || verifiedRaw.username || "").trim(),
          avatar: String(verifiedRaw.avatar || "").trim(),
          verifiedAtMs: Number(verifiedRaw.verifiedAtMs) || 0
        }
      : null;
  const pendingQueue = Array.isArray(raw.pendingQueue)
    ? raw.pendingQueue
        .filter((x) => x && /^\d+$/.test(String(x.subjectId || "").trim()))
        .map((x) => ({
          ownerId: accountId(x.ownerId),
          subjectId: String(x.subjectId).trim(),
          animeName: String(x.animeName || ""),
          animeState: String(x.animeState || ""),
          patch: x.patch && typeof x.patch === "object" ? Object.assign({}, x.patch) : {},
          queuedAtMs: Number(x.queuedAtMs) || Date.now(),
          lastError: String(x.lastError || ""),
          retryCount: Math.max(0, Number(x.retryCount) || 0)
        }))
    : [];

  const target =
    plugin.settings.bangumiSync &&
    typeof plugin.settings.bangumiSync === "object" &&
    !Array.isArray(plugin.settings.bangumiSync)
      ? plugin.settings.bangumiSync
      : (plugin.settings.bangumiSync = {});
  Object.assign(target, {
    accessToken: String(raw.accessToken || "").trim(),
    verifiedUser,
    autoPushOnEdit: raw.autoPushOnEdit === true,
    shortCommentPushMode: raw.shortCommentPushMode === "latest_short" ? "latest_short" : "manual",
    protectLocalDecimalScore: raw.protectLocalDecimalScore !== false,
    pendingQueue,
    lastSyncAtMs: Number(raw.lastSyncAtMs) || 0
  });
  return target;
}

// Queue ownership is a Bangumi numeric user ID, never a token or display name.
// A missing owner on older installations stays unassigned until manual review.
const verifiedSessions = new WeakMap();
const verifying = new WeakMap();
function accountId(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}
function agreesWithUser(plugin, user) {
  const expected = String(plugin?.settings?.bangumiUserId || "").trim();
  return !!accountId(user?.id) && (!expected || [String(user.id), user.username].includes(expected));
}
function ownerOf(plugin, cfg) {
  return cfg?.accessToken && agreesWithUser(plugin, cfg.verifiedUser) ? accountId(cfg.verifiedUser.id) : 0;
}
function hasConfiguredBangumiToken(plugin) {
  return !!ownerOf(plugin, plugin?.settings?.bangumiSync);
}
function activeConnection(plugin, cfg) {
  const {accessToken, verifiedUser} = cfg;
  const userId = plugin.settings?.bangumiUserId;
  return () => {
    const live = plugin.settings?.bangumiSync;
    return !plugin.unloaded && accessToken === live?.accessToken &&
      verifiedUser?.id === live?.verifiedUser?.id && verifiedUser?.username === live?.verifiedUser?.username &&
      userId === plugin.settings?.bangumiUserId;
  };
}
function queueSummary(plugin, cfg = ensureBangumiSyncSettings(plugin)) {
  const owner = ownerOf(plugin,cfg);
  const ready = cfg.pendingQueue.filter(q=>owner && q.ownerId===owner).length;
  const legacy = cfg.pendingQueue.filter(q=>!q.ownerId).length;
  const paused = cfg.pendingQueue.length-ready-legacy;
  return {ready, legacy, paused, message:[
    ready && ("当前账号有 "+ready+" 项可重试。"),
    legacy && ("有 "+legacy+" 项旧记录未标明账号，需手动核对。"),
    paused && ("另有 "+paused+" 项已暂停，连接原账号后可重试。")
  ].filter(Boolean).join("")};
}
async function disconnectBangumi(plugin) {
  const cfg = ensureBangumiSyncSettings(plugin);
  verifying.delete(plugin);
  verifiedSessions.delete(plugin);
  stopBangumiSyncService(plugin);
  if (credentials.active(plugin)) {
    const result=await credentials.change(plugin,"",null,()=>!plugin.unloaded);
    if(!result.ok)throw Error(result.error);
    return result;
  }
  cfg.accessToken = "";
  cfg.verifiedUser = null;
  cfg.autoPushOnEdit = false;
  await plugin.saveSettings?.();
}

// Older versions allowed replacing a token without validating its new owner.
// Recheck once per process and connection before its first write.
async function checkWriteIdentity(plugin, token, options) {
  const cfg = plugin?.settings?.bangumiSync;
  const id = ownerOf(plugin,cfg);
  if (!id || token !== cfg.accessToken || plugin.unloaded) return false;
  const cached = verifiedSessions.get(plugin);
  if (cached?.token === token && cached.id === id) return true;
  const unchanged = activeConnection(plugin,cfg);
  const me = await bgmApiRequest(plugin,"GET","/v0/me",{
    token, requestFn:options.requestFn, timeoutMs:options.timeoutMs
  });
  if (me.status===429 || me.status>=500) return me.status;
  if (!unchanged() || me.status !== 200 || accountId(me.json?.id)!==id || !agreesWithUser(plugin,me.json)) return false;
  verifiedSessions.set(plugin,{token,id});
  return true;
}

function getBangumiScoreSyncHint(plugin, item) {
  const cfg = ensureBangumiSyncSettings(plugin);
  const subjectId = String(item?.subjectId || "").trim();
  const hasSubjectId = /^\d+$/.test(subjectId);
  const hasToken = hasConfiguredBangumiToken(plugin);
  const autoPushOnEdit = Boolean(hasToken && cfg.autoPushOnEdit === true);

  if (!hasSubjectId) {
    return {
      hasSubjectId: false,
      hasToken,
      autoPushOnEdit: false,
      mode: "no_subject",
      shortHint: "仅保存至本地笔记（非 Bangumi 条目）",
      pushBtnTooltip: ""
    };
  }
  if (!hasToken) {
    return {
      hasSubjectId: true,
      hasToken: false,
      autoPushOnEdit: false,
      mode: "no_token",
      shortHint: "仅保存至本地笔记（配置 Bangumi 令牌后可写回）",
      pushBtnTooltip: ""
    };
  }
  if (autoPushOnEdit) {
    return {
      hasSubjectId: true,
      hasToken: true,
      autoPushOnEdit: true,
      mode: "auto",
      shortHint: "已开启自动写回 Bangumi（改分后自动同步）",
      pushBtnTooltip: "已开启自动写回 Bangumi；点击可立即全量推送当前观看状态、已看集数与个人评分"
    };
  }
  return {
    hasSubjectId: true,
    hasToken: true,
    autoPushOnEdit: false,
    mode: "manual",
    shortHint: "在评分面板点「推送评分」即可推至 Bangumi，可在同步设置切换自动写回",
    pushBtnTooltip: "当前未开启自动写回，修改评分或进度后点击此处推至 Bangumi（可在同步设置切换自动写回）"
  };
}

function localStateToBgmType(state) {
  const s = String(state || "").trim();
  return LOCAL_TO_BGM_TYPE[s] || 0;
}

function bgmTypeToLocalState(bgmType) {
  const n = Number(bgmType);
  return BGM_TYPE_TO_LOCAL[n] || "";
}

function toBangumiIntegerRate(localScore) {
  if (localScore === null || localScore === undefined || localScore === "" || localScore === "未评分") {
    return 0;
  }
  const n = Number(localScore);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(1, Math.min(10, Math.round(n)));
}

/**
 * 小数分防抹平锁：
 * 本地支持 0.1 精度（如 9.5、8.7），Bangumi 云端仅支持 1..10 整数。
 * 开启护锁且本地存在小数位时，若云端整数分等于 Math.round(local) 或 Math.floor(local)，
 * 一律判定为「已对齐（小数精度护锁）」，严禁将本地 9.5 覆盖成 10 或 9。
 */
function isScoreProtectedByDecimalLock(localScore, remoteIntRate, protectEnabled = true) {
  if (!protectEnabled) return false;
  if (localScore === null || localScore === undefined || localScore === "" || localScore === "未评分") {
    return false;
  }
  const local = Number(localScore);
  const remote = Number(remoteIntRate);
  if (!Number.isFinite(local) || local <= 0) return false;
  if (!Number.isFinite(remote) || remote <= 0) return false;
  const hasDecimal = Math.abs(local - Math.round(local)) > 1e-6;
  if (!hasDecimal) return false;
  return Math.round(local) === remote || Math.floor(local) === remote;
}

function extractLatestShortReviewText(item) {
  const reviews = Array.isArray(item?.reviews) ? item.reviews : [];
  if (reviews.length === 0) return "";
  const candidates = reviews.filter(r => r?.type === "short" && r.scopeType === "all" && !r.timestamp && !r.isPlaceholder)
    .sort((a,b) => String(b.date || "").localeCompare(String(a.date || "")));
  for (const review of candidates) {
    const text = String(review.text || "").trim();
    if (text && [...text].length <= MAX_SHORT_COMMENT_LEN) return text;
  }
  return "";
}

/* ==================== Bangumi v0 HTTP 封装（支持单测 Mock 注入） ==================== */

async function bgmApiRequest(plugin, method, apiPath, options = {}) {
  const cfg = ensureBangumiSyncSettings(plugin);
  const token = options.token !== undefined ? String(options.token || "").trim() : cfg.accessToken;
  const url = /^https?:\/\//i.test(apiPath) ? apiPath : `${BGM_API_BASE}${apiPath.startsWith("/") ? apiPath : `/${apiPath}`}`;
  if (!["GET","HEAD"].includes(String(method).toUpperCase())) {
    const same=activeConnection(plugin,cfg);
    const current=verifiedSessions.get(plugin);
    const verified=current?.token===token && current.id===ownerOf(plugin,cfg);
    if (new URL(url).origin !== BGM_API_BASE) return {status:403,text:"",json:null};
    const checked = verified || await checkWriteIdentity(plugin,token,options);
    if (checked!==true || token !== cfg.accessToken || !same() || !ownerOf(plugin,cfg) ||
        (options.allowWrite && !options.allowWrite())) {
      return { status:typeof checked==="number"?checked:401, text:"", json:null };
    }
  }
  // A successful account check also covers the final, synchronous short-comment
  // dispatch. Never add a network wait after its last cancellation check.
  function finish(status,text,json) {
    if (method==="GET" && url===BGM_API_BASE+"/v0/me" && status===200 &&
        token===cfg.accessToken && ownerOf(plugin,cfg) && ownerOf(plugin,cfg)===accountId(json?.id) &&
        agreesWithUser(plugin,json)) verifiedSessions.set(plugin,{token,id:accountId(json.id)});
    return {status,text,json};
  }
  const headers = Object.assign(
    {
      "User-Agent": BGM_USER_AGENT,
      Accept: "application/json"
    },
    options.headers || {}
  );
  if (token && new URL(url).origin === BGM_API_BASE) {
    headers.Authorization = `Bearer ${token}`;
  }
  let bodyStr;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    bodyStr = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
  }

  const reqPayload = {
    url,
    method: String(method || "GET").toUpperCase(),
    headers,
    ...(bodyStr !== undefined ? { body: bodyStr } : {}),
    throw: false
  };

  const reqFn =
    typeof options.requestFn === "function"
      ? options.requestFn
      : typeof plugin?._bgmSyncRequestFn === "function"
      ? plugin._bgmSyncRequestFn
      : obsidianMod && typeof obsidianMod.requestUrl === "function"
      ? obsidianMod.requestUrl
      : null;

  if (!reqFn) {
    if (typeof fetch === "function") {
      const resp = await fetch(url, {
        method: reqPayload.method,
        headers,
        body: bodyStr
      });
      const text = await resp.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch (_) {}
      return finish(resp.status,text,json);
    }
    throw new Error("当前环境缺少 HTTP 请求接口");
  }

  const timeoutMs = Math.max(3000, Number(options.timeoutMs) || 12000);
  let timer = null;
  try {
    const p = Promise.resolve(reqFn(reqPayload));
    const resp = await Promise.race([
      p,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Bangumi 接口响应超时")), timeoutMs);
      })
    ]);
    const status = Number(resp?.status) || 0;
    const text = typeof resp?.text === "string" ? resp.text : "";
    let json = null;
    try { json = resp?.json ?? null; } catch (_) { /* Obsidian parses empty 204 bodies lazily. */ }
    if (json === null && text) {
      try {
        json = JSON.parse(text);
      } catch (_) {}
    }
    return finish(status,text,json);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/* ==================== 令牌验证 / 收藏写入 / 章节进度推送 ==================== */

/**
 * 清洗用户粘贴进来的 Bangumi 个人令牌：
 * 自动剥离首尾/内部误复制的空白换行、引号（" / ' / `）以及前导 "Bearer " 前缀。
 */
function sanitizeBangumiTokenInput(raw) {
  let s = String(raw || "").trim();
  if (!s) return "";
  s = s.replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, "").trim();
  s = s.replace(/^(?:bearer\s+)+/i, "").trim();
  s = s.replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, "").trim();
  s = s.replace(/[\r\n\s]+/g, "");
  return s;
}

async function copyUrlToClipboard(text) {
  const clean = String(text || "").trim();
  if (!clean) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(clean);
      return true;
    }
  } catch (_) {}
  try {
    if (typeof document !== "undefined" && document.body) {
      const ta = document.createElement("textarea");
      ta.value = clean;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return Boolean(ok);
    }
  } catch (_) {}
  return false;
}

/**
 * 统一将 Bangumi 接口返回的 HTTP 401/403 翻译为精准、可操作的中文排障提示。
 */
function formatBangumiAuthError(status, actionKind = "write", respJson = null) {
  const code = Number(status) || 0;
  if (code === 401) {
    return "Bangumi 个人令牌无效或已过期（HTTP 401），请前往令牌页重新生成并粘贴新令牌。";
  }
  if (code === 403) {
    if (actionKind === "verify") {
      return "当前令牌缺少读取账号信息的权限（HTTP 403）。请重新生成令牌，并勾选「获取账号设置 read:user」「获取用户收藏 read:collection」「修改用户收藏 write:collection」。";
    }
    if (actionKind === "read_collections") {
      return "当前令牌缺少读取收藏清单的权限（HTTP 403）。请重新生成令牌，并勾选「获取用户收藏 read:collection」（同时建议勾选「修改用户收藏 write:collection」与「获取账号设置 read:user」）。";
    }
    return "当前令牌缺少修改收藏的写入权限（HTTP 403）。请重新生成令牌，并确认勾选「修改用户收藏 write:collection」（同时勾选「获取用户收藏 read:collection」与「获取账号设置 read:user」）。";
  }
  const serverDesc = String(respJson?.description || respJson?.title || "").trim();
  return serverDesc ? `Bangumi 接口返回异常（HTTP ${code || "网络错误"}：${serverDesc}）` : `Bangumi 接口请求失败（HTTP ${code || "网络错误"}）`;
}

async function verifyBangumiAccessToken(plugin, tokenOverride = undefined, opts = {}) {
  const cfg = ensureBangumiSyncSettings(plugin);
  const request = {};
  const unchanged = activeConnection(plugin,cfg);
  verifying.set(plugin,request);
  const rawToken = tokenOverride !== undefined ? tokenOverride : cfg.accessToken;
  const token = sanitizeBangumiTokenInput(rawToken);
  if (!token) {
    return { ok: false, status: 0, error: "请先粘贴 Bangumi 个人令牌（Access Token）。" };
  }
  try {
    const resp = await bgmApiRequest(plugin, "GET", "/v0/me", {
      token,
      requestFn: opts.requestFn,
      timeoutMs: opts.timeoutMs
    });
    if (verifying.get(plugin)!==request || !unchanged()) {
      return {ok:false,status:0,error:"账号设置已变化，请重新验证。"};
    }
    if (resp.status >= 200 && resp.status < 300 && accountId(resp.json?.id)) {
      const u = resp.json;
      const verifiedUser = {
        id: Number(u.id) || 0,
        username: String(u.username || u.id || "").trim(),
        nickname: String(u.nickname || u.username || "").trim(),
        avatar: String(u.avatar?.medium || u.avatar?.small || "").trim(),
        verifiedAtMs: Date.now()
      };
      if (!agreesWithUser(plugin,verifiedUser)) {
        return {ok:false,status:0,authFailure:true,error:"令牌与当前 Bangumi 用户 ID 不一致。要切换账号，请先在设置中修改用户 ID，再验证令牌。"};
      }
      if(credentials.active(plugin)){
        if(opts.checkOnly)return {ok:true,status:resp.status,user:verifiedUser};
        const switched=cfg.accessToken!==token;
        const result=await credentials.change(plugin,token,verifiedUser,
          ()=>verifying.get(plugin)===request && plugin.settings.bangumiSync===cfg && unchanged());
        if(!result.ok)return result;
        if(switched)stopBangumiSyncService(plugin);
        if(verifying.get(plugin)!==request || !hasConfiguredBangumiToken(plugin) ||
            plugin.settings.bangumiSync.accessToken!==token)
          return {ok:false,status:0,error:"账号设置已变化，请重新验证。"};
        verifiedSessions.set(plugin,{token,id:verifiedUser.id});
        return {ok:true,status:resp.status,user:verifiedUser,warning:result.warning};
      }
      // An embedded caller without a host can only keep a session credential.
      const old = {token:cfg.accessToken,user:cfg.verifiedUser,auto:cfg.autoPushOnEdit,id:plugin.settings.bangumiUserId};
      if (old.token && old.token!==token) stopBangumiSyncService(plugin);
      if (accountId(old.user?.id)!==verifiedUser.id) cfg.autoPushOnEdit=false;
      Object.defineProperty(cfg,"accessToken",{value:token,enumerable:false,writable:true,configurable:true});
      cfg.verifiedUser = verifiedUser;
      if (!plugin.settings.bangumiUserId) plugin.settings.bangumiUserId = String(verifiedUser.id);
      try {
        if (!opts.skipSave) await plugin.saveSettings?.();
      } catch (_) {
        if (verifying.get(plugin)===request && cfg.accessToken===token) {
          cfg.accessToken=old.token; cfg.verifiedUser=old.user; cfg.autoPushOnEdit=old.auto;
          plugin.settings.bangumiUserId=old.id;
        }
        return {ok:false,status:0,error:"账号信息保存失败，请重试。"};
      }
      if (verifying.get(plugin)!==request || cfg.accessToken!==token || ownerOf(plugin,cfg)!==verifiedUser.id) {
        return {ok:false,status:0,error:"账号设置已变化，请重新验证。"};
      }
      verifiedSessions.set(plugin,{token,id:verifiedUser.id});
      return { ok: true, status: resp.status, user: verifiedUser };
    }
    if (resp.status === 401 || resp.status === 403) {
      if (token===cfg.accessToken) {
        verifiedSessions.delete(plugin);
        stopBangumiSyncService(plugin);
        cfg.verifiedUser = null;
        if (!opts.skipSave && typeof plugin.saveSettings === "function") await plugin.saveSettings().catch(() => {});
      }
      return {
        ok: false,
        status: resp.status,
        authFailure: true,
        error: formatBangumiAuthError(resp.status, "verify", resp.json)
      };
    }
    return {
      ok: false,
      status: resp.status,
      retryable: resp.status === 429 || resp.status >= 500,
      error: `验证失败（HTTP ${resp.status || "网络错误"}）`
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      retryable: true,
      error: "无法验证令牌，请检查网络连接后重试。"
    };
  }
}

/**
 * 推送作品收藏状态、整数评分或短评至 Bangumi。
 * 先调 PATCH /v0/users/-/collections/{subject_id}；若返回 404（尚未收藏），自动改调 POST 完成建档收藏！
 */
async function pushSubjectCollectionToBangumi(plugin, item, patch = {}, opts = {}) {
  const cfg = ensureBangumiSyncSettings(plugin);
  const token = opts.token !== undefined ? String(opts.token || "").trim() : cfg.accessToken;
  if (!token) {
    return { ok: false, status: 0, error: "尚未配置 Bangumi 个人令牌" };
  }
  const subjectId = String(patch.subjectId || item?.subjectId || "").trim();
  if (!/^\d+$/.test(subjectId)) {
    return { ok: false, status: 0, error: "该作品缺少有效的 Bangumi 条目编号" };
  }

  const body = {};
  if (patch.state !== undefined) {
    const bgmType = localStateToBgmType(patch.state);
    if (bgmType > 0) body.type = bgmType;
  } else if (patch.type !== undefined && Number(patch.type) >= 1 && Number(patch.type) <= 5) {
    body.type = Number(patch.type);
  }

  if (patch.score !== undefined || patch.rate !== undefined) {
    const rawScore = patch.rate !== undefined ? patch.rate : patch.score;
    body.rate = toBangumiIntegerRate(rawScore);
  }

  if (patch.comment !== undefined) return {ok:false,error:"请在「大家在说」中核对作品后单独发布短评"};

  if (Object.keys(body).length === 0) {
    const fallbackType = localStateToBgmType(item?.state) || 3;
    body.type = fallbackType;
  }

  try {
    const patchResp = await bgmApiRequest(plugin, "PATCH", `/v0/users/-/collections/${subjectId}`, {
      token,
      body,
      allowWrite: opts.allowWrite, requestFn: opts.requestFn,
      timeoutMs: opts.timeoutMs
    });

    if (patchResp.status >= 200 && patchResp.status < 300) {
      return { ok: true, method: "PATCH", status: patchResp.status, subjectId, payload: body };
    }

    if (patchResp.status === 404) {
      if (body.rate === 0 && !body.type) return { ok:true, status:404, subjectId, unchanged:true };
      if (opts.scoreOnly && !body.type) return {ok:false,status:404,error:"请先在 Bangumi 收藏这部作品，再推送评分。"};
      const postBody = Object.assign(
        { type: body.type || localStateToBgmType(item?.state) || 3 },
        body
      );
      const postResp = await bgmApiRequest(plugin, "POST", `/v0/users/-/collections/${subjectId}`, {
        token,
        body: postBody,
        allowWrite: opts.allowWrite, requestFn: opts.requestFn,
        timeoutMs: opts.timeoutMs
      });
      if (postResp.status >= 200 && postResp.status < 300) {
        return {
          ok: true,
          method: "POST",
          createdVia404Fallback: true,
          status: postResp.status,
          subjectId,
          payload: postBody
        };
      }
      return {
        ok: false,
        method: "POST",
        status: postResp.status,
        authFailure: postResp.status === 401 || postResp.status === 403,
        retryable: postResp.status === 429 || postResp.status >= 500,
        error:
          postResp.status === 401 || postResp.status === 403
            ? formatBangumiAuthError(postResp.status, "write", postResp.json)
            : `自动建档收藏失败（HTTP ${postResp.status}）`
      };
    }

    return {
      ok: false,
      method: "PATCH",
      status: patchResp.status,
      authFailure: patchResp.status === 401 || patchResp.status === 403,
      retryable: patchResp.status === 429 || patchResp.status >= 500,
      error:
        patchResp.status === 401 || patchResp.status === 403
          ? formatBangumiAuthError(patchResp.status, "write", patchResp.json)
          : `更新云端收藏失败（HTTP ${patchResp.status}）`
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      retryable: true,
      error: `网络异常：${err?.message || "连接失败"}`
    };
  }
}

/**
 * 拉取正篇章节列表（type=0），缓存内部 episode_id 与集数序号映射
 */
async function fetchSubjectMainEpisodes(plugin, subjectId, opts = {}) {
  const sid = String(subjectId || "").trim();
  if (!/^\d+$/.test(sid)) return [];

  if (!opts.force && !opts.requestFn) {
    const cached = _episodeListCache.get(sid);
    if (cached && Date.now() - cached.fetchedAtMs < EPISODE_LIST_CACHE_TTL_MS) {
      return cached.episodes;
    }
  }

  const all = [];
  let offset = 0;
  const limit = 100;
  let guard = 0;
  while (guard < 6) {
    guard += 1;
    const resp = await bgmApiRequest(
      plugin,
      "GET",
      `/v0/episodes?subject_id=${encodeURIComponent(sid)}&type=0&limit=${limit}&offset=${offset}`,
      {
        token: opts.token,
        allowWrite: opts.allowWrite, requestFn: opts.requestFn,
        timeoutMs: opts.timeoutMs
      }
    );
    if (!resp || resp.status < 200 || resp.status >= 300 || !resp.json) {
      break;
    }
    const batch = Array.isArray(resp.json.data) ? resp.json.data : [];
    for (const ep of batch) {
      if (!ep || !Number.isFinite(Number(ep.id))) continue;
      all.push({
        id: Number(ep.id),
        ep: Number.isFinite(Number(ep.ep)) ? Number(ep.ep) : 0,
        sort: Number.isFinite(Number(ep.sort)) ? Number(ep.sort) : 0,
        name: String(ep.name || ""),
        nameCn: String(ep.name_cn || "")
      });
    }
    const total = Number(resp.json.total) || all.length;
    offset += batch.length;
    if (batch.length < limit || offset >= total) break;
  }

  all.sort((a, b) => {
    const ka = a.ep > 0 ? a.ep : a.sort;
    const kb = b.ep > 0 ? b.ep : b.sort;
    if (ka !== kb) return ka - kb;
    return a.id - b.id;
  });

  if (!opts.requestFn && all.length > 0) {
    _episodeListCache.set(sid, { episodes: all, fetchedAtMs: Date.now() });
  }
  return all;
}

/**
 * 纯函数：根据 Bangumi 内部章节列表、目标已看集数与云端原进度构造 PATCH 计划
 * - 前 N 话 internal episode_id 设为 type: 2（看过）
 * - 若云端原进度 > N（撤回进度），将第 N+1..prevRemote 话的 episode_id 设为 type: 0（未看）
 */
function buildEpisodePatchPlan(episodes, targetWatchedCount, previousRemoteEpStatus = 0, opts = {}) {
  const list = Array.isArray(episodes)
    ? episodes
        .filter((e) => e && Number.isFinite(Number(e.id)))
        .slice()
        .sort((a, b) => {
          const ka = Number(a.ep) > 0 ? Number(a.ep) : Number(a.sort) || 0;
          const kb = Number(b.ep) > 0 ? Number(b.ep) : Number(b.sort) || 0;
          return ka !== kb ? ka - kb : Number(a.id) - Number(b.id);
        })
    : [];

  const targetN = Math.max(0, Math.min(list.length, parseInt(targetWatchedCount, 10) || 0));
  const prevN = Math.max(0, Math.min(list.length, parseInt(previousRemoteEpStatus, 10) || 0));

  const watchedIds = list.slice(0, targetN).map((e) => Number(e.id));
  let unwatchedIds = [];
  if (prevN > targetN) {
    unwatchedIds = list.slice(targetN, prevN).map((e) => Number(e.id));
  } else if (opts.forceResetRemaining && targetN < list.length) {
    unwatchedIds = list.slice(targetN).map((e) => Number(e.id));
  }

  return {
    watchedIds,
    unwatchedIds,
    targetCount: targetN,
    totalMainEpisodes: list.length
  };
}

/**
 * 章节进度精准推送：
 * 1. 拉取正篇章节表获得内部 episode_id；
 * 2. PATCH /v0/users/-/collections/{subject_id}/episodes（若 404 则先 POST 收藏再重试 PATCH）；
 * 3. 若用户撤回了进度（previousRemoteEpStatus > watchedEpisodes），将多出的后续话数设为 type: 0。
 */
async function pushEpisodeProgressToBangumi(plugin, item, watchedEpisodes, opts = {}) {
  const cfg = ensureBangumiSyncSettings(plugin);
  const token = opts.token !== undefined ? String(opts.token || "").trim() : cfg.accessToken;
  if (!token) {
    return { ok: false, status: 0, error: "尚未配置 Bangumi 个人令牌" };
  }
  const subjectId = String(opts.subjectId || item?.subjectId || "").trim();
  if (!/^\d+$/.test(subjectId)) {
    return { ok: false, status: 0, error: "该作品缺少有效的 Bangumi 条目编号" };
  }

  const targetEp = Math.max(0, parseInt(watchedEpisodes, 10) || 0);
  const episodes = Array.isArray(opts.episodesOverride)
    ? opts.episodesOverride
    : await fetchSubjectMainEpisodes(plugin, subjectId, {
        token,
        allowWrite: opts.allowWrite, requestFn: opts.requestFn,
        timeoutMs: opts.timeoutMs
      });

  if (episodes.length === 0) {
    return { ok: false, status: 0, error: "未获取到该番剧的 Bangumi 正篇章节列表" };
  }

  const plan = buildEpisodePatchPlan(
    episodes,
    targetEp,
    opts.previousRemoteEpStatus || 0,
    { forceResetRemaining: Boolean(opts.forceResetRemaining) }
  );

  const sendEpPatch = async (episodeIds, epType) => {
    const resp = await bgmApiRequest(plugin, "PATCH", `/v0/users/-/collections/${subjectId}/episodes`, {
      token,
      body: { episode_id: episodeIds, type: epType },
      allowWrite: opts.allowWrite, requestFn: opts.requestFn,
      timeoutMs: opts.timeoutMs
    });
    if (resp.status === 404) {
      // 尚未收藏该番：先 POST 建档收藏，再重试章节进度 PATCH
      const createRes = await bgmApiRequest(plugin, "POST", `/v0/users/-/collections/${subjectId}`, {
        token,
        body: {
          type: localStateToBgmType(item?.state) || (targetEp > 0 ? 3 : 1)
        },
        allowWrite: opts.allowWrite, requestFn: opts.requestFn,
        timeoutMs: opts.timeoutMs
      });
      if (createRes.status < 200 || createRes.status >= 300) {
        return {
          ok: false,
          status: createRes.status,
          authFailure: createRes.status === 401 || createRes.status === 403,
          retryable: createRes.status === 429 || createRes.status >= 500,
          error:
            createRes.status === 401 || createRes.status === 403
              ? formatBangumiAuthError(createRes.status, "write", createRes.json)
              : `自动建档收藏失败（HTTP ${createRes.status}）`
        };
      }
      const retryResp = await bgmApiRequest(plugin, "PATCH", `/v0/users/-/collections/${subjectId}/episodes`, {
        token,
        body: { episode_id: episodeIds, type: epType },
        allowWrite: opts.allowWrite, requestFn: opts.requestFn,
        timeoutMs: opts.timeoutMs
      });
      return {
        ok: retryResp.status >= 200 && retryResp.status < 300,
        status: retryResp.status,
        authFailure: retryResp.status === 401 || retryResp.status === 403,
        createdVia404Fallback: true,
        retryable: retryResp.status === 429 || retryResp.status >= 500,
        error:
          retryResp.status >= 200 && retryResp.status < 300
            ? ""
            : retryResp.status === 401 || retryResp.status === 403
            ? formatBangumiAuthError(retryResp.status, "write", retryResp.json)
            : `推送章节失败（HTTP ${retryResp.status}）`
      };
    }
    return {
      ok: resp.status >= 200 && resp.status < 300,
      status: resp.status,
      authFailure: resp.status === 401 || resp.status === 403,
      createdVia404Fallback: false,
      retryable: resp.status === 429 || resp.status >= 500,
      error:
        resp.status >= 200 && resp.status < 300
          ? ""
          : resp.status === 401 || resp.status === 403
          ? formatBangumiAuthError(resp.status, "write", resp.json)
          : `推送章节失败（HTTP ${resp.status}）`
    };
  };

  let createdVia404Fallback = false;
  if (plan.watchedIds.length > 0) {
    const r1 = await sendEpPatch(plan.watchedIds, 2);
    if (!r1.ok) return r1;
    if (r1.createdVia404Fallback) createdVia404Fallback = true;
  }
  if (plan.unwatchedIds.length > 0) {
    const r2 = await sendEpPatch(plan.unwatchedIds, 0);
    if (!r2.ok) return r2;
    if (r2.createdVia404Fallback) createdVia404Fallback = true;
  }

  return {
    ok: true,
    subjectId,
    watchedIds: plan.watchedIds,
    unwatchedIds: plan.unwatchedIds,
    createdVia404Fallback
  };
}

/**
 * 综合推送单部动画（状态/评分 + 章节进度，短评独立确认）
 */
async function pushFullAnimeStateToBangumi(plugin, item, patch = {}, opts = {}) {
  // Freeze one token for both collection and episode operations.
  opts = {...opts, token: opts.token ?? ensureBangumiSyncSettings(plugin).accessToken};
  const needsColPatch =
    patch.state !== undefined || patch.score !== undefined || patch.rate !== undefined || patch.comment !== undefined;
  let colRes = null;
  if (needsColPatch) {
    colRes = await pushSubjectCollectionToBangumi(plugin, item, patch, opts);
    if (!colRes.ok) return colRes;
  }

  let epRes = null;
  if (patch.watchedEpisodes !== undefined) {
    epRes = await pushEpisodeProgressToBangumi(plugin, item, patch.watchedEpisodes, {
      token: opts.token,
      allowWrite: opts.allowWrite, requestFn: opts.requestFn,
      timeoutMs: opts.timeoutMs,
      previousRemoteEpStatus: opts.previousRemoteEpStatus ?? patch.previousRemoteEpStatus ?? 0,
      forceResetRemaining: Boolean(opts.forceResetRemaining || patch.forceResetRemaining),
      episodesOverride: opts.episodesOverride
    });
    if (!epRes.ok) return epRes;
  }

  return {
    ok: true,
    collectionResult: colRes,
    episodeResult: epRes
  };
}

/* ==================== 2.5 秒防抖后台推送队列与断网重试 ==================== */

function enqueueBangumiAutoPush(plugin, item, patch = {}) {
  if (!plugin || !item || item.isSamplePreviewItem) return false;
  const cfg = ensureBangumiSyncSettings(plugin);
  if (!hasConfiguredBangumiToken(plugin) || !cfg.autoPushOnEdit) return false;
  const subjectId = String(item.subjectId || "").trim();
  if (!/^\d+$/.test(subjectId)) return false;

  const cleanPatch = {};
  if (patch.state !== undefined) cleanPatch.state = patch.state;
  if (patch.watchedEpisodes !== undefined) {
    cleanPatch.watchedEpisodes = Math.max(0, parseInt(patch.watchedEpisodes, 10) || 0);
    if (patch.previousWatchedEpisodes !== undefined && Number(patch.previousWatchedEpisodes) > cleanPatch.watchedEpisodes) {
      cleanPatch.previousRemoteEpStatus = Number(patch.previousWatchedEpisodes);
    }
  }
  if (patch.score !== undefined) cleanPatch.score = patch.score;
  if (Object.keys(cleanPatch).length === 0) return false;

  const ownerId=ownerOf(plugin,cfg);
  if(!ownerId)return false;
  const idx = cfg.pendingQueue.findIndex((q) => q.ownerId===ownerId && q.subjectId === subjectId);
  if (idx >= 0) {
    cfg.pendingQueue[idx].patch = Object.assign({}, cfg.pendingQueue[idx].patch, cleanPatch);
    cfg.pendingQueue[idx].animeName = item.name || cfg.pendingQueue[idx].animeName;
    if (item.state) cfg.pendingQueue[idx].animeState = String(item.state);
    cfg.pendingQueue[idx].queuedAtMs = Date.now();
  } else {
    cfg.pendingQueue.push({
      ownerId,
      subjectId,
      animeName: String(item.name || ""),
      animeState: String(item.state || ""),
      patch: cleanPatch,
      queuedAtMs: Date.now(),
      lastError: "",
      retryCount: 0
    });
  }
  if (typeof plugin.saveSettings === "function") {
    plugin.saveSettings().catch(() => {});
  }

  if (plugin._bmSyncFlushTimer) {
    clearTimeout(plugin._bmSyncFlushTimer);
  }
  plugin._bmSyncFlushTimer = setTimeout(() => {
    plugin._bmSyncFlushTimer = null;
    if (!plugin.unloaded && cfg.autoPushOnEdit && ownerOf(plugin,plugin.settings.bangumiSync)===ownerId) {
      flushBangumiPendingQueue(plugin, { automatic:true, silentNotice: true }).catch(() => {});
    }
  }, AUTO_PUSH_DEBOUNCE_MS);
  return true;
}

async function flushBangumiPendingQueue(plugin, opts = {}) {
  if (!plugin || plugin._bmSyncFlushing) {
    return { pushed: 0, failed: 0, remaining: 0 };
  }
  const cfg = ensureBangumiSyncSettings(plugin);
  const owner = ownerOf(plugin,cfg);
  const same = activeConnection(plugin,cfg);
  const allowed = () => same() && owner && (!opts.automatic || cfg.autoPushOnEdit);
  const snapshot = cfg.pendingQueue.filter(q=>owner && q.ownerId===owner);
  const NoticeClass = globalThis.__BangumiManagerNotice || obsidianMod?.Notice;
  if (!allowed() || !snapshot.length) {
    if (!opts.silentNotice && NoticeClass && cfg.pendingQueue.length) new NoticeClass(queueSummary(plugin,cfg).message);
    return { pushed:0, failed:0, remaining:cfg.pendingQueue.length };
  }

  plugin._bmSyncFlushing = true;
  let pushed = 0, failed = 0;
  const token=cfg.accessToken;
  try {
    for (const job of snapshot) {
      if (!allowed()) break;
      // Whitelist sync fields. Comments must always use a separate confirmation.
      const safePatch = {};
      for (const field of ["state","score","rate","watchedEpisodes","previousRemoteEpStatus"]) {
        if (job.patch[field]!==undefined) safePatch[field] = job.patch[field];
      }
      if (!Object.keys(safePatch).some(f=>f!=="previousRemoteEpStatus")) continue;
      const current = q=>q.ownerId===owner && q.subjectId===job.subjectId &&
        q.queuedAtMs===job.queuedAtMs && JSON.stringify(q.patch)===JSON.stringify(job.patch);
      if (!cfg.pendingQueue.some(current)) continue;
      const res = await pushFullAnimeStateToBangumi(
        plugin, { subjectId:job.subjectId, name:job.animeName, state:safePatch.state || job.animeState || "" },
        safePatch, { token, requestFn:opts.requestFn, timeoutMs:opts.timeoutMs, allowWrite:allowed }
      );
      if (!same()) break;
      const index=cfg.pendingQueue.findIndex(current);
      if (res?.ok) {
        pushed += 1;
        if (index>=0) cfg.pendingQueue.splice(index,1);
      } else {
        failed += 1;
        if (index>=0) cfg.pendingQueue[index]={...job,lastError:"推送失败",retryCount:job.retryCount+1};
        if ([401,403,429].includes(res?.status)) break;
      }
      if (!opts.requestFn && snapshot.length>1) await new Promise(resolve=>setTimeout(resolve,220));
    }
    if (same()) {
      if (pushed) cfg.lastSyncAtMs = Date.now();
      if (typeof plugin.saveSettings==="function") await plugin.saveSettings().catch(()=>{});
    }
    if (!opts.silentNotice && NoticeClass) {
      new NoticeClass("已推送 "+pushed+" 项。"+queueSummary(plugin).message,4000);
    }
    return {pushed, failed, remaining:cfg.pendingQueue.length};
  } finally {
    plugin._bmSyncFlushing = false;
  }
}

function stopBangumiSyncService(plugin) {
  if (!plugin) return;
  if (plugin._bmSyncFlushTimer) {
    clearTimeout(plugin._bmSyncFlushTimer);
    plugin._bmSyncFlushTimer = null;
  }
}

/* ==================== 云端片单拉取与双栏校书对账差异引擎 ==================== */

async function fetchBangumiUserCollections(plugin, opts = {}) {
  const cfg = ensureBangumiSyncSettings(plugin);
  let userIdent = String(
    opts.userIdent ||
      cfg.verifiedUser?.username ||
      cfg.verifiedUser?.id ||
      plugin?.settings?.bangumiUserId ||
      ""
  ).trim();

  if (!userIdent && cfg.accessToken) {
    const vRes = await verifyBangumiAccessToken(plugin, cfg.accessToken, {
      checkOnly:true,
      requestFn: opts.requestFn,
      timeoutMs: opts.timeoutMs
    });
    if (vRes.ok && vRes.user) {
      userIdent = String(vRes.user.username || vRes.user.id || "").trim();
    }
  }
  if (!userIdent) {
    throw new Error("请先填写 Bangumi 用户 ID 或验证个人令牌后再拉取云端书目。");
  }

  const same = activeConnection(plugin,cfg);
  if (cfg.accessToken && !ownerOf(plugin,cfg)) throw new Error("请先核对 Bangumi 用户 ID 与个人令牌，或移除令牌后只读核对。");
  const out = [], ids=new Set();
  let total = null;
  let offset = 0;
  const limit = 50;
  let guard = 0;
  const maxPages = Math.max(1, Math.min(400, Number(opts.maxPages) || 400));
  const incomplete=()=>new Error("云端收藏未读取完整，已暂停核对。请重新读取。");

  while (guard < maxPages) {
    guard += 1;
    const resp = await bgmApiRequest(
      plugin,
      "GET",
      `/v0/users/${encodeURIComponent(userIdent)}/collections?subject_type=2&limit=${limit}&offset=${offset}`,
      {
        requestFn: opts.requestFn,
        timeoutMs: opts.timeoutMs || 14000
      }
    );
    if (!same()) throw new Error("核对期间账号信息已变化，请重新读取。");
    if (!resp || resp.status < 200 || resp.status >= 300 || !resp.json) {
      if (resp && (resp.status === 401 || resp.status === 403)) {
        const authErr = new Error(formatBangumiAuthError(resp.status, "read_collections", resp.json));
        authErr.status = resp.status;
        authErr.authFailure = true;
        throw authErr;
      }
      throw new Error("未能读完云端收藏，第 "+guard+" 页读取失败。请重新核对。");
    }
    const batch=resp.json.data;
    if (!Array.isArray(batch)) throw incomplete();
    const count=resp.json.total;
    if (count!=null) {
      const n=Number(count);
      if (!Number.isSafeInteger(n) || n<0 || (total!==null && total!==n)) throw incomplete();
      total=n;
    }
    for (const row of batch) {
      if (!accountId(row?.subject_id) || ids.has(String(row.subject_id))) throw incomplete();
      ids.add(String(row.subject_id));
      const sub = row.subject && typeof row.subject === "object" ? row.subject : {};
      out.push({
        subjectId: String(row.subject_id),
        name: String(sub.name_cn || sub.name || `Subject ${row.subject_id}`).trim(),
        japaneseName: String(sub.name || "").trim(),
        cover: String(sub.images?.medium || sub.images?.common || sub.images?.small || "").trim(),
        bgmType: Number(row.type) || 0,
        remoteState: bgmTypeToLocalState(row.type) || "在看",
        epStatus: Math.max(0, Number(row.ep_status) || 0),
        totalEpisodes: Number(sub.eps) || 0,
        rate: Number(row.rate) || 0,
        comment: String(row.comment || "").trim(),
        updatedAt: String(row.updated_at || "").trim(),
        isPrivate: Boolean(row.private)
      });
    }
    offset += batch.length;
    if (total===null ? batch.length<limit : offset===total) return out;
    if (!batch.length || (total!==null && offset>total)) throw incomplete();
  }
  throw incomplete();
}

/**
 * 纯函数：生成双栏校书对账清单
 * - 自动识别进度/状态差、评分差（尊重小数精度护锁）、仅本地、仅云端与已对齐项
 */
function buildBangumiReconcileEntries(localItems = [], remoteCollections = [], opts = {}) {
  const protectDecimal = opts.protectLocalDecimalScore !== false;
  const localBySid = new Map();
  for (const it of Array.isArray(localItems) ? localItems : []) {
    if (!it || it.isSamplePreviewItem) continue;
    const sid = String(it.subjectId || "").trim();
    if (!/^\d+$/.test(sid)) continue;
    if (!localBySid.has(sid)) localBySid.set(sid, it);
  }

  const remoteBySid = new Map();
  for (const r of Array.isArray(remoteCollections) ? remoteCollections : []) {
    if (!r) continue;
    const sid = String(r.subjectId || r.subject_id || "").trim();
    if (!/^\d+$/.test(sid)) continue;
    if (!remoteBySid.has(sid)) {
      remoteBySid.set(sid, {
        subjectId: sid,
        name: String(r.name || r.subject?.name_cn || r.subject?.name || `Subject ${sid}`).trim(),
        japaneseName: String(r.japaneseName || r.subject?.name || "").trim(),
        cover: String(r.cover || r.subject?.images?.medium || "").trim(),
        bgmType: Number(r.bgmType || r.type) || 0,
        remoteState: String(r.remoteState || bgmTypeToLocalState(r.bgmType || r.type) || "").trim(),
        epStatus: Math.max(0, Number(r.epStatus ?? r.ep_status) || 0),
        totalEpisodes: Number(r.totalEpisodes ?? r.subject?.eps) || 0,
        rate: Number(r.rate) || 0,
        comment: String(r.comment || "").trim(),
        updatedAt: String(r.updatedAt || r.updated_at || "").trim(),
        isPrivate: Boolean(r.isPrivate ?? r.private)
      });
    }
  }

  const allSids = Array.from(new Set([...localBySid.keys(), ...remoteBySid.keys()]));
  const entries = [];

  for (const sid of allSids) {
    const local = localBySid.get(sid) || null;
    const remote = remoteBySid.get(sid) || null;

    if (local && !remote) {
      const localScore = Number.isFinite(Number(local.personalScore)) && Number(local.personalScore) > 0
        ? Number(local.personalScore)
        : null;
      entries.push({
        subjectId: sid,
        title: String(local.name || `Subject ${sid}`),
        localItem: local,
        remoteItem: null,
        presence: "local_only",
        stateDiff: true,
        epDiff: (Number(local.watchedEpisodes) || 0) > 0,
        scoreDiff: localScore !== null,
        scoreDecimalLocked: false,
        scoreLockLabel: "",
        hasDiff: true,
        localAhead: true,
        categories: ["all_diff", "only_one"],
        localReviewCount: Array.isArray(local.reviews) ? local.reviews.length : 0,
        localShortComment: extractLatestShortReviewText(local)
      });
      continue;
    }

    if (!local && remote) {
      entries.push({
        subjectId: sid,
        title: String(remote.name || `Subject ${sid}`),
        localItem: null,
        remoteItem: remote,
        presence: "remote_only",
        stateDiff: true,
        epDiff: remote.epStatus > 0,
        scoreDiff: remote.rate > 0,
        scoreDecimalLocked: false,
        scoreLockLabel: "",
        hasDiff: true,
        localAhead: false,
        categories: ["all_diff", "only_one"],
        localReviewCount: 0,
        localShortComment: ""
      });
      continue;
    }

    // 两端皆有
    const localState = String(local.state || "").trim();
    const remoteState = String(remote.remoteState || "").trim();
    const normState = (s) => (s === "已弃" ? "抛弃" : s);
    const stateDiff = Boolean(normState(localState) && normState(remoteState) && normState(localState) !== normState(remoteState));

    const localEp = Math.max(0, Number(local.watchedEpisodes) || 0);
    const remoteEp = Math.max(0, Number(remote.epStatus) || 0);
    const epDiff = localEp !== remoteEp;

    const rawLocalScore =
      local.personalScore !== null && local.personalScore !== undefined && local.personalScore !== ""
        ? Number(local.personalScore)
        : null;
    const localScore = Number.isFinite(rawLocalScore) && rawLocalScore > 0 ? rawLocalScore : null;
    const remoteRate = Number.isFinite(Number(remote.rate)) && Number(remote.rate) > 0 ? Number(remote.rate) : null;

    const scoreDecimalLocked =
      localScore !== null &&
      remoteRate !== null &&
      isScoreProtectedByDecimalLock(localScore, remoteRate, protectDecimal);

    let scoreDiff = false;
    if (!scoreDecimalLocked) {
      if (localScore === null && remoteRate === null) {
        scoreDiff = false;
      } else if (localScore === null || remoteRate === null) {
        scoreDiff = true;
      } else {
        scoreDiff = Math.abs(localScore - remoteRate) > 1e-6;
      }
    }

    const hasDiff = stateDiff || epDiff || scoreDiff;
    const categories = [];
    if (hasDiff) categories.push("all_diff");
    if (stateDiff || epDiff) categories.push("progress_state");
    if (scoreDiff) categories.push("score");
    if (!hasDiff) categories.push("aligned");

    // 判定“本地领先”：本地集数更高、或本地已看完云端未看完、或本地有分云端无分
    const stateRank = { 想看: 1, 搁置: 2, 抛弃: 2, 在看: 3, 已看: 4 };
    const localAhead = Boolean(
      hasDiff &&
        (localEp > remoteEp ||
          (localEp === remoteEp && (stateRank[localState] || 0) > (stateRank[remoteState] || 0)) ||
          (localEp >= remoteEp && localScore !== null && remoteRate === null))
    );

    entries.push({
      subjectId: sid,
      title: String(local.name || remote.name || `Subject ${sid}`),
      localItem: local,
      remoteItem: remote,
      presence: "both",
      stateDiff,
      epDiff,
      scoreDiff,
      scoreDecimalLocked,
      scoreLockLabel: scoreDecimalLocked ? `小数精度护锁 ${localScore} ≈ ${remoteRate}` : "",
      hasDiff,
      localAhead,
      categories,
      localReviewCount: Array.isArray(local.reviews) ? local.reviews.length : 0,
      localShortComment: extractLatestShortReviewText(local)
    });
  }

  // 排序：有差异且本地领先在前 -> 其他差异 -> 小数护锁已对齐 -> 普通已对齐
  const rankEntry = (e) => {
    if (e.hasDiff && e.presence === "both" && e.localAhead) return 0;
    if (e.hasDiff && e.presence === "both") return 1;
    if (e.presence === "local_only") return 2;
    if (e.presence === "remote_only") return 3;
    if (e.scoreDecimalLocked) return 4;
    return 5;
  };
  entries.sort((a, b) => {
    const r = rankEntry(a) - rankEntry(b);
    if (r !== 0) return r;
    return String(a.title).localeCompare(String(b.title), "zh-Hans-CN");
  });

  const stats = {
    total: entries.length,
    diffCount: entries.filter((e) => e.hasDiff).length,
    progressStateCount: entries.filter((e) => e.categories.includes("progress_state")).length,
    scoreDiffCount: entries.filter((e) => e.categories.includes("score")).length,
    onlyOneCount: entries.filter((e) => e.categories.includes("only_one")).length,
    decimalLockedCount: entries.filter((e) => e.scoreDecimalLocked).length,
    alignedCount: entries.filter((e) => !e.hasDiff).length
  };

  return { entries, stats };
}

/**
 * 将云端状态/集数/评分安全拉回本地笔记：
 * 100% 保护 Markdown 正文、观片手札以及本地小数分护锁！
 */
async function applyRemoteEntryToLocal(plugin, entry, opts = {}) {
  if (!plugin || !entry || !entry.remoteItem) {
    return { ok: false, error: "缺少云端条目数据" };
  }
  const cfg = ensureBangumiSyncSettings(plugin);
  const remote = entry.remoteItem;

  if (entry.localItem) {
    const local = entry.localItem;
    const updates = { _skipAutoPush: true };
    if (remote.remoteState && remote.remoteState !== local.state) {
      updates.state = remote.remoteState;
    }
    if (Number.isFinite(Number(remote.epStatus)) && Number(remote.epStatus) !== (Number(local.watchedEpisodes) || 0)) {
      updates.watchedEpisodes = Number(remote.epStatus);
    }
    if (remote.rate > 0) {
      const locked = isScoreProtectedByDecimalLock(
        local.personalScore,
        remote.rate,
        cfg.protectLocalDecimalScore
      );
      if (!locked && Number(local.personalScore) !== Number(remote.rate)) {
        updates.score = Number(remote.rate);
      }
    }
    if (Object.keys(updates).length <= 1) {
      return { ok: true, unchanged: true };
    }
    if (typeof plugin.quickUpdateAnimeNote === "function") {
      const ok = await plugin.quickUpdateAnimeNote(local, updates);
      return { ok: Boolean(ok), updatedFields: Object.keys(updates).filter((k) => k !== "_skipAutoPush") };
    }
    if (updates.state !== undefined) local.state = updates.state;
    if (updates.watchedEpisodes !== undefined) local.watchedEpisodes = updates.watchedEpisodes;
    if (updates.score !== undefined) local.personalScore = updates.score;
    return { ok: true, updatedFields: Object.keys(updates).filter((k) => k !== "_skipAutoPush") };
  }

  // 仅云端存在：按安全创建流程建档到本地笔记库
  try {
    const bangumiApi = require("./bangumi-api.js");
    const noteManager = require("./note-manager.js");
    const info = await bangumiApi.getAnimeDetail(`https://bgm.tv/subject/${remote.subjectId}`);
    if (!info) return { ok: false, error: "无法获取 Bangumi 作品详情" };
    const seasonInfo = noteManager.getSeasonInfo(info.date || "");
    info.state = remote.remoteState || "想看";
    info.recordDate = new Date().toISOString().slice(0, 10);
    info.year = seasonInfo.year;
    info.season = seasonInfo.season;
    if (remote.rate > 0) {
      info.personalScore = String(remote.rate);
    }
    info.cover = await noteManager.saveCoverLocally(
      plugin.app,
      plugin.settings.coverFolder,
      info.subjectId || remote.subjectId,
      info.Poster || remote.cover || "",
      info.PosterFallback || remote.cover || ""
    );
    await noteManager.createAnimeNote(plugin.app, plugin.settings, info, {
      watchedEpisodes: String(remote.epStatus || 0),
      watchUrl: "",
      personalSummary: remote.comment || "",
      downloadPath: "无",
      netabaEmbedEnabled: plugin.settings.netabaEmbedEnabled,
      animeInfoCollapsedByDefault: plugin.settings.animeInfoCollapsedByDefault === true,
      netabaCollapsedByDefault: plugin.settings.netabaCollapsedByDefault,
      netabaUserId: plugin.settings.netabaUserId,
      netabaCompareUrl: plugin.settings.netabaCompareUrl,
      netabaCompareTitle: plugin.settings.netabaCompareTitle,
      netabaDefaultPage: plugin.settings.netabaDefaultPage,
      netabaShowToolbar: plugin.settings.netabaShowToolbar,
      netabaEmbedHeight: plugin.settings.netabaEmbedHeight
    });
    return { ok: true, created: true };
  } catch (err) {
    return { ok: false, error: err?.message || "导入云端条目失败" };
  }
}

/**
 * 纯函数：计算单部作品选中「推向云端 / 拉回本地」后的真实原位变更预演（100% 镜像实际执行逻辑）。
 */
function computeSyncActionPreview(entry, decision = "keep", opts = {}) {
  const dec = decision === "push" || decision === "pull" ? decision : "keep";
  const protectDecimal = opts.protectLocalDecimalScore !== false;
  const includeComment = Boolean(opts.includeComment);
  const base = {
    direction: dec,
    modeLabel: "保持现状",
    targetSide: "none",
    createsTarget: false,
    changes: [],
    unchangedLabels: [],
    protections: [],
    warnings: [],
    isNoOp: true
  };
  if (!entry || dec === "keep") return base;

  const local = entry.localItem || null;
  const remote = entry.remoteItem || null;
  const normState = (s) => (s === "已弃" ? "抛弃" : String(s || "").trim());

  const localScoreNum =
    local && local.personalScore !== null && local.personalScore !== undefined && local.personalScore !== ""
      ? Number(local.personalScore)
      : null;
  const validLocalScore = Number.isFinite(localScoreNum) && localScoreNum > 0 ? localScoreNum : null;
  const validRemoteRate = remote && Number.isFinite(Number(remote.rate)) && Number(remote.rate) > 0 ? Number(remote.rate) : null;
  const localEp = local ? Math.max(0, Number(local.watchedEpisodes) || 0) : 0;
  const remoteEp = remote ? Math.max(0, Number(remote.epStatus) || 0) : 0;

  if (dec === "push") {
    if (!local) return base;
    base.targetSide = "remote";
    const creatingRemote = !remote;
    base.createsTarget = creatingRemote;
    base.modeLabel = creatingRemote ? "将在 Bangumi 云端新建收藏" : "即将写入 Bangumi 云端";

    const targetState = normState(local.state) || "在看";
    const prevState = remote ? normState(remote.remoteState) || "未分类" : "";
    if (creatingRemote) {
      base.changes.push({
        field: "state",
        label: "状态",
        fromText: "未收藏",
        toText: targetState,
        tone: "accent",
        noteBadge: "新建收藏"
      });
    } else if (targetState !== prevState) {
      base.changes.push({
        field: "state",
        label: "状态",
        fromText: prevState,
        toText: targetState,
        tone: "accent"
      });
    } else {
      base.unchangedLabels.push("状态");
    }

    if (creatingRemote) {
      if (localEp > 0) {
        base.changes.push({
          field: "ep",
          label: "进度",
          fromText: "第 0 话",
          toText: `第 ${localEp} 话`,
          tone: "ok",
          noteBadge: `+${localEp} 话`
        });
      } else {
        base.unchangedLabels.push("进度");
      }
    } else if (localEp !== remoteEp) {
      const delta = localEp - remoteEp;
      const isRetract = delta < 0;
      base.changes.push({
        field: "ep",
        label: "进度",
        fromText: `第 ${remoteEp} 话`,
        toText: `第 ${localEp} 话`,
        tone: isRetract ? "warn" : "ok",
        noteBadge: isRetract ? `撤回 ${Math.abs(delta)} 话` : `+${delta} 话`
      });
      if (isRetract) {
        base.warnings.push(`云端进度将从第 ${remoteEp} 话回退至第 ${localEp} 话（撤回 ${Math.abs(delta)} 话）`);
      }
    } else {
      base.unchangedLabels.push("进度");
    }

    if (validLocalScore !== null) {
      const targetIntRate = toBangumiIntegerRate(validLocalScore);
      const hasDecimal = Math.abs(validLocalScore - Math.round(validLocalScore)) > 1e-6;
      const decimalNote = hasDecimal ? `按 ${validLocalScore} 四舍五入 · 本地保留 ${validLocalScore}` : "";
      if (creatingRemote || validRemoteRate === null) {
        base.changes.push({
          field: "score",
          label: "评分",
          fromText: "未评分",
          toText: `${targetIntRate} 分`,
          tone: "accent",
          noteBadge: decimalNote
        });
      } else if (targetIntRate !== validRemoteRate) {
        base.changes.push({
          field: "score",
          label: "评分",
          fromText: `${validRemoteRate} 分`,
          toText: `${targetIntRate} 分`,
          tone: "accent",
          noteBadge: decimalNote
        });
      } else {
        base.unchangedLabels.push(hasDecimal ? `评分（本地 ${validLocalScore} ≈ 云端 ${validRemoteRate}）` : "评分");
      }
    } else if (validRemoteRate !== null) {
      base.protections.push({ label: `本地未评 · 云端原评分 ${validRemoteRate} 分保留不变`, tone: "ok" });
    } else {
      base.unchangedLabels.push("评分");
    }

    const remoteComment = remote ? String(remote.comment || "").trim() : "";
    const localShort = String(entry.localShortComment || "").trim();
    if (includeComment && localShort) {
      const willOverwrite = Boolean(remoteComment && remoteComment !== localShort);
      base.changes.push({
        field: "comment",
        label: "短评",
        fromText: remoteComment ? "云端原短评" : "无短评",
        toText: `「${localShort.slice(0, 22)}${localShort.length > 22 ? "…" : ""}」`,
        tone: willOverwrite ? "warn" : "accent",
        noteBadge: willOverwrite ? "将替换原短评" : "写入短评"
      });
      if (willOverwrite) {
        base.warnings.push("已勾选推送短评，将替换云端原有短评");
      }
    } else if (remoteComment) {
      base.protections.push({ label: "云端原有短评不受影响", tone: "ok" });
    } else {
      base.unchangedLabels.push("短评");
    }

    base.isNoOp = base.changes.length === 0;
    return base;
  }

  // dec === "pull"
  if (!remote) return base;
  base.targetSide = "local";
  const creatingLocal = !local;
  base.createsTarget = creatingLocal;
  base.modeLabel = creatingLocal ? "将在本地笔记库新建动画笔记" : "即将更新本地笔记属性";

  if (creatingLocal) {
    base.changes.push({
      field: "state",
      label: "建档状态",
      fromText: "未收录",
      toText: remote.remoteState || "想看",
      tone: "ok",
      noteBadge: "新建笔记"
    });
    if (remoteEp > 0) {
      base.changes.push({
        field: "ep",
        label: "进度",
        fromText: "第 0 话",
        toText: `第 ${remoteEp} 话`,
        tone: "ok"
      });
    }
    if (validRemoteRate !== null) {
      base.changes.push({
        field: "score",
        label: "评分",
        fromText: "未评分",
        toText: `${validRemoteRate} 分`,
        tone: "ok"
      });
    }
    if (remote.comment) {
      base.changes.push({
        field: "comment",
        label: "初始短评",
        fromText: "空",
        toText: `「${remote.comment.slice(0, 22)}${remote.comment.length > 22 ? "…" : ""}」`,
        tone: "ok"
      });
    }
    base.isNoOp = false;
    return base;
  }

  const localStateNorm = normState(local.state);
  const remoteStateNorm = normState(remote.remoteState);
  if (remoteStateNorm && remoteStateNorm !== localStateNorm) {
    base.changes.push({
      field: "state",
      label: "状态",
      fromText: localStateNorm || "未设置",
      toText: remoteStateNorm,
      tone: "ok"
    });
  } else {
    base.unchangedLabels.push("状态");
  }

  if (remoteEp !== localEp) {
    const delta = remoteEp - localEp;
    const isRetract = delta < 0;
    base.changes.push({
      field: "ep",
      label: "进度",
      fromText: `第 ${localEp} 话`,
      toText: `第 ${remoteEp} 话`,
      tone: isRetract ? "warn" : "ok",
      noteBadge: isRetract ? `减少 ${Math.abs(delta)} 话` : `+${delta} 话`
    });
    if (isRetract) {
      base.warnings.push(`本地进度将从第 ${localEp} 话改为第 ${remoteEp} 话`);
    }
  } else {
    base.unchangedLabels.push("进度");
  }

  if (validRemoteRate !== null) {
    const locked = isScoreProtectedByDecimalLock(validLocalScore, validRemoteRate, protectDecimal);
    if (locked) {
      base.protections.push({
        label: `本地 ${validLocalScore} 分受小数护锁保护，不改为 ${validRemoteRate}`,
        tone: "gold"
      });
    } else if (validLocalScore !== validRemoteRate) {
      base.changes.push({
        field: "score",
        label: "评分",
        fromText: validLocalScore !== null ? `${validLocalScore} 分` : "未评分",
        toText: `${validRemoteRate} 分`,
        tone: "ok"
      });
    } else {
      base.unchangedLabels.push("评分");
    }
  } else if (validLocalScore !== null) {
    base.protections.push({ label: `云端未评 · 本地原评分 ${validLocalScore} 分保留不变`, tone: "ok" });
  } else {
    base.unchangedLabels.push("评分");
  }

  base.protections.push({
    label: entry.localReviewCount > 0 ? `正文与 ${entry.localReviewCount} 条手札完全保留` : "Markdown 正文与手札完全保留",
    tone: "ok"
  });

  base.isNoOp = base.changes.length === 0;
  return base;
}

/**
 * 纯函数：汇总本次已选同步操作的总影响，用于弹窗底栏实时摘要。
 */
function summarizeSelectedSyncPlan(entries = [], decisions = new Map(), commentOptIn = new Map(), opts = {}) {
  const out = {
    pushCount: 0,
    pullCount: 0,
    total: 0,
    createRemoteCount: 0,
    createLocalCount: 0,
    stateChangeCount: 0,
    epChangeCount: 0,
    scoreChangeCount: 0,
    commentPushCount: 0,
    warningCount: 0,
    noOpCount: 0,
    summaryText: ""
  };
  const getMapVal = (m, k) => (m instanceof Map ? m.get(k) : m && typeof m === "object" ? m[k] : undefined);
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry) continue;
    const dec = getMapVal(decisions, entry.subjectId) || "keep";
    if (dec !== "push" && dec !== "pull") continue;
    const prev = computeSyncActionPreview(entry, dec, {
      protectLocalDecimalScore: opts.protectLocalDecimalScore !== false,
      includeComment: Boolean(getMapVal(commentOptIn, entry.subjectId))
    });
    if (dec === "push") {
      out.pushCount += 1;
      if (prev.createsTarget) out.createRemoteCount += 1;
    } else {
      out.pullCount += 1;
      if (prev.createsTarget) out.createLocalCount += 1;
    }
    for (const c of prev.changes) {
      if (c.field === "state") out.stateChangeCount += 1;
      else if (c.field === "ep") out.epChangeCount += 1;
      else if (c.field === "score") out.scoreChangeCount += 1;
      else if (c.field === "comment" && dec === "push") out.commentPushCount += 1;
    }
    if (prev.warnings.length > 0) out.warningCount += prev.warnings.length;
    if (prev.isNoOp) out.noOpCount += 1;
  }
  out.total = out.pushCount + out.pullCount;
  if (out.total === 0) {
    out.summaryText = "";
    return out;
  }

  const parts = [];
  if (out.pushCount > 0) {
    const sub = [];
    if (out.createRemoteCount > 0) sub.push(`新建收藏 ${out.createRemoteCount}`);
    if (out.epChangeCount > 0) sub.push(`进度 ${out.epChangeCount}`);
    if (out.scoreChangeCount > 0) sub.push(`评分 ${out.scoreChangeCount}`);
    if (out.commentPushCount > 0) sub.push(`含短评 ${out.commentPushCount}`);
    parts.push(`推上云 ${out.pushCount} 部${sub.length ? `（${sub.join(" · ")}）` : ""}`);
  }
  if (out.pullCount > 0) {
    parts.push(
      `拉回本地 ${out.pullCount} 部${out.createLocalCount > 0 ? `（含新建笔记 ${out.createLocalCount}）` : ""}`
    );
  }
  out.summaryText = `本次将执行 ${out.total} 部：${parts.join("，")}`;
  return out;
}

/* ==================== 双向同步核对界面 ==================== */
const SYNC_MODAL_CSS = require("./bangumi-sync-styles.js");

function make(parent, tag, cls, text) {
  const el = parent.ownerDocument.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = String(text);
  parent.appendChild(el);
  return el;
}

function button(parent,label,onclick,cls,icon) {
  const el = make(parent,"button",cls);
  el.type = "button";
  if (icon) el.appendChild(syncIcon(icon,15));
  if (label) make(el,"span","",label);
  el.onclick = onclick;
  return el;
}

// Derive the strike-throughs directly from the service preview. Values already
// protected by a rule must never look like they are about to be overwritten.
function describeSyncRow(entry, direction = "keep", cfg = {}) {
  const local = entry.localItem, remote = entry.remoteItem;
  const preview = computeSyncActionPreview(entry,direction,{protectLocalDecimalScore:cfg.protectLocalDecimalScore});
  const fields = [], unchanged = [], hints = [];
  const both = !!(local && remote);
  const delta = name => preview.changes.find(change => change.field === name);
  const add = (name,show,left,right) => {
    const change = delta(name);
    if (show || change) fields.push({name,local:left,remote:right,to:change?.toText || ""});
    else if (both && left !== "未评分") unchanged.push(left);
  };
  const ep = (n,total) => "第 " + (Number(n)||0) + (Number(total) > 0 ? " / " + total : "") + " 话";
  const score = n => Number(n) > 0 ? n + " 分" : "未评分";
  add("state",entry.stateDiff || !entry.hasDiff && !entry.scoreDecimalLocked,local ? local.state || "未设置" : "未收录",remote ? remote.remoteState || "未分类" : "未收藏");
  add("ep",entry.epDiff,local ? ep(local.watchedEpisodes,local.totalEpisodes) : "—",remote ? ep(remote.epStatus,remote.totalEpisodes) : "—");
  add("score",entry.scoreDiff || entry.scoreDecimalLocked,local ? score(local.personalScore) : "—",remote ? score(remote.rate) : "—");
  if (entry.scoreDecimalLocked && direction !== "push") hints.push(["bm11-bs-caution","拉回时保留本地 " + local.personalScore + " 分"]);
  if (preview.createsTarget) hints.push(["bm11-bs-accent",direction === "push" ? "将在云端新增收藏" : "将在本地新建笔记" + (remote.comment ? "并导入云端短评" : "")]);
  const rating = delta("score");
  if (direction === "push" && rating?.noteBadge) hints.push(["bm11-bs-accent",rating.noteBadge]);
  for (const info of preview.protections) if (info.label.includes("未评")) hints.push(["bm11-bs-faint",info.label]);
  for (const warning of preview.warnings) hints.push(["bm11-bs-danger",warning]);
  return {fields,unchanged,preview,hints};
}


function injectSyncModalStylesAndTheme(modalEl, plugin) {
  const ownerDoc = modalEl?.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (ownerDoc && ownerDoc.head) {
    if (!ownerDoc.getElementById("bangumi-score-dashboard-style") && !ownerDoc.getElementById("bm7-base-tokens-modal")) {
      try {
        const baseCss = require("./v07-styles-base.js");
        if (typeof baseCss === "string" && baseCss) {
          const bSt = ownerDoc.createElement("style");
          bSt.id = "bm7-base-tokens-modal";
          bSt.textContent = baseCss;
          ownerDoc.head.appendChild(bSt);
        }
      } catch (_) {}
    }
    let st = ownerDoc.getElementById(SYNC_MODAL_STYLE_ID);
    if (!st) {
      st = ownerDoc.createElement("style");
      st.id = SYNC_MODAL_STYLE_ID;
      ownerDoc.head.appendChild(st);
    }
    if (st.textContent !== SYNC_MODAL_CSS) {
      st.textContent = SYNC_MODAL_CSS;
    }
  }
  const appearance = v07Themes.normalizeAppearance(plugin?.settings?.archiveAppearance);
  if (modalEl) {
    modalEl.classList.add("bm7-root", "bm11-sync-modal");
    modalEl.setAttribute("data-bm7-theme", appearance.theme || "follow");
    modalEl.setAttribute("data-bm7-motion", appearance.motion ? "on" : "off");
    modalEl.setAttribute("data-bm7-motion-tier", appearance.motionLevel || "off");
  }
}

/**
 * 打开 Bangumi 双向同步弹窗
 * 支持 opts.remoteCollectionsOverride（供隔离沙箱实机演示或单元测试预填充，不依赖外部网络）
 */
function openBangumiSyncReconcileModal(plugin, opts = {}) {
  const ModalClass = globalThis.__BangumiManagerModal || obsidianMod?.Modal;
  const NoticeClass = globalThis.__BangumiManagerNotice || obsidianMod?.Notice;
  if (!ModalClass || !plugin) return null;

  class BangumiSyncReconcileModal extends ModalClass {
    constructor(app) {
      super(app);
      this.plugin = plugin;
      this.opts = opts;
      this.loading = true;
      this.executing = false;
      this.errorText = "";
      this.errorAuthFailure = false;
      this.lastActionError = "";
      this.lastActionAuthFailure = false;
      this.filterKey = opts.initialFilter || "all_diff"; // "all_diff" | "progress_state" | "score" | "only_one" | "aligned"
      this.searchQuery = "";
      this.showLockedInAll = false;
      this.entries = [];
      this.stats = {
        total: 0,
        diffCount: 0,
        progressStateCount: 0,
        scoreDiffCount: 0,
        onlyOneCount: 0,
        decimalLockedCount: 0,
        alignedCount: 0
      };
      this.decisions = new Map(); // subjectId -> "keep" | "push" | "pull"
      this.commentOptIn = new Map(); // subjectId -> boolean
      this.rowEls = new Map(); // subjectId -> row DOM element（供局部零跳滚刷新）
      this.footerHost = null;
      this.guideExpanded = Boolean(opts.openGuide || (!hasConfiguredBangumiToken(plugin) && !opts.remoteCollectionsOverride));
      this.scroll = {};
      this.confirming = false;
      this.retrying = false;
      this.closed = false;
      this.tokenDraft = "";
      this.verifyingToken = false;
    }

    async onOpen() {
      injectSyncModalStylesAndTheme(this.modalEl, this.plugin);
      this.contentEl.empty();
      this.shell = this.contentEl.createDiv("bm11-sync-shell");
      this.modalEl.setAttribute("aria-label", "Bangumi 账号双向同步");
      await this.loadData();
    }

    onClose() {
      this.closed = true;
      this.tokenDraft = "";
      this.rowEls.clear();
      this.contentEl.empty();
    }

    async loadData() {
      this.loading = true;
      this.errorText = "";
      this.errorAuthFailure = false;
      this.confirming = false;
      this.render();
      try {
        const cfg = ensureBangumiSyncSettings(this.plugin);
        const localItems = Array.isArray(this.opts.localItemsOverride)
          ? this.opts.localItemsOverride
          : typeof this.plugin.collectDashboardItems === "function"
          ? await this.plugin.collectDashboardItems()
          : [];

        let remoteCollections = null;
        if (Array.isArray(this.opts.remoteCollectionsOverride)) {
          remoteCollections = this.opts.remoteCollectionsOverride;
        } else {
          const userIdent = String(
            cfg.verifiedUser?.username || cfg.verifiedUser?.id || this.plugin?.settings?.bangumiUserId || ""
          ).trim();
          if (!userIdent && !cfg.accessToken) {
            this.loading = false;
            this.errorText = "NO_ACCOUNT";
            this.render();
            return;
          }
          remoteCollections = await fetchBangumiUserCollections(this.plugin, {
            requestFn: this.opts.requestFn
          });
        }

        this.sources = [localItems, remoteCollections];
        // Keep the local review tied to the exact connection that produced it.
        // The callback is in memory only, never in settings or a DOM attribute.
        this.sameConnection = activeConnection(this.plugin,cfg);
        this.checkedAt = new Date().toLocaleTimeString("zh-CN");
        const built = buildBangumiReconcileEntries(localItems, remoteCollections, {
          protectLocalDecimalScore: cfg.protectLocalDecimalScore !== false
        });
        this.entries = built.entries;
        this.stats = built.stats;
        this.decisions.clear();
        for (const e of this.entries) {
          this.decisions.set(e.subjectId, "keep");
        }
        // 若外部要求预选本地领先项，自动应用
        if (this.opts.autoSelectLocalAhead && !this.initialSelectionApplied) {
          this.initialSelectionApplied = true;
          this.selectAllLocalAhead();
        }
      } catch (err) {
        this.errorText = err?.message || "拉取云端书目失败";
        this.errorAuthFailure = Boolean(err?.authFailure || err?.status === 401 || err?.status === 403);
        if (this.errorAuthFailure) {
          this.guideExpanded = true;
          this.scroll.account = 0;
        }
      } finally {
        this.loading = false;
        this.render();
      }
    }

    selectAllLocalAhead() {
      const hasToken = hasConfiguredBangumiToken(this.plugin) || Boolean(this.opts.remoteCollectionsOverride) || Boolean(this.opts.allowPushPreview);
      if (!hasToken) {
        if (NoticeClass) new NoticeClass("推送至云端需要先配置并验证 Bangumi 个人令牌（PAT）");
        return;
      }
      const cfg = ensureBangumiSyncSettings(this.plugin);
      for (const e of this.getVisibleEntries()) {
        if (e.localAhead && e.localItem && !computeSyncActionPreview(e,"push",cfg).isNoOp) {
          this.decisions.set(e.subjectId, "push");
        }
      }
      this.render();
    }

    getSelectedSummary() {
      const cfg = ensureBangumiSyncSettings(this.plugin);
      return summarizeSelectedSyncPlan(this.entries, this.decisions, this.commentOptIn, {
        protectLocalDecimalScore: cfg.protectLocalDecimalScore !== false
      });
    }

    async executeSelectedSync() {
      const sel = this.getSelectedSummary();
      if (!this.confirming || !sel.total || this.executing || this.closed || this.retrying || this.loading || this.errorText) return;
      const cfg = ensureBangumiSyncSettings(this.plugin);
      if (!this.sameConnection?.()) {
        this.confirming = false;
        this.decisions.clear();
        this.errorText = "账号信息已变化，请重新核对。";
        this.render();
        return;
      }
      if (sel.pushCount > 0 && !ownerOf(this.plugin,cfg)) {
        this.guideExpanded = true;
        this.lastActionError = "包含推向云端的项目，请先按上方 3 步配置并验证 Bangumi 个人令牌（PAT）。";
        this.lastActionAuthFailure = true;
        if (NoticeClass) new NoticeClass(this.lastActionError, 4200);
        this.render();
        return;
      }

      this.executing = true;
      this.lastActionError = "";
      this.lastActionAuthFailure = false;
      this.render();
      let pushedOk = 0;
      let pulledOk = 0;
      let failed = 0;
      let firstFailureError = "";
      let hadAuthFailure = false;

      try {
        for (const entry of this.entries) {
          const act = this.decisions.get(entry.subjectId) || "keep";
          if (act === "keep") continue;
          if (!this.sameConnection()) throw new Error("账号信息已变化");

          if (act === "push" && entry.localItem) {
            const local = entry.localItem;
            const patch = {
              state: local.state || "在看",
              watchedEpisodes: Math.max(0, Number(local.watchedEpisodes) || 0)
            };
            if (local.personalScore !== null && local.personalScore !== undefined && Number(local.personalScore) > 0) {
              patch.score = Number(local.personalScore);
            }
            const res = await pushFullAnimeStateToBangumi(this.plugin, local, patch, {
              previousRemoteEpStatus: entry.remoteItem ? entry.remoteItem.epStatus : 0,
              requestFn: this.opts.requestFn
            });
            if (!this.sameConnection()) throw new Error("账号信息已变化");
            if (res && res.ok) {
              pushedOk += 1;
            } else {
              failed += 1;
              if (!firstFailureError && res?.error) firstFailureError = res.error;
              if (res && (res.authFailure || res.status === 401 || res.status === 403)) {
                hadAuthFailure = true;
                break;
              }
              if (res && res.retryable) {
                enqueueBangumiAutoPush(this.plugin, local, patch);
              }
            }
          } else if (act === "pull" && entry.remoteItem) {
            const res = await applyRemoteEntryToLocal(this.plugin, entry);
            if (res && res.ok) {
              pulledOk += 1;
            } else {
              failed += 1;
              if (!firstFailureError && res?.error) firstFailureError = res.error;
            }
          }
        }

        cfg.lastSyncAtMs = Date.now();
        if (typeof this.plugin.saveSettings === "function") {
          await this.plugin.saveSettings().catch(() => {});
        }
        if (typeof this.plugin.refreshOpenDashboardViews === "function") {
          await this.plugin.refreshOpenDashboardViews().catch(() => {});
        }
        if (typeof this.opts.onSynced === "function") {
          await this.opts.onSynced({ pushedOk, pulledOk, failed });
        }
        if (failed > 0 && firstFailureError) {
          this.lastActionError = firstFailureError;
          this.lastActionAuthFailure = hadAuthFailure;
          if (hadAuthFailure) this.guideExpanded = true;
        }
        if (NoticeClass) {
          new NoticeClass(
            hadAuthFailure && firstFailureError
              ? firstFailureError
              : `Bangumi 同步完成：写回云端 ${pushedOk} 部，拉回本地 ${pulledOk} 部${failed > 0 ? `，失败 ${failed} 部` : ""}`,
            hadAuthFailure ? 5600 : 4200
          );
        }
        this.confirming = false;
        if (!hadAuthFailure && !this.closed) await this.loadData();
      } catch (_) {
        this.confirming = false;
        this.errorText = "同步中断，部分记录可能已更新。请重新核对后再操作。";
        this.decisions.clear();
      } finally {
        this.executing = false;
        this.render();
      }
    }

    getVisibleEntries() {
      // Final review includes selections hidden by the current search or tab.
      if (this.confirming) return this.entries.filter(e => ["push","pull"].includes(this.decisions.get(e.subjectId)));
      const q = String(this.searchQuery || "").trim().toLowerCase();
      const legacy=this.filterKey==="unassigned"
        ? new Set(ensureBangumiSyncSettings(this.plugin).pendingQueue.filter(job=>!job.ownerId).map(job=>job.subjectId))
        : null;
      return this.entries.filter((e) => {
        if (legacy && !legacy.has(e.subjectId)) return false;
        if (this.filterKey === "all_diff") {
          if (!e.hasDiff && !(this.showLockedInAll && e.scoreDecimalLocked)) return false;
        } else if (this.filterKey === "progress_state") {
          if (!e.categories.includes("progress_state")) return false;
        } else if (this.filterKey === "score") {
          if (!e.categories.includes("score") && !e.scoreDecimalLocked) return false;
        } else if (this.filterKey === "only_one") {
          if (!e.categories.includes("only_one")) return false;
        } else if (this.filterKey === "aligned") {
          if (e.hasDiff) return false;
        }
        if (q) {
          const hay = `${e.title} ${e.localItem?.japaneseName || ""} ${e.remoteItem?.japaneseName || ""} ${e.subjectId}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    // The list and account page share one scroll container. Moving between them
    // does not refetch collections, discard filters, or stage an implicit write.
    render() {
      if (!this.shell || this.closed) return;
      const cfg = ensureBangumiSyncSettings(this.plugin);
      const bound = hasConfiguredBangumiToken(this.plugin);
      const account = this.guideExpanded || this.errorText === "NO_ACCOUNT";
      const page = account ? "account" : this.confirming ? "confirm" : "review";
      if (this.bodyHost && this.page) this.scroll[this.page] = this.bodyHost.scrollTop;
      const changed = this.page && this.page !== page;
      this.page = page;
      this.shell.dataset.page = page;
      this.rowEls.clear();
      this.shell.replaceChildren();
      this.footerHost = null;
      const top = make(this.shell, "div", "bm11-bs-head");
      const head = make(top, "h2", "bm11-bs-title");
      head.appendChild(syncIcon(account ? "key" : "bookOpen", 19));
      make(head, "span", "", account ? "账号与令牌" : "Bangumi 同步");
      const user = cfg.verifiedUser;
      const id = this.plugin.settings?.bangumiUserId;
      const nick = user?.nickname || user?.username || "";
      const identity = bound && user ? nick + (user.username !== nick ? "  @" + user.username : "")
        : cfg.accessToken ? "请核对账号与令牌" : id ? "只读核对  @" + id : "尚未连接";
      const status = [identity];
      if (bound && user) status.push(cfg.autoPushOnEdit ? "自动写回" : "手动写回");
      if (cfg.protectLocalDecimalScore && this.stats.decimalLockedCount) status.push("保留小数分 " + this.stats.decimalLockedCount + " 部");
      const busy = this.executing || this.verifyingToken || this.retrying;
      if (!account) {
        const context = make(top, "span", "bm11-bs-status", status.join("   ·   "));
        context.title = context.textContent;
        const accountBtn = button(top, "账号与令牌", () => {
          this.confirming = false;
          this.guideExpanded = true;
          this.render();
        }, "bm11-bs-plain", "key");
        accountBtn.dataset.syncAction = "toggle-token-guide";
        accountBtn.disabled = busy || this.loading;
        if (changed) accountBtn.focus({preventScroll:true});
      } else if (this.errorText !== "NO_ACCOUNT") {
        const back = button(top, !bound && id ? "只读核对" : "返回核对", () => {
          this.guideExpanded = false;
          this.tokenDraft = "";
          this.render();
        }, "bm11-bs-plain");
        back.disabled = busy || this.loading;
        if (changed) back.focus({preventScroll:true});
      }
      if (!account && !this.confirming && !this.errorText && !this.loading) this.renderTools(bound);
      this.bodyHost = make(this.shell, "div", "bm11-sync-body");
      if (changed && !this.shell.ownerDocument.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches &&
          this.modalEl.dataset.bm7Motion !== "off" && typeof this.bodyHost.animate === "function") {
        this.bodyHost.animate([{ opacity:0.45, transform:"translateX(" + (account ? 12 : -12) + "px)" }, { opacity:1, transform:"none" }], {duration:160,easing:"ease-out"});
      }
      if (account) {
        if (this.lastActionError || this.errorAuthFailure) this.renderNotice(this.bodyHost, cfg, bound);
        this.renderAccount(cfg, identity, bound);
      } else {
        this.renderListBodyOnly();
        if (!this.errorText && !this.loading) {
          this.footerHost = make(this.shell, "div", "bm11-sync-footer");
          this.renderFooterOnly();
        }
      }
      this.bodyHost.scrollTop = this.scroll[page] || 0;
    }

    renderTools(bound) {
      const tools = make(this.shell, "div", "bm11-bs-tools");
      const tabs = make(tools, "div", "bm11-bs-tabs");
      const locked = this.entries.filter(e => e.scoreDecimalLocked && !e.hasDiff).length;
      for (const [id,label,count] of [
        ["all_diff","全部差异",this.stats.diffCount + (this.showLockedInAll ? locked : 0)],
        ["progress_state","进度与状态",this.stats.progressStateCount],
        ["score","评分",this.stats.scoreDiffCount+this.stats.decimalLockedCount],
        ["only_one","仅一边有",this.stats.onlyOneCount]
      ]) {
        const tab = button(tabs, label, () => {
          this.filterKey = id;
          this.bodyHost.scrollTop = 0;
          this.render();
          this.shell.querySelector('[data-filter="' + id + '"]')?.focus({preventScroll:true});
        }, "bm11-bs-tab");
        tab.dataset.filter = id;
        tab.setAttribute("aria-pressed", String(this.filterKey === id));
        if (id === "only_one") tab.title = "仅本地或仅云端有收藏";
        if (id === "score") tab.title = "包括已保护的本地小数评分";
        make(tab, "span", "bm11-bs-count", count);
      }
      const right = make(tools, "div", "bm11-bs-actions");
      const search = make(right, "label", "bm11-bs-search");
      search.appendChild(syncIcon("search", 15));
      const input = make(search, "input", "bm11-sync-search");
      input.type = "search";
      input.placeholder = "搜索番名或编号";
      input.setAttribute("aria-label", input.placeholder);
      input.value = this.searchQuery;
      input.oninput = () => {
        this.searchQuery = input.value;
        this.bodyHost.scrollTop = 0;
        this.renderListBodyOnly();
        this.renderFooterOnly();
      };
      const bulk = button(right, "选中本地领先项", () => {
        this.selectAllLocalAhead();
      }, "bm11-bs-plain","arrowUp");
      bulk.dataset.syncAction = "batch";
      bulk.title = bound || this.opts.allowPushPreview ? "仅选中当前筛选结果中的本地领先项，确认后才写入云端" : "请先验证令牌";
      bulk.disabled = this.executing || this.retrying || (!bound && !this.opts.allowPushPreview);
      const refresh = button(right,"",()=>this.loadData(),"bm11-bs-refresh","refresh");
      refresh.title = this.getSelectedSummary().total ? "请先取消选择或完成同步" : "重新核对" + (this.checkedAt ? " · 上次核对 " + this.checkedAt : "");
      refresh.setAttribute("aria-label", "重新核对");
      refresh.dataset.syncAction = "refresh";
      refresh.disabled = this.executing || this.retrying || this.getSelectedSummary().total > 0;
    }

    renderNotice(parent, cfg, bound) {
      if (this.lastActionError || this.errorAuthFailure) {
        const alert = make(parent,"div","bm11-bs-message bm11-bs-danger");
        alert.dataset.syncUi = "action-error-banner";
        alert.setAttribute("role","alert");
        make(alert,"span","",this.lastActionError || this.errorText);
        if (this.page !== "account" && this.lastActionAuthFailure) {
          button(alert,"更新令牌",()=>{ this.guideExpanded = true; this.render(); },"bm11-bs-link");
        } else if (!this.errorAuthFailure && !this.lastActionAuthFailure) {
          button(alert,"关闭提示",()=>{ this.lastActionError = ""; this.render(); },"bm11-bs-link");
        }
      } else if (cfg.pendingQueue.length) {
        const queue = make(parent,"div","bm11-bs-message");
        queue.appendChild(syncIcon("clock",15));
        const summary=queueSummary(this.plugin,cfg);
        queue.style.flexWrap="wrap";
        make(queue,"span","",summary.message).style.flex="1 1 250px";
        if (summary.legacy) {
          const view = button(queue,this.filterKey==="unassigned"?"返回全部差异":"核对旧记录",()=>{
            this.searchQuery="";
            this.filterKey=this.filterKey==="unassigned"?"all_diff":"unassigned";
            this.bodyHost.scrollTop=0;
            this.render();
          },"bm11-bs-link");
          view.disabled=this.retrying || this.executing;
        }
        if (this.filterKey==="unassigned") {
          const guidance=make(parent,"p","bm11-bs-faint","仅核对当前笔记和云端收藏，旧任务不会自动执行。可逐项选择同步方向，或移除已不需要的旧任务。");
          guidance.style.marginInline="var(--bm11-bs-pad)";
          for(const old of cfg.pendingQueue.filter(job=>!job.ownerId)) {
            const line=make(parent,"div","bm11-bs-message");
            line.style.flexWrap="wrap";
            make(line,"span","",(old.animeName || "未命名作品")+"  #"+old.subjectId).style.overflowWrap="anywhere";
            const remove=button(line,"移除旧任务",async()=>{
              if (remove.dataset.armed!=="yes") {
                remove.dataset.armed="yes";remove.textContent="确认移除，仅删除本地重试任务";
                remove.ownerDocument.defaultView.setTimeout(()=>{
                  if (remove.isConnected) { delete remove.dataset.armed;remove.textContent="移除旧任务"; }
                },5000);
                return;
              }
              remove.disabled=true;
              const live=ensureBangumiSyncSettings(this.plugin);
              const index=live.pendingQueue.findIndex(q=>!q.ownerId && q.subjectId===old.subjectId &&
                q.queuedAtMs===old.queuedAtMs && JSON.stringify(q.patch)===JSON.stringify(old.patch));
              if (index<0) { this.render();return; }
              live.pendingQueue.splice(index,1);
              try { await this.plugin.saveSettings?.(); }
              catch (_) {
                live.pendingQueue.splice(index,0,old);
                if(NoticeClass)new NoticeClass("未能保存，旧任务仍保留。");
              }
              if (!queueSummary(this.plugin).legacy) this.filterKey="all_diff";
              this.render();
            },"bm11-bs-link");
            remove.disabled=this.retrying || this.executing;
          }
        }
        if (!summary.ready) return;
        const retry = button(queue,this.retrying ? "正在重试…" : "立即重试",async()=>{
          if (this.retrying || this.executing) return;
          this.retrying = true;
          this.render();
          try {
            await flushBangumiPendingQueue(this.plugin,{silentNotice:false,requestFn:this.opts.requestFn});
            await this.loadData();
          } catch (_) {
            this.lastActionError = "重试失败，请检查网络后再试。";
          } finally {
            this.retrying = false;
            this.render();
          }
        },"bm11-bs-link");
        retry.dataset.syncAction = "retry";
        retry.disabled = this.retrying || this.executing || this.getSelectedSummary().total > 0;
        if (retry.disabled) retry.title = "请先完成当前核对或取消选择";
      } else if (!bound && !this.opts.allowPushPreview) {
        make(parent,"div","bm11-bs-message","云端只读。可以拉回本地，写入云端前请先连接账号。");
      }
    }

    renderFooterOnly() {
      if (!this.footerHost) return;
      const sel = this.getSelectedSummary();
      const busy = this.executing || this.loading || this.retrying;
      const visible = this.getVisibleEntries();
      const hidden = sel.total - visible.filter(e => ["push","pull"].includes(this.decisions.get(e.subjectId))).length;
      const refresh = this.shell.querySelector('[data-sync-action="refresh"]');
      if (refresh) {
        refresh.disabled = busy || sel.total > 0;
        refresh.title = sel.total ? "请先取消选择或完成同步" : "重新核对 · " + (this.checkedAt || "");
      }
      const bulk = this.shell.querySelector('[data-sync-action="batch"]');
      if (bulk) {
        const cfg = ensureBangumiSyncSettings(this.plugin);
        const candidates = visible.filter(e => e.localAhead && e.localItem && !computeSyncActionPreview(e,"push",cfg).isNoOp);
        bulk.disabled = busy || (!this.opts.allowPushPreview && !ownerOf(this.plugin,cfg)) ||
          !candidates.some(e => this.decisions.get(e.subjectId) !== "push");
        if (ownerOf(this.plugin,cfg) || this.opts.allowPushPreview) {
          bulk.title = candidates.length ? "从当前结果选中 " + candidates.length + " 部本地领先的作品，确认后才写入云端" : "当前结果中没有本地领先项";
        }
      }
      const retry = this.shell.querySelector('[data-sync-action="retry"]');
      if (retry) retry.disabled = busy || sel.total > 0;
      this.footerHost.replaceChildren();
      const note = make(this.footerHost, "div", "bm11-bs-note");
      note.dataset.syncUi = "footer-summary";
      note.setAttribute("role", "status");
      note.appendChild(syncIcon("shield",16));
      if (sel.total) {
        if (sel.pushCount) make(note,"strong","","写入云端 " + sel.pushCount + " 部");
        if (sel.pullCount) make(note,"strong","","拉回本地 " + sel.pullCount + " 部");
        if (sel.createLocalCount) make(note,"span","","新建 " + sel.createLocalCount + " 份笔记");
        if (sel.createRemoteCount) make(note,"span","","新增 " + sel.createRemoteCount + " 部收藏");
        if (sel.warningCount) make(note,"strong","bm11-bs-danger",sel.warningCount + " 处进度回退");
        if (hidden > 0) make(note,"strong","bm11-bs-caution","含筛选外 " + hidden + " 部");
      } else {
        make(note,"span","","正文与手札保持原样，短评须单独确认发布。");
      }
      const acts = make(this.footerHost,"div","bm11-bs-actions");
      if (sel.total) {
        const reset = button(acts, this.confirming ? "返回修改" : "取消选择", () => {
          if (!this.confirming) this.decisions.clear();
          this.confirming = false;
          this.render();
        },"bm11-bs-plain");
        reset.disabled = busy;
      }
      const action = button(acts, this.executing ? "正在同步…" : this.confirming ? "确认同步 " + sel.total + " 部" : "核对已选" + (sel.total ? " " + sel.total + " 部" : ""), () => {
        if (this.confirming) return this.executeSelectedSync();
        this.confirming = true;
        this.render();
        this.bodyHost.scrollTop = 0;
        this.bodyHost.tabIndex = -1;
        this.bodyHost.focus({preventScroll:true});
      }, "bm11-bs-primary", this.confirming ? "check" : "swap");
      action.dataset.syncAction = this.confirming ? "execute" : "review";
      action.disabled = busy || !sel.total || this.lastActionAuthFailure || (!!sel.pushCount && !hasConfiguredBangumiToken(this.plugin) && this.confirming);
      if (this.confirming && action.disabled && !busy) action.title = "请先验证账号和令牌";
      if (this.confirming && !action.disabled) {
        // The two actions occupy the same corner. A double-click on review
        // must never execute the plan before the confirmation can be read.
        action.disabled = true;
        action.ownerDocument.defaultView.setTimeout(() => {
          if (action.isConnected && this.confirming && !this.executing) action.disabled = false;
        }, 550);
      }
    }

    renderAccount(cfg, identity, bound) {
      const account = make(this.bodyHost,"div","bm11-bs-account");
      account.dataset.syncUi = "writeback-guide";
      const guide = make(account,"section","bm11-bs-guide");
      const profile = make(guide,"div","bm11-bs-profile");
      make(profile,"span","bm11-bs-initial",cfg.verifiedUser && bound ? [...identity][0] : "B");
      const personal = make(profile,"div");
      make(personal,"strong","",identity);
      make(personal,"div","bm11-bs-faint",this.errorAuthFailure || this.lastActionAuthFailure ? "请检查令牌有效期与权限" :
        bound && cfg.verifiedUser ? "更换令牌后会重新核对，清除未执行的选择。" : "连接后可将进度、状态和评分写入 Bangumi。");
      const step = (n,name) => {
        const block = make(guide,"div","bm11-bs-step");
        make(block,"span","bm11-bs-index",n);
        const main = make(block,"div");
        make(main,"strong","",name);
        return main;
      };
      const storage=credentials.status(this.plugin);
      const first = step(storage.legacy?2:1,"登录 Bangumi 并新建个人令牌");
      make(first,"div","bm11-bs-faint","填写令牌名称并选择有效期。遇到 Cloudflare 验证失败时，复制网址到平时登录 bgm.tv 的浏览器中打开。");
      const links = make(first,"div","bm11-bs-actions");
      button(links,"打开令牌页 ↗",()=>openExternalUrlInSystemBrowser(BGM_TOKEN_GENERATE_URL),"bm11-bs-outlined");
      const copy = button(links,"复制网址",async()=>{
        const ok = await copyUrlToClipboard(BGM_TOKEN_GENERATE_URL);
        if (NoticeClass) new NoticeClass(ok ? "已复制令牌页网址" : BGM_TOKEN_GENERATE_URL,4200);
      },"bm11-bs-plain","copy");
      copy.title = BGM_TOKEN_GENERATE_URL;
      const next = step(storage.legacy?3:2,"权限选择");
      make(next,"div","bm11-bs-faint","页面默认全部未勾，只需勾选以下 3 项即可。");
      next.dataset.syncUi = "scope-checklist";
      for (const {label,scope,reason} of BGM_TOKEN_REQUIRED_SCOPES) {
        const item = make(next,"div","bm11-bs-permission");
        item.appendChild(syncIcon("check",14));
        make(item,"span","",label);
        make(item,"span","bm11-bs-scope",scope);
        item.title = reason;
      }
      make(next,"div","bm11-bs-faint","保留其他权限未选中，点击 Submit 生成并复制令牌。");
      const last = step(storage.legacy?1:3,storage.legacy ? "迁移旧令牌" : cfg.accessToken ? "验证或更换令牌" : "粘贴令牌并验证");
      if(storage.legacy){
        guide.insertBefore(last.parentElement,first.parentElement);
        first.querySelector("strong").textContent="如需换令牌，登录 Bangumi 并新建";
      }
      make(last,"div","bm11-bs-faint",storage.note);
      const form = make(last,"div","bm11-bs-form");
      const input = make(form,"input","bm11-sync-token-inp");
      input.type = "password";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.setAttribute("aria-label","Bangumi 个人令牌");
      input.placeholder = storage.legacy ? "留空使用旧令牌" : cfg.accessToken ? "留空可重新验证当前令牌" : "粘贴个人令牌";
      input.value = this.tokenDraft;
      input.oninput = () => { this.tokenDraft = input.value; };
      const verify = button(form,this.verifyingToken ? "正在验证…" : storage.legacy ? "验证并迁移" : "验证并连接",async()=>{
        if (this.verifyingToken || this.loading) return;
        const token = sanitizeBangumiTokenInput(credentials.candidate(this.plugin,input.value));
        if (!token) { input.focus(); if (NoticeClass) new NoticeClass("请先粘贴个人令牌"); return; }
        this.verifyingToken = true;
        this.render();
        try {
          const result = await verifyBangumiAccessToken(this.plugin,token,{requestFn:this.opts.requestFn});
          if (result.ok && result.user) {
            this.tokenDraft = "";
            this.filterKey="all_diff";
            this.guideExpanded = false;
            this.lastActionError = "";
            this.lastActionAuthFailure = false;
            this.errorText = "";
            this.errorAuthFailure = false;
            this.confirming = false;
            if (NoticeClass) new NoticeClass(result.warning || "已连接 " + (result.user.nickname || result.user.username));
            if (typeof this.plugin.refreshOpenDashboardViews === "function") this.plugin.refreshOpenDashboardViews().catch(()=>{});
            if (!this.closed) await this.loadData();
          } else {
            this.lastActionError = result.error || "验证失败，请重新复制令牌。";
            this.lastActionAuthFailure = Boolean(result.authFailure || [401,403].includes(result.status));
            this.bodyHost.scrollTop = 0;
          }
        } finally {
          this.verifyingToken = false;
          this.render();
        }
      },"bm11-bs-primary");
      verify.disabled = input.disabled = this.verifyingToken || this.loading || !storage.canVerify;
      if (storage.canRemove) {
        const unlink=button(last,storage.legacy?"移除旧令牌":"移除本机令牌",async()=>{
          if(!unlink.dataset.confirmed && storage.legacy){
            unlink.dataset.confirmed="yes";
            unlink.textContent="确认移除共享设置中的旧令牌";
            return;
          }
          unlink.disabled=true;
          try {
            const result=await disconnectBangumi(this.plugin);
            if(result?.warning&&NoticeClass)new NoticeClass(result.warning);
            this.tokenDraft="";this.decisions.clear();this.confirming=false;this.lastActionError="";
            if (!this.closed) await this.loadData();
          } catch (_) {
            if (NoticeClass) new NoticeClass("未能保存设置，重新启动前请重试。");
          } finally { unlink.disabled=false; }
        },"bm11-bs-plain");
        unlink.disabled=this.verifyingToken || this.loading;
      }
      const rules = make(account,"aside","bm11-bs-rules");
      make(rules,"h3","","同步设置");
      const toggle = (key,label,desc) => {
        const line = make(rules,"label","bm11-bs-rule");
        const text = make(line,"span");
        make(text,"strong","",label);
        make(text,"span","bm11-bs-faint",desc);
        const check = make(line,"input","bm11-bs-switch");
        check.type = "checkbox";
        check.checked = cfg[key] === true;
        check.disabled = this.verifyingToken || this.loading || (key==="autoPushOnEdit" && !bound);
        check.onchange = async () => {
          const old = cfg[key];
          cfg[key] = check.checked;
          if (key==="autoPushOnEdit" && !check.checked) stopBangumiSyncService(this.plugin);
          if (key === "protectLocalDecimalScore" && this.sources) {
            const fresh = buildBangumiReconcileEntries(...this.sources,cfg);
            this.entries = fresh.entries;
            this.stats = fresh.stats;
            for (const e of this.entries) {
              const dec = this.decisions.get(e.subjectId);
              if (dec && computeSyncActionPreview(e,dec,cfg).isNoOp) this.decisions.delete(e.subjectId);
            }
          }
          check.disabled = true;
          try { await this.plugin.saveSettings?.(); }
          catch (_) {
            cfg[key] = check.checked = old;
            if (key === "protectLocalDecimalScore" && this.sources) Object.assign(this,buildBangumiReconcileEntries(...this.sources,cfg));
            if (NoticeClass) new NoticeClass("设置未能保存，请重试。");
          } finally { check.disabled = false; }
        };
      };
      toggle("autoPushOnEdit","修改后自动写回","连接后，修改进度、状态或评分时自动更新云端。关闭后由你手动同步。");
      toggle("protectLocalDecimalScore","保护本地小数评分","云端只存整数。开启后，若云端分数与本地四舍五入或舍去小数后的结果相同，拉回时保留本地小数。");
      for (const text of ["已有笔记的正文与观片手札不会被覆盖。","短评单独核对发布，不随同步发送。",storage.legacy?"迁移前请勿分享插件设置。":"本机令牌不随书库同步。"]) {
        const note = make(rules,"div","bm11-bs-promise");
        note.appendChild(syncIcon("shield",15));
        make(note,"span","",text);
      }
    }

    renderSingleRowContent(row, entry, cfg = ensureBangumiSyncSettings(this.plugin)) {
      row.replaceChildren();
      const dec = this.decisions.get(entry.subjectId) || "keep";
      const canPush = ownerOf(this.plugin,cfg) || this.opts.allowPushPreview;
      const {localItem:local,remoteItem:remote} = entry;
      const {fields,unchanged,preview,hints} = describeSyncRow(entry,dec,cfg);
      row.dataset.subjectId = entry.subjectId;
      row.dataset.decision = dec;
      const info = make(row,"div","bm11-bs-info");
      const cover = make(info,"div","bm11-bs-cover");
      cover.appendChild(syncIcon("bookOpen",17));
      let src = "";
      try {
        src = this.plugin.getCoverResourceUrl?.(local?.cover || local?.coverUrl || remote?.cover || "",local?.file?.path || "");
      } catch (_) {}
      if (/^(?:https?:|data:image\/|blob:|app:|file:|bm-vault:|bm-fs:)/i.test(src)) {
        const img = make(cover,"img");
        img.alt = "";
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        img.onerror = () => img.remove();
        img.src = src;
      }
      const work = make(info,"div");
      make(work,"strong","bm11-bs-work",entry.title);
      const meta = make(work,"div","bm11-bs-meta");
      make(meta,"span","","#" + entry.subjectId);
      if (entry.localReviewCount) make(meta,"span","","手札 " + entry.localReviewCount + " 条");
      if (remote?.updatedAt) make(meta,"span","","云端 " + remote.updatedAt.slice(0,10));
      if (local && entry.localShortComment && !this.confirming) {
        const review = button(work,"单独核对短评",()=>require("./subject-comments.js").openComments({
          plugin:this.plugin,item:local,anchor:review,write:true
        }),"bm11-bs-link");
        review.disabled = this.executing || this.retrying;
        review.title = "短评不随同步发送";
      }
      const compare = make(row,"div","bm11-bs-values");
      make(compare,"span","bm11-bs-side","本地");
      make(compare,"span","bm11-bs-side","Bangumi 云端");
      for (const field of fields) {
        const line = make(compare,"div","bm11-bs-field");
        const value = side => {
          const target = preview.targetSide === side && field.to;
          const val = make(line,"span",target ? "bm11-bs-new" : "");
          const original = field[side];
          if (target) {
            if (original && original !== "—") make(val,"s","",original);
            make(val,"strong","",field.to);
          } else make(val,"span","",original);
        };
        value("local");
        make(line,"span",field.to ? "bm11-bs-arrow" : "bm11-bs-dash",field.to ? (dec === "push" ? "⟶" : "⟵") : "");
        value("remote");
      }
      if (unchanged.length) make(compare,"div","bm11-bs-same","相同　" + unchanged.join(" · "));
      for (const [tone,msg] of hints) make(compare,"div",tone,msg);
      if (this.confirming) {
        make(row,"strong","bm11-bs-outcome",preview.modeLabel);
      } else {
        const dir = make(row,"div","bm11-sync-tri");
        dir.setAttribute("role","group");
        dir.setAttribute("aria-label", entry.title + " 同步方向");
        for (const [choice,label,tip,icon] of [["push","推上云","以本地记录更新云端","arrowUp"],["keep","不改","保留两端原值"],["pull","拉回","以云端记录更新本地","arrowDown"]]) {
          const next = button(dir,label,()=>{
            if (this.executing || this.retrying) return;
            this.decisions.set(entry.subjectId,choice);
            this.renderSingleRowContent(row,entry);
            this.renderFooterOnly();
            row.querySelector('[data-tri-val="' + choice + '"]')?.focus({preventScroll:true});
          },"bm11-tri-btn",icon);
          next.dataset.triVal = choice;
          next.setAttribute("aria-pressed",String(dec === choice));
          const noChange = choice !== "keep" && computeSyncActionPreview(entry,choice,cfg).isNoOp;
          next.disabled = this.executing || this.retrying || noChange || (choice === "push" && !canPush);
          next.title = choice === "push" && !canPush ? "请先连接账号" : noChange ? "这个方向没有可写入的变更" : tip;
        }
      }
    }

    renderListBodyOnly() {
      const body = this.bodyHost;
      body.replaceChildren();
      this.rowEls.clear();
      const cfg = ensureBangumiSyncSettings(this.plugin);
      const state = (title,desc) => {
        const box = make(body,"div","bm11-bs-state");
        box.setAttribute("role","status");
        make(box,"strong","",title);
        if (desc) make(box,"span","",desc);
        return box;
      };
      if (this.loading) {
        state("正在核对 Bangumi 收藏…","正在读取观看状态、进度和评分。");
        for (let i=0;i<4;i++) make(body,"div","bm11-bs-skeleton");
        return;
      }
      if (this.errorText) {
        const box = state("需要重新核对",this.errorText);
        button(box,"重新核对",()=>this.loadData(),"bm11-bs-primary","refresh");
        return;
      }
      if (this.confirming) {
        const u = cfg.verifiedUser;
        const ident = u?.username || u?.id || this.plugin.settings.bangumiUserId;
        make(body,"div","bm11-bs-message","请核对" + (ident ? " @" + ident : "") + " 的全部已选变更。已有正文与手札保留，短评不随同步发布。");
      } else this.renderNotice(body,cfg,hasConfiguredBangumiToken(this.plugin));
      const visible = this.getVisibleEntries();
      if (!visible.length) {
        const box = this.filterKey==="unassigned" && !this.searchQuery ? state("没有对应记录","请检查旧任务的条目编号，或移除已经不再需要的任务。") :
          this.searchQuery ? state("未找到匹配的番剧","换个番名，或试试条目编号。") :
          !this.stats.total ? state("两边还没有收藏","在本地或 Bangumi 收藏作品后，再回来核对。") :
          !this.stats.diffCount ? state("两边记录一致","已核对 " + this.stats.total + " 部作品。") :
          state("这个分类没有差异","另有 " + this.stats.diffCount + " 部作品可以核对。");
        if (this.searchQuery || this.stats.diffCount) button(box,this.searchQuery ? "清空搜索" : "查看全部差异",()=>{
          if (!this.searchQuery) this.filterKey = "all_diff";
          this.searchQuery = "";
          this.render();
        },"bm11-bs-outlined");
        return;
      }
      const head = make(body,"div","bm11-bs-columns");
      for (const label of ["作品","本地","Bangumi 云端",this.confirming ? "确认后" : "同步方向"]) make(head,"span","",label);
      for (const e of visible) {
        const row = make(body,"div","bm11-sync-row");
        this.rowEls.set(e.subjectId,row);
        this.renderSingleRowContent(row,e,cfg);
      }
    }
  }

  const modal = new BangumiSyncReconcileModal(plugin.app);
  modal.open();
  return modal;
}

module.exports = {
  BGM_TOKEN_GENERATE_URL,
  BGM_TOKEN_REQUIRED_SCOPES,
  DEFAULT_BANGUMI_SYNC_SETTINGS,
  LOCAL_TO_BGM_TYPE,
  BGM_TYPE_TO_LOCAL,
  ensureBangumiSyncSettings,
  queueSummary,
  credentialStatus:credentials.status,
  credentialCandidate:credentials.candidate,
  disconnectBangumi,
  bgmApiRequest,
  hasConfiguredBangumiToken,
  getBangumiScoreSyncHint,
  localStateToBgmType,
  bgmTypeToLocalState,
  toBangumiIntegerRate,
  isScoreProtectedByDecimalLock,
  extractLatestShortReviewText,
  sanitizeBangumiTokenInput,
  formatBangumiAuthError,
  verifyBangumiAccessToken,
  pushSubjectCollectionToBangumi,
  fetchSubjectMainEpisodes,
  buildEpisodePatchPlan,
  pushEpisodeProgressToBangumi,
  pushFullAnimeStateToBangumi,
  enqueueBangumiAutoPush,
  flushBangumiPendingQueue,
  stopBangumiSyncService,
  releaseBangumiSession(plugin){verifying.delete(plugin);verifiedSessions.delete(plugin)},
  fetchBangumiUserCollections,
  buildBangumiReconcileEntries,
  applyRemoteEntryToLocal,
  computeSyncActionPreview,
  describeSyncRow,
  summarizeSelectedSyncPlan,
  openBangumiSyncReconcileModal
};
