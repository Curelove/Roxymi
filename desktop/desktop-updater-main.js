"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const zlib = require("zlib");
const { spawn } = require("child_process");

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

function normalizeVersionTag(raw) {
  return String(raw || "")
    .trim()
    .replace(/^v/i, "");
}

const channel = require(fs.existsSync(path.join(__dirname,"release-channel.js")) ? "./release-channel.js" : "../src/release-channel.js");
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
  for (const line of String(rawText || "").split(/\r?\n/)) {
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

function verifyFileSha256Sync(filePath, expectedHex) {
  const expected = String(expectedHex || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expected)) return false;
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(filePath, "r");
  try {
    const chunk = Buffer.alloc(1024 * 1024);
    while (true) {
      const n = fs.readSync(fd, chunk, 0, chunk.length, null);
      if (n <= 0) break;
      hash.update(n === chunk.length ? chunk : chunk.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
  const actual = hash.digest("hex").toLowerCase();
  const aBuf = Buffer.from(actual, "hex");
  const eBuf = Buffer.from(expected, "hex");
  return aBuf.length === eBuf.length && crypto.timingSafeEqual(aBuf, eBuf);
}

function isInsideGitSourceTree(dirPath) {
  if (!dirPath) return false;
  try {
    let cur = path.resolve(String(dirPath));
    for (let i = 0; i < 4; i++) {
      if (
        fs.existsSync(path.join(cur, ".git")) &&
        (fs.existsSync(path.join(cur, "src", "main.js")) || fs.existsSync(path.join(cur, "build.js")))
      ) {
        return true;
      }
      const parent = path.dirname(cur);
      if (!parent || parent === cur) break;
      cur = parent;
    }
  } catch (_) {}
  return false;
}

function detectDesktopInstallEnv(appDir, execPath) {
  const exeDir = execPath ? path.dirname(path.resolve(execPath)) : "";
  const isDev = isInsideGitSourceTree(appDir) || /electron\.exe$/i.test(path.basename(execPath || ""));
  if (isDev) {
    return {
      installKind: "dev",
      canSelfUpdate: false,
      installDir: exeDir,
      execPath: execPath || "",
      reason: "当前处于本地源码开发环境，请使用构建命令更新。"
    };
  }
  let hasUninstaller = false;
  try {
    hasUninstaller = fs.readdirSync(exeDir).some((n) => /^uninstall.*\.exe$|^unins\d+\.exe$/i.test(n));
  } catch (_) {}
  return {
    installKind: hasUninstaller ? "installed" : "portable",
    canSelfUpdate: true,
    installDir: exeDir,
    execPath: execPath || "",
    reason: ""
  };
}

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

/**
 * 纯 Node 内置零外部依赖安全 ZIP 解压器（支持 Store=0 / Deflate=8）：
 * 拒绝符号链接、绝对路径、.. 路径穿越及总解压体积炸弹（上限 900 MB）。
 */
function safeExtractZipBufferSync(zipBuf, destDir, opts = {}) {
  const maxTotalBytes = Number(opts.maxTotalBytes) || 900 * 1024 * 1024;
  const maxEntries = Number(opts.maxEntries) || 5000;

  if (!Buffer.isBuffer(zipBuf) || zipBuf.length < 22) {
    throw new Error("压缩包数据不完整或格式错误。");
  }

  // Locate End of Central Directory (EOCD 0x06054b50)
  let eocdOffset = -1;
  const searchStart = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= searchStart; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("未找到有效的 ZIP 中央目录尾记录。");
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  if (totalEntries === 0 || totalEntries > maxEntries) {
    throw new Error(`压缩包条目数异常（${totalEntries}）。`);
  }

  const rootAbs = path.resolve(destDir);
  fs.mkdirSync(rootAbs, { recursive: true });

  let cursor = cdOffset;
  let totalWritten = 0;
  let extractedFiles = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > zipBuf.length || zipBuf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error("ZIP 中央目录头损坏。");
    }
    const method = zipBuf.readUInt16LE(cursor + 10);
    const compSize = zipBuf.readUInt32LE(cursor + 20);
    const uncompSize = zipBuf.readUInt32LE(cursor + 24);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const extAttr = zipBuf.readUInt32LE(cursor + 38);
    const localHeaderOffset = zipBuf.readUInt32LE(cursor + 42);
    const rawName = zipBuf.subarray(cursor + 46, cursor + 46 + nameLen).toString("utf8");
    cursor += 46 + nameLen + extraLen + commentLen;

    // Unix symlink check
    const unixMode = (extAttr >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      throw new Error(`压缩包包含禁止的符号链接：${rawName}`);
    }

    const normName = rawName.replace(/\\/g, "/");
    if (!normName || normName.includes("\0") || normName.startsWith("/") || /^[a-zA-Z]:/.test(normName)) {
      throw new Error(`压缩包包含非法路径：${rawName}`);
    }
    const segs = normName.split("/").filter(Boolean);
    if(segs.some(s=>s.includes(":")||/[. ]$/.test(s)&&s!==".."||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(s))) throw Error("ZIP 包含无效 Windows 文件名");
    if (segs.some((s) => s === ".." || s === ".")) {
      throw new Error(`压缩包存在路径穿越风险：${rawName}`);
    }

    const outPath = path.resolve(rootAbs, ...segs);
    if (outPath !== rootAbs && !outPath.startsWith(rootAbs + path.sep)) {
      throw new Error(`解压目标越界：${rawName}`);
    }

    if (normName.endsWith("/")) {
      fs.mkdirSync(outPath, { recursive: true });
      continue;
    }

    totalWritten += uncompSize;
    if (totalWritten > maxTotalBytes) {
      throw new Error("压缩包解压体积超过安全上限，已中止。");
    }

    if (localHeaderOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`本地文件头损坏：${rawName}`);
    }
    const lfNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const lfExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lfNameLen + lfExtraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compSize);

    let fileData;
    if (method === 0) {
      fileData = compData;
    } else if (method === 8) {
      fileData = zlib.inflateRawSync(compData, { maxOutputLength: Math.min(maxTotalBytes, 512 * 1024 * 1024) });
    } else {
      throw new Error(`不支持的 ZIP 压缩方式 (${method})：${rawName}`);
    }

    if(fileData.length!==uncompSize)throw Error("ZIP 文件长度不匹配。");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, fileData, {flag:"wx"});
    extractedFiles += 1;
  }

  return { extractedFiles, totalWritten };
}

/**
 * 通过 Electron net.request 执行带多跳受信任白名单校验的流式下载/文本抓取。
 */
function trustedNetRequest(netMod, startUrl, opts = {}) {
  const allowApi = Boolean(opts.allowApi);
  const destFile = opts.destFile ? path.resolve(opts.destFile) : "";
  const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
  const maxHops = 6;

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(val);
    };

    const runHop = (url, hop) => {
      if (hop > maxHops) {
        finish(new Error("更新下载重定向次数过多，已中止。"));
        return;
      }
      if (!isTrustedReleaseUrl(url, { allowApi: hop === 0 && allowApi })) {
        finish(new Error(`拒绝访问非受信任域名：${url}`));
        return;
      }

      const req = netMod.request({
        url,
        method: "GET",
        redirect: "manual"
      });
      req.setHeader("User-Agent", "Bangumi-Manager-Desktop-Updater/1.0");
      if (opts.accept) req.setHeader("Accept", opts.accept);

      const timer = setTimeout(() => {
        try {
          req.abort();
        } catch (_) {}
        finish(new Error("连接 GitHub 超时，请检查网络或代理设置后重试。"));
      }, opts.timeoutMs || 45000);

      req.on("redirect", (statusCode, _method, redirectUrl) => {
        clearTimeout(timer);
        if (!redirectUrl || !isTrustedReleaseUrl(redirectUrl, { allowApi: false })) {
          try {
            req.abort();
          } catch (_) {}
          finish(new Error(`下载重定向目标不在受信任 GitHub 白名单内：${redirectUrl}`));
          return;
        }
        try {
          req.abort();
        } catch (_) {}
        runHop(redirectUrl, hop + 1);
      });

      req.on("response", (res) => {
        const status = res.statusCode || 0;
        const loc = res.headers?.location;
        const locUrl = Array.isArray(loc) ? loc[0] : loc;
        if (status >= 300 && status < 400 && locUrl) {
          clearTimeout(timer);
          const next = new URL(locUrl, url).href;
          runHop(next, hop + 1);
          return;
        }

        const totalHeader = res.headers?.["content-length"];
        const totalBytes = parseInt(Array.isArray(totalHeader) ? totalHeader[0] : totalHeader || "0", 10) || 0;
        let downloadedBytes = 0;

        if (destFile && status >= 200 && status < 300) {
          fs.mkdirSync(path.dirname(destFile), { recursive: true });
          const ws = fs.createWriteStream(destFile,{flags:"wx"});
          res.on("data", (chunk) => {
            downloadedBytes += chunk.length;
            if(downloadedBytes>600*1024*1024){ws.destroy();finish(Error("更新包过大"));req.abort();return}
            timer.refresh();
            if(!ws.write(chunk)){res.pause();ws.once("drain",()=>res.resume())}
            if (onProgress) onProgress({ downloadedBytes, totalBytes });
          });
          res.on("end", () => {
            clearTimeout(timer);
            ws.end(() => finish(null, { status, filePath: destFile, bytes: downloadedBytes }));
          });
          res.on("error", (err) => {
            clearTimeout(timer);
            ws.destroy();
            finish(err);
          });
          ws.on("error", (err) => {
            clearTimeout(timer);
            finish(err);
          });
          return;
        }

        const chunks = [];
        res.on("data", (chunk) => {
          downloadedBytes += chunk.length;
          if(downloadedBytes>8*1024*1024){finish(Error("发布信息过大"));req.abort();return}
          chunks.push(chunk);
        });
        res.on("end", () => {
          clearTimeout(timer);
          const buf = Buffer.concat(chunks);
          finish(null, { status, buffer: buf, text: buf.toString("utf8"), headers: res.headers || {} });
        });
        res.on("error", (err) => {
          clearTimeout(timer);
          finish(err);
        });
      });

      req.on("error", (err) => {
        clearTimeout(timer);
        finish(err);
      });

      req.end();
    };

    runHop(startUrl, 0);
  });
}

async function checkDesktopUpdate({ netMod, currentVersion, installKind }) {
  const curVer = normalizeVersionTag(currentVersion || "0.0.0");
  const release=await channel.latest(curVer,(url,opts)=>trustedNetRequest(netMod,url,opts),parseReleasesAtomLatest,parseExpandedAssetsHtml);
  const pick = selectDesktopUpdateAsset(release.assets, installKind);
  const cmp = compareSemver(release.version, curVer);
  return {
    ...release,
    currentVersion: curVer,
    hasUpdate: cmp > 0,
    isAhead: cmp < 0,
    selectedAsset: pick.preferred,
    checksumAsset: pick.checksumAsset,
    updateMode: pick.mode
  };
}

// A verified download is inert until a second, explicit user action.
async function prepareUpdate({netMod,release,installEnv,cacheDir,onProgress=()=>{}}){
 if(!installEnv.canSelfUpdate||!release?.hasUpdate||compareSemver(release.version,release.currentVersion)<=0)
  throw Error("当前没有可用的升级。");
 const {preferred:asset,checksumAsset,mode}=selectDesktopUpdateAsset(release.assets,installEnv.installKind);
 if(!channel.validAsset(release,asset)||!channel.validAsset(release,checksumAsset)||
    !asset.name.includes("-"+(mode==="installer"?"":"v")+release.version+"-win-x64."))
  throw Error("没有与此安装方式匹配的更新包或校验清单。");
 onProgress({phase:"checking",percent:4,message:"正在获取校验清单…"});
 const list=await trustedNetRequest(netMod,checksumAsset.browser_download_url,{timeoutMs:20000});
 const expected=list.status===200&&parseSha256SumsText(list.text)[asset.name];
 if(!expected)throw Error("缺少 SHA-256 校验值，下载已停止。");
 const cache=path.join(cacheDir,expected);
 fs.mkdirSync(cache,{recursive:true});
 const dlPath=path.join(cache,asset.name);
 if(!fs.existsSync(dlPath)||!verifyFileSha256Sync(dlPath,expected)){
  const tmp=dlPath+"."+crypto.randomUUID()+".part";
  try{
   let prev=-1;
   const resp=await trustedNetRequest(netMod,asset.browser_download_url,{destFile:tmp,timeoutMs:90000,
    onProgress({downloadedBytes,totalBytes}){
     const percent=Math.min(95,5+Math.round(90*downloadedBytes/(totalBytes||asset.size||500000000)));
     if(percent===prev)return;
     prev=percent;
     onProgress({phase:"downloading",percent,message:"正在下载  "+(downloadedBytes/1048576).toFixed(1)+" MB"+(totalBytes?" / "+(totalBytes/1048576).toFixed(1)+" MB":"")})
    }});
   if(resp.status!==200||(asset.size&&resp.bytes!==asset.size))throw Error("下载不完整，请重试。");
   onProgress({phase:"verifying",percent:97,message:"正在校验更新包…"});
   if(!verifyFileSha256Sync(tmp,expected))throw Error("更新包 SHA-256 校验失败，已保留当前版本。");
   fs.renameSync(tmp,dlPath)
  }finally{try{fs.unlinkSync(tmp)}catch(_){}}
 }
 return {release,mode,dlPath,expected,installEnv}
}

async function applyPrepared(prepared,requestAppQuit){
 if(!prepared)throw Error("请先下载并校验更新包。");
 const {release,mode,dlPath,expected,installEnv}=prepared;
 if(!verifyFileSha256Sync(dlPath,expected))throw Error("下载文件已变更，请重新检查更新。");
 const workDir=fs.mkdtempSync(path.join(os.tmpdir(),"roxymi-switch-"));
 const waitForExit=[
  "$ErrorActionPreference = 'Stop'",
  "$pidToWait = "+process.pid,
  "Wait-Process -Id $pidToWait -Timeout 60 -ErrorAction SilentlyContinue",
  "if(Get-Process -Id $pidToWait -ErrorAction SilentlyContinue){exit 1}",
  "Start-Sleep -Milliseconds 450"
 ];
 if(mode==="installer"){
  const lines=waitForExit.concat([
   "$setup = '"+dlPath.replace(/'/g,"''")+"'",
   "$target = '"+installEnv.installDir.replace(/'/g,"''")+"'",
   "if ((Get-FileHash -LiteralPath $setup).Hash -ne '"+expected+"'){exit 2}",
   "$job=Start-Process -FilePath $setup -ArgumentList @('/S','/currentuser',('/D='+$target)) -WindowStyle Hidden -PassThru -Wait",
   "if($job.ExitCode -eq 0){Start-Process -FilePath (Join-Path $target 'Bangumi-Manager.exe')}"
  ]);
  await launchSwap(lines);
  requestAppQuit();
  return {ok:true,mode,version:release.version}
 }
  // Portable ZIP mode: zero-traversal safe extraction + post-exit atomic swapper with rollback

  const stageDir = path.join(workDir, "extracted");
  const zipBuf = fs.readFileSync(dlPath);
  safeExtractZipBufferSync(zipBuf, stageDir);

  let payloadRoot = stageDir;
  const subEntries = fs.readdirSync(stageDir, { withFileTypes: true }).filter((e) => e.isDirectory());
  if (subEntries.length === 1 && fs.existsSync(path.join(stageDir, subEntries[0].name, "Bangumi-Manager.exe"))) {
    payloadRoot = path.join(stageDir, subEntries[0].name);
  }
  const stagedPkgJsonPath = path.join(payloadRoot, "resources", "app", "package.json");
  if (!fs.existsSync(path.join(payloadRoot, "Bangumi-Manager.exe")) || !fs.existsSync(stagedPkgJsonPath)) {
    fs.rmSync(workDir, { recursive: true, force: true });
    throw new Error("解压后的更新包缺少主程序或应用清单，已中止更新。");
  }
  const stagedPkg = JSON.parse(fs.readFileSync(stagedPkgJsonPath, "utf8").replace(/^\uFEFF/, ""));
  if (stagedPkg.name !== "bangumi-manager-desktop" || stagedPkg.version !== release.version) {
    fs.rmSync(workDir, { recursive: true, force: true });
    throw new Error("更新包清单标识不匹配，已中止更新。");
  }

  const installDir = installEnv.installDir;
  const backupRoot = path.join(installDir, ".update-backup");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(backupRoot, stamp);
  const psLines=waitForExit.concat([
    "$src = '"+payloadRoot.replace(/'/g,"''")+"'",
    "$dst = '"+installDir.replace(/'/g,"''")+"'",
    "$bak = '"+backupDir.replace(/'/g,"''")+"'",
    "$paths = @()",
    "try {",
    "  foreach($item in (Get-ChildItem -LiteralPath $src -Recurse -File)){",
    "    $name=$item.FullName.Substring($src.Length+1)",
    "    $to=Join-Path $dst $name",
    "    $save=Join-Path $bak $name",
    "    if(Test-Path -LiteralPath $to){[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($save))|Out-Null;[IO.File]::Copy($to,$save)}",
    "    $paths+=$name",
    "    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($to))|Out-Null",
    "    [IO.File]::Copy($item.FullName,$to,$true)",
    "  }",
    "} catch {",
    "  foreach($name in $paths){$save=Join-Path $bak $name; $to=Join-Path $dst $name; if(Test-Path -LiteralPath $save){[IO.File]::Copy($save,$to,$true)}else{[IO.File]::Delete($to)}}",
    "} finally {",
    "  Start-Process -FilePath (Join-Path $dst 'Bangumi-Manager.exe')",
    "}"
  ]);
  await launchSwap(psLines);
  requestAppQuit();
  return {ok:true,mode,version:release.version}
}
function launchSwap(lines){
 return new Promise((resolve,reject)=>{
  const child=spawn(path.join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe"),
   ["-NoProfile","-NonInteractive","-WindowStyle","Hidden","-Command",lines.join("\r\n")],
   {detached:true,stdio:"ignore",windowsHide:true,cwd:os.tmpdir()});
  child.once("error",reject);child.once("spawn",()=>{child.unref();resolve()})
 })
}

module.exports = {
  GITHUB_RELEASES_PAGE,
  isTrustedReleaseUrl,
  normalizeVersionTag,
  compareSemver,
  parseReleasesAtomLatest,
  parseExpandedAssetsHtml,
  parseSha256SumsText,
  verifyFileSha256Sync,
  isInsideGitSourceTree,
  detectDesktopInstallEnv,
  selectDesktopUpdateAsset,
  safeExtractZipBufferSync,
  checkDesktopUpdate,
  prepareUpdate,applyPrepared
};
