"use strict";

const { tryRequireNode } = require("./platform-env.js");

const GITHUB_OWNER = "Curelove";
const GITHUB_REPO = "Roxymi";
const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const GITHUB_LATEST_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const GITHUB_RELEASES_ATOM_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases.atom`;

const TRUSTED_DOWNLOAD_HOSTS = new Set([
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com"
]);

/**
 * 校验下载/查询 URL 是否严格属于 HTTPS 且位于受信任的 GitHub 官方域名白名单内。
 */
function isTrustedReleaseUrl(rawUrl, opts = {}) {
  const s = String(rawUrl || "").trim();
  if (!s) return false;
  let u;
  try {
    u = new URL(s);
  } catch (_) {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (u.port || u.username || u.password) return false;

  const host = String(u.hostname || "").toLowerCase();
  const pathname = String(u.pathname || "");

  if (host === "github.com") {
    return pathname.startsWith(`/${GITHUB_OWNER}/${GITHUB_REPO}/releases`);
  }
  if (host === "api.github.com") {
    return Boolean(opts.allowApi) && pathname.startsWith(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases`);
  }
  return TRUSTED_DOWNLOAD_HOSTS.has(host);
}

/**
 * 规范化语义化版本号并比较：返回 1 (a > b)、0 (a === b)、-1 (a < b)。
 */
function normalizeVersionTag(raw) {
  return String(raw || "")
    .trim()
    .replace(/^v/i, "");
}

const channel = require("./release-channel.js");
const {compareSemver}=channel;

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x2F;/gi, "/");
}

function parseReleasesAtomLatest(atomXml) {
  const xml = String(atomXml || "");
  const entryMatch = /<entry>([\s\S]*?)<\/entry>/i.exec(xml);
  if (!entryMatch) return null;
  const entry = entryMatch[1];
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(entry);
  const linkMatch = /<link[^>]*href="([^"]+)"/i.exec(entry);
  const updatedMatch = /<updated>([\s\S]*?)<\/updated>/i.exec(entry);
  const contentMatch = /<content[^>]*>([\s\S]*?)<\/content>/i.exec(entry);

  const htmlUrl = linkMatch ? decodeHtmlEntities(linkMatch[1]).trim() : "";
  const tagMatch = /\/releases\/tag\/([^/?#]+)/i.exec(htmlUrl);
  const tagName = tagMatch ? decodeURIComponent(tagMatch[1]) : "";
  if (!tagName) return null;

  const rawContent = contentMatch ? decodeHtmlEntities(contentMatch[1]) : "";
  const plainNotes = rawContent
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    tagName,
    version: normalizeVersionTag(tagName),
    title: titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : `洛琪米 ${tagName}`,
    body: plainNotes,
    htmlUrl: htmlUrl || `${GITHUB_RELEASES_PAGE}/tag/${encodeURIComponent(tagName)}`,
    publishedAt: updatedMatch ? updatedMatch[1].trim() : "",
    source: "atom"
  };
}

function parseExpandedAssetsHtml(html, tagName) {
  const text = String(html || "");
  const escapedTag = String(tagName || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `href="(/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/${escapedTag}/([^"?#]+))"`,
    "g"
  );
  const seen = new Set();
  const assets = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    const relPath = m[1];
    const name = decodeURIComponent(m[2]);
    if (seen.has(name)) continue;
    seen.add(name);
    assets.push({
      name,
      browser_download_url: `https://github.com${relPath}`,
      size: 0
    });
  }
  return assets;
}

function parseSha256SumsText(rawText) {
  const map = {};
  const lines = String(rawText || "").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const m = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(trimmed);
    if (!m) continue;
    const hash = m[1].toLowerCase();
    const rawName = m[2].trim().replace(/^\.\//, "");
    const baseName = rawName.split(/[\\/]/).pop();
    if (baseName) map[baseName] = hash;
    if (rawName) map[rawName] = hash;
  }
  return map;
}

function computeSha256Hex(bufferOrBytes) {
  const cryptoMod = tryRequireNode("crypto");
  if (!cryptoMod) {
    throw new Error("当前环境缺少加密校验模块，无法执行完整性验证。");
  }
  const buf = Buffer.isBuffer(bufferOrBytes)
    ? bufferOrBytes
    : bufferOrBytes instanceof Uint8Array
    ? Buffer.from(bufferOrBytes.buffer, bufferOrBytes.byteOffset, bufferOrBytes.byteLength)
    : Buffer.from(bufferOrBytes);
  return cryptoMod.createHash("sha256").update(buf).digest("hex").toLowerCase();
}

function verifyBufferSha256(bufferOrBytes, expectedHex) {
  const cryptoMod = tryRequireNode("crypto");
  if (!cryptoMod) return false;
  const expected = String(expectedHex || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expected)) return false;
  const actual = computeSha256Hex(bufferOrBytes);
  const aBuf = Buffer.from(actual, "hex");
  const eBuf = Buffer.from(expected, "hex");
  if (aBuf.length !== eBuf.length) return false;
  return cryptoMod.timingSafeEqual(aBuf, eBuf);
}

/**
 * 校验解压条目的路径安全性（拒绝 .. 穿越、绝对路径、盘符、符号链接与体积炸弹）。
 */
function validateArchiveEntriesSafety(entries, opts = {}) {
  const maxTotalBytes = Number(opts.maxTotalBytes) || 900 * 1024 * 1024;
  const maxEntryCount = Number(opts.maxEntryCount) || 5000;
  if (!Array.isArray(entries)) {
    return { ok: false, reason: "压缩包条目列表无效" };
  }
  if (entries.length === 0) {
    return { ok: false, reason: "压缩包为空" };
  }
  if (entries.length > maxEntryCount) {
    return { ok: false, reason: `压缩包文件数量超限（${entries.length} > ${maxEntryCount}）` };
  }
  let totalBytes = 0;
  for (const item of entries) {
    const rawName = String(item?.name || "").replace(/\\/g, "/");
    if (!rawName || rawName.includes("\0")) {
      return { ok: false, reason: "压缩包包含非法空文件名" };
    }
    if (rawName.startsWith("/") || /^[a-zA-Z]:/.test(rawName)) {
      return { ok: false, reason: `压缩包包含绝对路径：${rawName}` };
    }
    const segs = rawName.split("/").filter(Boolean);
    if (segs.some((s) => s === "..")) {
      return { ok: false, reason: `压缩包存在路径穿越风险：${rawName}` };
    }
    if (item?.isSymlink || item?.isHardlink || item?.isDevice) {
      return { ok: false, reason: `压缩包包含不受支持的特殊链接节点：${rawName}` };
    }
    const sz = Math.max(0, Number(item?.size) || 0);
    totalBytes += sz;
    if (totalBytes > maxTotalBytes) {
      return { ok: false, reason: "压缩包解压体积超出安全上限" };
    }
  }
  return { ok: true, totalBytes, count: entries.length };
}

/**
 * 检测目标目录是否处于 Git 源码开发目录中（防止原地自更新误覆写开发源码）。
 */
function isInsideGitSourceTree(dirPath, fsModOverride = null) {
  const fsMod = fsModOverride || tryRequireNode("fs");
  const pathMod = tryRequireNode("path");
  if (!fsMod || !pathMod || !dirPath) return false;
  try {
    let cur = pathMod.resolve(String(dirPath));
    for (let depth = 0; depth < 4; depth++) {
      const hasGit = fsMod.existsSync(pathMod.join(cur, ".git"));
      const hasSrcMain = fsMod.existsSync(pathMod.join(cur, "src", "main.js"));
      const hasBuildJs = fsMod.existsSync(pathMod.join(cur, "build.js"));
      if (hasGit && (hasSrcMain || hasBuildJs)) {
        return true;
      }
      const parent = pathMod.dirname(cur);
      if (!parent || parent === cur) break;
      cur = parent;
    }
  } catch (_) {}
  return false;
}

/**
 * 默认受信任 HTTP 获取适配器（自动兼容 Obsidian requestUrl 与独立端主进程代理）。
 */
async function defaultTrustedHttpFetch(url, opts = {}) {
  const allowApi = Boolean(opts.allowApi);
  if (!isTrustedReleaseUrl(url, { allowApi })) {
    throw new Error(`拒绝访问非受信任更新地址：${url}`);
  }
  const obsidian = (() => {
    try {
      return require("obsidian");
    } catch (_) {
      return null;
    }
  })();

  if (obsidian && typeof obsidian.requestUrl === "function") {
    const res = await obsidian.requestUrl({
      url,
      method: "GET",
      headers: Object.assign(
        {
          "User-Agent": "Bangumi-Manager-Updater/1.0",
          Accept: opts.accept || "*/*"
        },
        opts.headers || {}
      ),
      throw: false
    });
    const arrBuf = res.arrayBuffer || Buffer.from(String(res.text || ""), "utf8");
    const buf = Buffer.isBuffer(arrBuf)
      ? arrBuf
      : arrBuf instanceof ArrayBuffer
      ? Buffer.from(arrBuf)
      : Buffer.from(arrBuf.buffer || arrBuf);
    return {
      status: Number(res.status) || 0,
      text: typeof res.text === "string" ? res.text : buf.toString("utf8"),
      buffer: buf,
      headers: res.headers || {}
    };
  }

  if (typeof fetch === "function") {
    let currentUrl = url;
    for (let hop = 0; hop < 6; hop++) {
      if (!isTrustedReleaseUrl(currentUrl, { allowApi: hop === 0 && allowApi })) {
        throw new Error(`重定向目标不在受信任域名白名单内：${currentUrl}`);
      }
      const resp = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: Object.assign(
          {
            "User-Agent": "Bangumi-Manager-Updater/1.0",
            Accept: opts.accept || "*/*"
          },
          opts.headers || {}
        )
      });
      if (resp.status >= 300 && resp.status < 400 && resp.headers.get("location")) {
        const next = new URL(resp.headers.get("location"), currentUrl).href;
        currentUrl = next;
        continue;
      }
      const ab = await resp.arrayBuffer();
      const buf = Buffer.from(ab);
      return {
        status: resp.status,
        text: buf.toString("utf8"),
        buffer: buf,
        headers: Object.fromEntries(resp.headers.entries())
      };
    }
    throw new Error("下载重定向次数过多，已中止更新。");
  }

  throw new Error("当前运行环境不支持网络请求。");
}

/**
 * 双源检测 GitHub 最新版本：优先 API，命中 403/429 或异常时自动无缝回退至 releases.atom + expanded_assets。
 */
async function checkLatestRelease(options = {}) {
  const currentVersion = normalizeVersionTag(options.currentVersion || "0.0.0");
  const httpFetch = typeof options.httpFetch === "function" ? options.httpFetch : defaultTrustedHttpFetch;

  const release=await channel.latest(currentVersion,httpFetch,parseReleasesAtomLatest,parseExpandedAssetsHtml);
  const cmp = compareSemver(release.version, currentVersion);
  return {
    ...release,
    currentVersion,
    hasUpdate: cmp > 0,
    isAhead: cmp < 0
  };
}

/**
 * 筛选独立桌面端更新包：已安装版优先匹配 NSIS Setup 安装器，绿色便携版优先匹配便携 .zip。
 */
function selectDesktopUpdateAsset(assets, installKind = "portable") {
  const list = Array.isArray(assets) ? assets : [];
  const setupAsset = list.find((a) => /^(?:Roxymi|Bangumi-Manager)-Setup-.*win-x64\.exe$/i.test(String(a?.name || "")));
  const portableZip = list.find((a) => /^(?:Roxymi|Bangumi-Manager)-.*win-x64\.zip$/i.test(String(a?.name || "")));
  const checksumAsset = list.find((a) => /^SHA256SUMS\.txt$/i.test(String(a?.name || "")));

  const preferred =
    installKind === "installed" ? setupAsset || null : portableZip || null;

  return {
    preferred,
    setupAsset: setupAsset || null,
    portableZip: portableZip || null,
    checksumAsset: checksumAsset || null,
    mode: preferred && /\.exe$/i.test(preferred.name) ? "installer" : preferred ? "portable-zip" : "manual"
  };
}

function formatBackupStamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(
    d.getMinutes()
  )}${pad(d.getSeconds())}`;
}

/**
 * Obsidian 插件端：一键原地升级 main.js + manifest.json（强制校验、自动备份与回滚、绝不触碰 data.json）。
 */
async function performObsidianPluginUpdate(options = {}) {
  const fsMod = options.fsMod || tryRequireNode("fs");
  const pathMod = options.pathMod || tryRequireNode("path");
  if (!fsMod || !pathMod) {
    throw new Error("移动端暂不支持插件内自动覆写文件，请通过 Obsidian 社区插件或手动下载覆盖更新。");
  }

  const app = options.app;
  const plugin = options.plugin;
  const onProgress = typeof options.onProgress === "function" ? options.onProgress : () => {};
  const httpFetch = typeof options.httpFetch === "function" ? options.httpFetch : defaultTrustedHttpFetch;

  const pluginId = String(options.pluginId || plugin?.manifest?.id || "bangumi-manager").trim();
  const currentVersion = normalizeVersionTag(options.currentVersion || plugin?.manifest?.version || "0.0.0");

  let pluginDir = String(options.pluginDir || "").trim();
  if (!pluginDir) {
    const basePath =
      typeof app?.vault?.adapter?.getBasePath === "function"
        ? app.vault.adapter.getBasePath()
        : app?.vault?.adapter?.basePath || "";
    const configDir = String(app?.vault?.configDir || ".obsidian").trim();
    if (!basePath) {
      throw new Error("无法定位本地插件目录，请手动前往 GitHub Releases 下载更新。");
    }
    pluginDir = pathMod.join(basePath, configDir, "plugins", pluginId);
  }

  if (isInsideGitSourceTree(pluginDir, fsMod)) {
    throw new Error("检测到当前处于 Git 源码开发目录，已拦截原地覆盖以防冲掉未提交改动，请改用构建脚本更新。");
  }
  if (!fsMod.existsSync(pluginDir)) {
    throw new Error(`未找到插件安装目录：${pluginDir}`);
  }

  onProgress({ phase: "checking", percent: 10, message: "正在获取最新版本信息…" });
  const release = options.releaseInfo || (await checkLatestRelease({ currentVersion, httpFetch }));

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const mainAsset = assets.find((a) => a.name === "main.js");
  const manifestAsset = assets.find((a) => a.name === "manifest.json");
  const checksumAsset = assets.find((a) => /^SHA256SUMS\.txt$/i.test(a.name));

  if (!mainAsset || !manifestAsset) {
    throw new Error(`发行版 ${release.tagName} 缺少 main.js 或 manifest.json，请稍后重试或手动下载。`);
  }
  if (!isTrustedReleaseUrl(mainAsset.browser_download_url) || !isTrustedReleaseUrl(manifestAsset.browser_download_url)) {
    throw new Error("更新包下载地址未通过受信任 GitHub 域名校验，已中止更新。");
  }

  if (!channel.eligible(release.tagName,currentVersion.includes("-beta.")) ||
      compareSemver(release.tagName,currentVersion)<=0 ||
      ![mainAsset,manifestAsset,checksumAsset].every(a=>channel.validAsset(release,a))) {
    throw Error("更新来源、版本或 SHA-256 清单无效，已保留本地文件。");
  }
  let checksums = null;
  if (checksumAsset && isTrustedReleaseUrl(checksumAsset.browser_download_url)) {
    onProgress({ phase: "checking", percent: 20, message: "正在读取官方 SHA-256 校验清单…" });
    try {
      const csRes = await httpFetch(checksumAsset.browser_download_url);
      if (csRes && csRes.status >= 200 && csRes.status < 300) {
        checksums = parseSha256SumsText(csRes.text);
      }
    } catch (_) {}
  }

  onProgress({ phase: "downloading", percent: 35, message: `正在下载 manifest.json (${release.version})…` });
  const manRes = await httpFetch(manifestAsset.browser_download_url);
  if (!manRes || manRes.status < 200 || manRes.status >= 300) {
    throw new Error(`下载 manifest.json 失败（HTTP ${manRes?.status || 0}）`);
  }

  onProgress({ phase: "downloading", percent: 62, message: `正在下载 main.js (${release.version})…` });
  const mainRes = await httpFetch(mainAsset.browser_download_url);
  if (!mainRes || mainRes.status < 200 || mainRes.status >= 300) {
    throw new Error(`下载 main.js 失败（HTTP ${mainRes?.status || 0}）`);
  }

  onProgress({ phase: "verifying", percent: 78, message: "正在校验文件完整性与插件清单…" });
  if (!checksums) throw Error("未取得 SHA-256 校验清单，已停止更新。");
  {
    if (!checksums["main.js"] || !verifyBufferSha256(mainRes.buffer, checksums["main.js"])) {
      throw new Error("main.js 的 SHA-256 完整性校验未通过，已中止更新且未改动本地文件。");
    }
    if (!checksums["manifest.json"] || !verifyBufferSha256(manRes.buffer, checksums["manifest.json"])) {
      throw new Error("manifest.json 的 SHA-256 完整性校验未通过，已中止更新且未改动本地文件。");
    }
  }

  let parsedMan;
  try {
    parsedMan = JSON.parse(manRes.buffer.toString("utf8").replace(/^\uFEFF/, ""));
  } catch (_) {
    throw new Error("下载的 manifest.json 格式损坏，已中止更新。");
  }
  if (!parsedMan || parsedMan.id !== pluginId || parsedMan.version !== normalizeVersionTag(release.tagName)) {
    throw new Error("下载的 manifest.json 插件标识与当前插件不匹配，已中止更新。");
  }
  if (!options.allowSmallTestPayload && mainRes.buffer.length < 50 * 1024) {
    throw new Error("下载的 main.js 文件体积异常偏小，已中止更新。");
  }

  onProgress({ phase: "installing", percent: 88, message: "正在备份旧版本并原地更新（保留 data.json）…" });

  const mainPath = pathMod.join(pluginDir, "main.js");
  const manPath = pathMod.join(pluginDir, "manifest.json");
  const backupRoot = pathMod.join(pluginDir, ".update-backup");
  const backupDir = pathMod.join(backupRoot, formatBackupStamp());
  fsMod.mkdirSync(backupDir, { recursive: true });

  const hadOldMain = fsMod.existsSync(mainPath);
  const hadOldMan = fsMod.existsSync(manPath);
  if (hadOldMain) fsMod.copyFileSync(mainPath, pathMod.join(backupDir, "main.js"));
  if (hadOldMan) fsMod.copyFileSync(manPath, pathMod.join(backupDir, "manifest.json"));

  // 滚动保留最近 3 份更新前备份
  try {
    const dirs = fsMod
      .readdirSync(backupRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    while (dirs.length > 3) {
      const oldest = dirs.shift();
      fsMod.rmSync(pathMod.join(backupRoot, oldest), { recursive: true, force: true });
    }
  } catch (_) {}

  const mainTmp = `${mainPath}.update-tmp`;
  const manTmp = `${manPath}.update-tmp`;
  try {
    fsMod.writeFileSync(mainTmp, mainRes.buffer);
    fsMod.writeFileSync(manTmp, manRes.buffer);
    fsMod.renameSync(mainTmp, mainPath);
    fsMod.renameSync(manTmp, manPath);
  } catch (err) {
    // 原子回滚，确保本地插件立即可恢复
    try {
      if (fsMod.existsSync(mainTmp)) fsMod.unlinkSync(mainTmp);
      if (fsMod.existsSync(manTmp)) fsMod.unlinkSync(manTmp);
      if (hadOldMain && fsMod.existsSync(pathMod.join(backupDir, "main.js"))) {
        fsMod.copyFileSync(pathMod.join(backupDir, "main.js"), mainPath);
      }
      if (hadOldMan && fsMod.existsSync(pathMod.join(backupDir, "manifest.json"))) {
        fsMod.copyFileSync(pathMod.join(backupDir, "manifest.json"), manPath);
      }
    } catch (_) {}
    throw new Error(`写入更新文件失败，已自动回滚至旧版：${err?.message || err}`);
  }

  onProgress({ phase: "done", percent: 100, message: `已升级至 v${parsedMan.version}，个人数据与配置完整保留。` });

  const canHotReload = Boolean(
    app?.plugins &&
      typeof app.plugins.disablePlugin === "function" &&
      typeof app.plugins.enablePlugin === "function"
  );

  return {
    ok: true,
    fromVersion: currentVersion,
    toVersion: normalizeVersionTag(parsedMan.version),
    verifiedBySha256: Boolean(checksums && checksums["main.js"]),
    backupDir,
    canHotReload,
    releaseUrl: release.htmlUrl
  };
}

module.exports = {
  GITHUB_OWNER,
  GITHUB_REPO,
  GITHUB_RELEASES_PAGE,
  GITHUB_LATEST_API_URL,
  GITHUB_RELEASES_ATOM_URL,
  isTrustedReleaseUrl,
  normalizeVersionTag,
  compareSemver,
  parseReleasesAtomLatest,
  parseExpandedAssetsHtml,
  parseSha256SumsText,
  computeSha256Hex,
  verifyBufferSha256,
  validateArchiveEntriesSafety,
  isInsideGitSourceTree,
  checkLatestRelease,
  selectDesktopUpdateAsset,
  performObsidianPluginUpdate
};
