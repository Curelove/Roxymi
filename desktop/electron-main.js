"use strict";

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain: electronIpc,
  safeStorage,
  protocol,
  dialog,
  shell,
  clipboard,
  nativeImage,
  nativeTheme,
  session,
  screen,
  net
} = require("electron");
const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");
const { createWindowBehavior, preferences, APP_ID, isolateDesktopPages } = require("./window-behavior.js");
const desktopUpdater = require("./desktop-updater-main.js");

/* ==================== CLI Args & UserData Isolation ==================== */

function parseCliArgs(argv) {
  const res = {
    userDataDir: "",
    vaultPath: String(process.env.BM_DESKTOP_VAULT || "").trim(),
    forceOnboarding: false,
    testInactive: process.env.BM_DESKTOP_TEST_INACTIVE === "1"
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i] || "");
    if (arg.startsWith("--user-data-dir=")) {
      res.userDataDir = arg.slice("--user-data-dir=".length).trim();
    } else if (arg === "--user-data-dir" && argv[i + 1]) {
      res.userDataDir = String(argv[++i]).trim();
    } else if (arg.startsWith("--vault=")) {
      res.vaultPath = arg.slice("--vault=".length).trim();
    } else if (arg === "--vault" && argv[i + 1]) {
      res.vaultPath = String(argv[++i]).trim();
    } else if (arg === "--onboarding") {
      res.forceOnboarding = true;
    } else if (arg === "--test-inactive") {
      res.testInactive = true;
    }
  }
  return res;
}

const CLI_OPTS = parseCliArgs(process.argv);
if (CLI_OPTS.userDataDir) {
  const resolvedUserData = path.resolve(CLI_OPTS.userDataDir);
  fs.mkdirSync(resolvedUserData, { recursive: true });
  app.setPath("userData", resolvedUserData);
} else if (process.platform === "win32") {
  // Keep production userData under %APPDATA%\bangumi-manager-desktop
  app.setPath("userData", path.join(app.getPath("appData"), "bangumi-manager-desktop"));
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

/* ==================== Privileged Schemes (Before app.whenReady) ==================== */

protocol.registerSchemesAsPrivileged([
  {
    scheme: "bm-vault",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  },
  {
    scheme: "bm-fs",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);

/* ==================== State & Config Helpers ==================== */

let mainWindow = null;
let windowBehavior = null;
let pendingShow = false;
let capsuleWindow = null;
let activeVaultPath = "";
let allowMainWindowClose = false;
let cachedObsidianInstalled = null;

function detectObsidianInstalled() {
  if (cachedObsidianInstalled !== null) return cachedObsidianInstalled;
  const candidates = [];
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || "";
    const programFiles = process.env.ProgramFiles || "C:\\Program Files";
    const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    if (localAppData) {
      candidates.push(
        path.join(localAppData, "Obsidian", "Obsidian.exe"),
        path.join(localAppData, "Programs", "Obsidian", "Obsidian.exe")
      );
    }
    candidates.push(
      path.join(programFiles, "Obsidian", "Obsidian.exe"),
      path.join(programFilesX86, "Obsidian", "Obsidian.exe")
    );
  } else if (process.platform === "darwin") {
    candidates.push("/Applications/Obsidian.app");
  } else {
    candidates.push("/usr/bin/obsidian", "/usr/local/bin/obsidian", "/opt/Obsidian/obsidian");
  }
  cachedObsidianInstalled = candidates.some((p) => {
    try {
      return Boolean(p) && fs.existsSync(p);
    } catch (_) {
      return false;
    }
  });
  return cachedObsidianInstalled;
}

function getBundledAssetsRoot() {
  const candidates = [
    path.join(__dirname, "resources", "assets"),
    process.resourcesPath ? path.join(process.resourcesPath, "assets") : "",
    path.join(__dirname, "..", "assets")
  ].filter(Boolean);
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return path.resolve(dir);
      }
    } catch (_) {}
  }
  return "";
}

function getAppIconPath() {
  const candidates = [
    path.join(__dirname, "resources", "app.ico"),
    process.resourcesPath ? path.join(process.resourcesPath, "app.ico") : "",
    path.join(__dirname, "app.ico")
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        return path.resolve(p);
      }
    } catch (_) {}
  }
  return "";
}

const ALLOWED_EXTERNAL_URI_RE = /^(?:https?:|obsidian:|ani:|animeko:|kazumi:|bilibili:|bilibilihd:|vlc:|vlc-x-callback:|mpv:|infuse:|nplayer-(?:https?|ftp|smb|webdav):|dandanplay:|potplayer:|iina:|kodi:|steam:|com\.epicgames\.launcher:|uplay:|goggalaxy:|xbox:|genshinimpact:|honkaistarrail:|zenless:|arknights:|wutheringwaves:|bluearchive:|taptap:|shortcuts:|magnet:)/i;

function isAllowedExternalUri(rawUrl) {
  const clean = String(rawUrl || "").trim();
  if (!clean || /[\x00-\x1F\x7F]/.test(clean)) return "";
  if (!ALLOWED_EXTERNAL_URI_RE.test(clean)) return "";
  return clean;
}

function validateLocalShellPath(rawPath, opts = {}) {
  if (typeof rawPath !== "string") return "";
  const clean = rawPath.trim();
  if (!clean || /[\x00-\x1F\x7F]/.test(clean)) return "";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(clean)) return "";
  let norm = "";
  try {
    norm = path.normalize(clean);
  } catch (_) {
    return "";
  }
  if (!norm || !path.isAbsolute(norm)) return "";
  if (opts.disallowUnc && norm.startsWith("\\\\")) return "";
  if (opts.requireExists !== false) {
    try {
      if (!fs.existsSync(norm)) return "";
    } catch (_) {
      return "";
    }
  }
  return norm;
}

function getAppConfigPath() {
  return path.join(app.getPath("userData"), "config.json");
}

function readAppConfig() {
  const cfgPath = getAppConfigPath();
  const defaults = { lastVaultPath: "", recentVaults: [], themeMode: "system" };
  try {
    if (!fs.existsSync(cfgPath)) return defaults;
    const raw = fs.readFileSync(cfgPath, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw);
    return Object.assign(defaults, parsed && typeof parsed === "object" ? parsed : {});
  } catch (_) {
    return defaults;
  }
}

function writeAppConfig(patch, strict = false) {
  const cfgPath = getAppConfigPath();
  const next = Object.assign(readAppConfig(), patch || {});
  try {
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    const pending = cfgPath + ".new";
    fs.writeFileSync(pending, JSON.stringify(next, null, 2), "utf8");
    fs.renameSync(pending, cfgPath);
  } catch (err) { if (strict) throw err; }
  return next;
}

/* ==================== MIME & HTTP 206 Range Protocol Server ==================== */

const MIME_MAP = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mkv": "video/x-matroska",
  ".webm": "video/webm",
  ".avi": "video/x-msvideo",
  ".mov": "video/quicktime",
  ".ts": "video/mp2t",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf"
};

function getMimeType(filePath) {
  const ext = path.extname(String(filePath || "")).toLowerCase();
  return MIME_MAP[ext] || "application/octet-stream";
}

function makeCORSHeaders(extra = {}) {
  return Object.assign(
    {
      "Cache-Control": "no-store, no-transform",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Cross-Origin-Resource-Policy": "cross-origin"
    },
    extra
  );
}

function serveFileWithRange(absPath, request) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: makeCORSHeaders() });
  }
  if (!absPath || !fs.existsSync(absPath)) {
    return new Response("Not Found", { status: 404, headers: makeCORSHeaders() });
  }
  let stat;
  try {
    stat = fs.statSync(absPath);
  } catch (_) {
    return new Response("Not Found", { status: 404, headers: makeCORSHeaders() });
  }
  if (!stat.isFile()) {
    return new Response("Forbidden", { status: 403, headers: makeCORSHeaders() });
  }

  const total = stat.size;
  const mime = getMimeType(absPath);
  const rangeHeader = request.headers.get("range");

  if (request.method === "HEAD") {
    return new Response(null, {
      status: 200,
      headers: makeCORSHeaders({
        "Content-Type": mime,
        "Content-Length": String(total),
        "Accept-Ranges": "bytes"
      })
    });
  }

  if (rangeHeader) {
    const match = String(rangeHeader).trim().match(/^bytes=(\d*)-(\d*)$/i);
    if (!match) {
      return new Response("Range Not Satisfiable", {
        status: 416,
        headers: makeCORSHeaders({ "Content-Range": `bytes */${total}` })
      });
    }
    let start;
    let end;
    if (match[1] === "" && match[2] !== "") {
      const suffix = parseInt(match[2], 10);
      start = Math.max(0, total - suffix);
      end = total - 1;
    } else {
      start = parseInt(match[1], 10);
      end = match[2] !== "" ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
      return new Response("Range Not Satisfiable", {
        status: 416,
        headers: makeCORSHeaders({ "Content-Range": `bytes */${total}` })
      });
    }
    const chunkSize = end - start + 1;
    const nodeStream = fs.createReadStream(absPath, { start, end });
    const webStream = Readable.toWeb(nodeStream);
    return new Response(webStream, {
      status: 206,
      headers: makeCORSHeaders({
        "Content-Type": mime,
        "Content-Length": String(chunkSize),
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Accept-Ranges": "bytes"
      })
    });
  }

  const nodeStream = fs.createReadStream(absPath);
  const webStream = Readable.toWeb(nodeStream);
  return new Response(webStream, {
    status: 200,
    headers: makeCORSHeaders({
      "Content-Type": mime,
      "Content-Length": String(total),
      "Accept-Ranges": "bytes"
    })
  });
}

function safeResolveChild(rootDir, relSegments) {
  if (!rootDir) return "";
  const rootResolved = path.resolve(rootDir);
  if (relSegments.some((s) => s === "..")) return "";
  const target = path.resolve(rootResolved, ...relSegments);
  if (target !== rootResolved && !target.startsWith(rootResolved + path.sep)) {
    return "";
  }
  return target;
}

function registerCustomProtocols() {
  const bundledRoot = getBundledAssetsRoot();
  const personal=path.join(app.getPath("userData"),"local-assets");
  const hasLocalActor=!fs.existsSync(path.join(bundledRoot,"reading08","Roxy_F08.glb")) &&
    fs.existsSync(path.join(personal,"reading08","Roxy_F08.glb"));

  protocol.handle("bm-vault", (request) => {
    try {
      const u = new URL(request.url);
      const rawRel = decodeURIComponent(u.pathname || "").replace(/^\/+/, "");
      const segs = rawRel.split("/").filter(Boolean);
      if (activeVaultPath) {
        const candidate = safeResolveChild(activeVaultPath, segs);
        if (candidate && fs.existsSync(candidate)) {
          return serveFileWithRange(candidate, request);
        }
      }
      const pluginAssetPrefix = ".obsidian/plugins/bangumi-manager/assets/";
      if (rawRel.startsWith(pluginAssetPrefix) && bundledRoot) {
        const subSegs = rawRel.slice(pluginAssetPrefix.length).split("/").filter(Boolean);
        const bundledFile = safeResolveChild(bundledRoot, subSegs);
        if (bundledFile && fs.existsSync(bundledFile)) {
          return serveFileWithRange(bundledFile, request);
        }
      }
      return new Response("Not Found", { status: 404, headers: makeCORSHeaders() });
    } catch (_) {
      return new Response("Bad Request", { status: 400, headers: makeCORSHeaders() });
    }
  });

  protocol.handle("bm-fs", (request) => {
    try {
      const u = new URL(request.url);
      const host = String(u.hostname || "").toLowerCase();
      const decodedPath = decodeURIComponent(u.pathname || "");

      if (host === "bundled") {
        const subSegs = decodedPath.replace(/^\/+/, "").split("/").filter(Boolean);
        const actor=hasLocalActor && subSegs.length===2 && subSegs[0]==="reading08" &&
            ["Roxy_F08.glb","Roxy_Staff.glb","F07R_NoseMask.png"].includes(subSegs[1]);
          const bundledFile = safeResolveChild(actor?personal:bundledRoot, subSegs);
        return serveFileWithRange(bundledFile, request);
      }

      if (host === "unc") {
        const parts = decodedPath.replace(/^\/+/, "").split("/").filter(Boolean);
        if (parts.length < 2) {
          return new Response("Bad Request", { status: 400, headers: makeCORSHeaders() });
        }
        const uncPath = "\\\\" + parts.join("\\");
        return serveFileWithRange(uncPath, request);
      }

      // bm-fs://local/<absPath>
      let abs = decodedPath;
      if (process.platform === "win32" && /^\/[A-Za-z]:/.test(abs)) {
        abs = abs.slice(1);
      }
      return serveFileWithRange(path.normalize(abs), request);
    } catch (_) {
      return new Response("Bad Request", { status: 400, headers: makeCORSHeaders() });
    }
  });
}

/* ==================== Zero-CORS Main-Process Request Bridge ==================== */

async function executeMainRequestUrl(opts) {
  return await new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    try {
      const req = net.request({
        method: String(opts?.method || "GET").toUpperCase(),
        url: String(opts?.url || "")
      });
      const headers = opts?.headers && typeof opts.headers === "object" ? opts.headers : {};
      for (const [k, v] of Object.entries(headers)) {
        if (v !== undefined && v !== null) {
          try {
            req.setHeader(k, String(v));
          } catch (_) {}
        }
      }
      if (opts?.contentType && !headers["Content-Type"] && !headers["content-type"]) {
        try {
          req.setHeader("Content-Type", String(opts.contentType));
        } catch (_) {}
      }

      // A cold Bangumi monthly list can take 40+ seconds even when a subject loads instantly.
      // Keep the ordinary cutoff for every other URL. No renderer-provided timeout.
      const longListing = (opts?.method || "GET") === "GET" &&
        /^https:\/\/api\.bgm\.tv\/v0\/subjects\?type=2&year=\d{4}&month=(?:[1-9]|1[0-2])&sort=date&limit=50&offset=\d+$/.test(String(opts?.url));
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          req.abort();
        } catch (_) {}
        reject(new Error("Request timeout"));
      }, longListing ? 65000 : 28000);

      req.on("response", (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const buf = Buffer.concat(chunks);
          resolve({
            status: res.statusCode || 0,
            headers: res.headers || {},
            buffer: new Uint8Array(buf)
          });
        });
        res.on("error", (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err);
        });
      });

      req.on("error", (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });

      if (opts?.body !== undefined && opts?.body !== null) {
        if (typeof opts.body === "string") {
          req.write(opts.body);
        } else if (Buffer.isBuffer(opts.body)) {
          req.write(opts.body);
        } else if (ArrayBuffer.isView(opts.body)) {
          req.write(Buffer.from(opts.body.buffer, opts.body.byteOffset, opts.body.byteLength));
        } else if (opts.body instanceof ArrayBuffer) {
          req.write(Buffer.from(opts.body));
        } else {
          req.write(String(opts.body));
        }
      }
      req.end();
    } catch (err) {
      if (timer) clearTimeout(timer);
      if (!settled) reject(err);
    }
  });
}

/* ==================== IPC Registration ==================== */

function destroyCapsuleWindowSafely() {
  if (capsuleWindow && !capsuleWindow.isDestroyed()) {
    try {
      capsuleWindow.destroy();
    } catch (_) {}
  }
  capsuleWindow = null;
}

const { createSecretStore, localChannels, ownsFrame } = require("./local-access.js");
const localPage = path.join(__dirname, "app", "index.html");
const capsulePage = path.join(__dirname, "app", "capsule.html");
const isLibrary = event => ownsFrame(event, mainWindow, localPage);
function registerIpcHandlers() {
  const ipcMain = localChannels(electronIpc, isLibrary);
  const secrets = createSecretStore(safeStorage, path.join(app.getPath("userData"), "local-secrets"));
  ipcMain.handle("bm:secret-write", (_, key, token) => secrets.write(key, token));
  ipcMain.handle("bm:secret-read", (_, key) => secrets.read(key));
  ipcMain.handle("bm:secret-remove", (_, key) => secrets.remove(key));
  ipcMain.handle("bm:app-info", () => {
    return {
      version: app.getVersion(),
      electronVersion: process.versions.electron,
      userDataDir: app.getPath("userData"),
      appConfigPath: getAppConfigPath(),
      bundledAssetsRoot: getBundledAssetsRoot(),
      obsidianInstalled: detectObsidianInstalled(),
      initialVaultPath: CLI_OPTS.vaultPath,
      forceOnboarding: CLI_OPTS.forceOnboarding,
      testInactive: CLI_OPTS.testInactive,
      config: readAppConfig()
    };
  });

  ipcMain.handle("bm:window-get-state", () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { isMaximized: false, isFullScreen: false, isFocused: false };
    }
    return {
      isMaximized: mainWindow.isMaximized(),
      isFullScreen: mainWindow.isFullScreen(),
      isFocused: mainWindow.isFocused()
    };
  });

  ipcMain.handle("bm:window-minimize", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (windowBehavior) windowBehavior.minimize();
    else mainWindow.minimize();
    return true;
  });

  ipcMain.handle("bm:window-toggle-maximize", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
    return mainWindow.isMaximized();
  });

  ipcMain.handle("bm:window-close", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    mainWindow.close();
    return true;
  });

  ipcMain.handle("bm:window-preferences", (event, patch) => {
    if (!windowBehavior || !mainWindow || mainWindow.webContents !== event.sender) {
      throw new Error("Window settings unavailable");
    }
    return windowBehavior.save(patch);
  });

  ipcMain.handle("bm:app-config-update", (_ev, patch) => {
    return writeAppConfig(patch,true);
  });

  ipcMain.handle("bm:set-active-vault", (_ev, payload) => {
    const vaultPath = String(payload?.vaultPath || "").trim();
    activeVaultPath = vaultPath ? path.resolve(vaultPath) : "";
    if (!activeVaultPath || payload?.persist === false) {
      return readAppConfig();
    }
    const cur = readAppConfig();
    const recent = [activeVaultPath, ...(Array.isArray(cur.recentVaults) ? cur.recentVaults : []).filter((p) => p !== activeVaultPath)].slice(0, 8);
    return writeAppConfig({ lastVaultPath: activeVaultPath, recentVaults: recent });
  });

  ipcMain.handle("bm:request-url", async (_ev, opts) => {
    return await executeMainRequestUrl(opts);
  });

  let latest=null,prepared=null,operation=null,installing=false;
  const environment=()=>desktopUpdater.detectDesktopInstallEnv(__dirname,process.execPath);
  const progress=msg=>{if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send("bm:updater-progress",msg)};
  const serial=async fn=>{
    if(operation||installing)throw Error("正在处理另一个更新操作。");
    operation=true;
    try{return await fn()}finally{operation=null}
  };
  ipcMain.handle("bm:updater-get-env",()=>({version:app.getVersion(),releasesPage:desktopUpdater.GITHUB_RELEASES_PAGE,...environment()}));
  ipcMain.handle("bm:updater-check",()=>serial(async()=>{
    const env=environment();
    const res=await desktopUpdater.checkDesktopUpdate({netMod:net,currentVersion:app.getVersion(),installKind:env.installKind});
    if(prepared?.release.tagName!==res.tagName)prepared=null;
    latest=res;
    return {...res,installKind:env.installKind,canSelfUpdate:env.canSelfUpdate&&!!res.selectedAsset&&!!res.checksumAsset,
      ready:!!prepared,devReason:env.reason||""}
  }));
  ipcMain.handle("bm:updater-download",(_,version)=>serial(async()=>{
    if(!latest||latest.version!==version)throw Error("请重新检查更新。");
    prepared=await desktopUpdater.prepareUpdate({netMod:net,release:latest,installEnv:environment(),
      cacheDir:path.join(app.getPath("userData"),"updates"),onProgress:progress});
    return {ready:true,version:latest.version}
  }));
  ipcMain.handle("bm:updater-install",(_,version)=>serial(async()=>{
    if(!prepared||prepared.release.version!==version)throw Error("请先下载此版本。");
    return desktopUpdater.applyPrepared(prepared,()=>{
      installing=true;
      windowBehavior?.beginQuit();
      setTimeout(()=>mainWindow?.close(),200)
    },CLI_OPTS);
  }));

  ipcMain.handle("bm:dialog-pick-folder", async (_ev, opts = {}) => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const res = await dialog.showOpenDialog(parent, {
      title: String(opts.title || "选择文件夹"),
      defaultPath: opts.initialDir && fs.existsSync(opts.initialDir) ? opts.initialDir : undefined,
      properties: ["openDirectory", "createDirectory"]
    });
    if (res.canceled || !Array.isArray(res.filePaths) || !res.filePaths[0]) return "";
    return res.filePaths[0];
  });

  ipcMain.handle("bm:dialog-pick-files", async (_ev, opts = {}) => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const multi = opts.multi !== false;
    const exts = Array.isArray(opts.extensions) && opts.extensions.length > 0 ? opts.extensions : ["*"];
    const res = await dialog.showOpenDialog(parent, {
      title: String(opts.title || "选择文件"),
      defaultPath: opts.initialDir && fs.existsSync(opts.initialDir) ? opts.initialDir : undefined,
      properties: multi ? ["openFile", "multiSelections"] : ["openFile"],
      filters: [
        { name: "视频与媒体文件", extensions: exts },
        { name: "所有文件", extensions: ["*"] }
      ]
    });
    if (res.canceled || !Array.isArray(res.filePaths)) return [];
    return res.filePaths.filter(Boolean);
  });

  ipcMain.handle("bm:shell-open-external", async (_ev, rawUrl) => {
    const clean = isAllowedExternalUri(rawUrl);
    if (!clean) return false;
    try {
      await shell.openExternal(clean);
      return true;
    } catch (_) {
      return false;
    }
  });

  ipcMain.handle("bm:open-in-obsidian", async (_ev, payload = {}) => {
    try {
      const rawVault = String(payload?.vaultPath || activeVaultPath || "").trim();
      const rawFile = String(payload?.filePath || "").trim();
      if (/[\x00-\x1F\x7F]/.test(rawVault) || /[\x00-\x1F\x7F]/.test(rawFile)) return false;
      const vaultPath = rawVault ? validateLocalShellPath(rawVault, { requireExists: true }) : "";
      let targetAbs = "";
      if (vaultPath && rawFile) {
        const segs = rawFile.replace(/\\/g, "/").split("/").filter(Boolean);
        targetAbs = safeResolveChild(vaultPath, segs);
      } else if (vaultPath) {
        targetAbs = vaultPath;
      }
      if (!targetAbs || !fs.existsSync(targetAbs)) return false;
      const uri = `obsidian://open?path=${encodeURIComponent(targetAbs)}`;
      await shell.openExternal(uri);
      return true;
    } catch (_) {
      return false;
    }
  });

  ipcMain.handle("bm:shell-open-path", async (_ev, rawPath) => {
    const target = validateLocalShellPath(rawPath, { requireExists: true });
    if (!target) return false;
    try {
      const errMsg = await shell.openPath(target);
      return !errMsg;
    } catch (_) {
      return false;
    }
  });

  ipcMain.on("bm:shell-show-item-in-folder", (ev, rawPath) => {
    try {
      const target = validateLocalShellPath(rawPath, { requireExists: true });
      if (target) {
        shell.showItemInFolder(target);
        ev.returnValue = true;
        return;
      }
    } catch (_) {}
    ev.returnValue = false;
  });

  ipcMain.handle("bm:shell-trash-item", async (_ev, rawPath) => {
    const target = validateLocalShellPath(rawPath, { requireExists: true, disallowUnc: true });
    if (!target) return false;
    try {
      await shell.trashItem(target);
      return !fs.existsSync(target);
    } catch (_) {
      return false;
    }
  });

  ipcMain.on("bm:shell-read-shortcut-link", (ev, rawPath) => {
    try {
      const target = validateLocalShellPath(rawPath, { requireExists: true });
      if (target && /\.lnk$/i.test(target) && typeof shell.readShortcutLink === "function") {
        ev.returnValue = shell.readShortcutLink(target) || null;
        return;
      }
    } catch (_) {}
    ev.returnValue = null;
  });

  ipcMain.handle("bm:clipboard-write-image", (_ev, rawBytes) => {
    try {
      const buf = Buffer.from(rawBytes);
      const img = nativeImage.createFromBuffer(buf);
      if (img && !img.isEmpty()) {
        clipboard.writeImage(img);
        return true;
      }
    } catch (_) {}
    return false;
  });

  ipcMain.handle("bm:focus-main-window", () => {
    if (!mainWindow || mainWindow.isDestroyed() || CLI_OPTS.testInactive) return false;
    if (mainWindow.isMinimized()) mainWindow.restore();
    else if (!mainWindow.isVisible()) mainWindow.show();
    if (typeof mainWindow.moveTop === "function") mainWindow.moveTop();
    mainWindow.focus();
    return true;
  });

  ipcMain.on("bm:set-session-ua", (_ev, payload) => {
    try {
      const part = String(payload?.partition || "").trim();
      const ua = String(payload?.ua || "").trim();
      if (part && ua) {
        session.fromPartition(part).setUserAgent(ua);
      }
    } catch (_) {}
  });

  /* ---- Floating Capsule Window + Screen Bridge ---- */
  ipcMain.on("bm:screen-sync", (ev, payload) => {
    const op = payload?.op;
    try {
      if (op === "getAllDisplays") {
        ev.returnValue = screen.getAllDisplays();
      } else if (op === "getPrimaryDisplay") {
        ev.returnValue = screen.getPrimaryDisplay();
      } else if (op === "getDisplayNearestPoint") {
        ev.returnValue = screen.getDisplayNearestPoint(payload.point);
      } else if (op === "getCursorScreenPoint") {
        ev.returnValue = screen.getCursorScreenPoint();
      } else if (op === "screenToDipPoint") {
        ev.returnValue =
          typeof screen.screenToDipPoint === "function" ? screen.screenToDipPoint(payload.point) : payload.point;
      } else if (op === "getMainWindowBounds") {
        ev.returnValue = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null;
      } else {
        ev.returnValue = null;
      }
    } catch (_) {
      ev.returnValue = null;
    }
  });

  ipcMain.on("bm:capsule-create", (ev, opts = {}) => {
    destroyCapsuleWindowSafely();
    const isWin = process.platform === "win32";
    const win = new BrowserWindow({
      x: opts.x,
      y: opts.y,
      width: opts.width,
      height: opts.height,
      useContentSize: opts.useContentSize !== false,
      title: "",
      frame: false,
      transparent: true,
      thickFrame: false,
      roundedCorners: false,
      backgroundColor: "#00000000",
      ...(isWin ? { backgroundMaterial: "none" } : {}),
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      ...(isWin ? {} : { type: "toolbar" }),
      alwaysOnTop: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "capsule-preload.js"),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
        spellcheck: false
      }
    });
    try {
      if (typeof win.setMenuBarVisibility === "function") win.setMenuBarVisibility(false);
      if (typeof win.setAutoHideMenuBar === "function") win.setAutoHideMenuBar(true);
      if (typeof win.setTitle === "function") win.setTitle("");
    } catch (_) {}
    win.on("page-title-updated", (e) => {
      e.preventDefault();
    });
    isolateDesktopPages(win.webContents);
    const emitCapsuleWinEvt = (evtName) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("bm:capsule-win-event", { event: evtName, ts: Date.now() });
      }
    };
    win.on("blur", () => {
      try {
        if (!win.isDestroyed()) {
          if (typeof win.setMenuBarVisibility === "function") win.setMenuBarVisibility(false);
          if (typeof win.setTitle === "function") win.setTitle("");
        }
      } catch (_) {}
      emitCapsuleWinEvt("blur");
    });
    win.on("focus", () => emitCapsuleWinEvt("focus"));
    win.on("show", () => emitCapsuleWinEvt("show"));
    capsuleWindow = win;

    win.webContents.on("ipc-message", (_e, channel, payload) => {
      if (channel !== "bm-cap-msg" || !ownsFrame(_e, win, capsulePage)) return;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("bm:capsule-ipc-message", { channel, payload });
      }
    });
    win.once("ready-to-show", () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("bm:capsule-ready-to-show");
      }
    });
    win.on("closed", () => {
      if (capsuleWindow === win) capsuleWindow = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("bm:capsule-closed");
      }
    });
    ev.returnValue = true;
  });

  ipcMain.on("bm:capsule-sync", (ev, payload) => {
    const win = capsuleWindow;
    const op = payload?.op;
    if (!win || win.isDestroyed()) {
      ev.returnValue = op === "isDestroyed" ? true : null;
      return;
    }
    try {
      if (op === "isDestroyed") ev.returnValue = win.isDestroyed();
      else if (op === "getPosition") ev.returnValue = win.getPosition();
      else if (op === "getBounds") ev.returnValue = win.getBounds();
      else if (op === "getNativeWindowHandle") ev.returnValue = win.getNativeWindowHandle();
      else ev.returnValue = null;
    } catch (_) {
      ev.returnValue = null;
    }
  });

  ipcMain.on("bm:capsule-cmd", (_ev, payload) => {
    const win = capsuleWindow;
    if (!win || win.isDestroyed()) return;
    const op = payload?.op;
    const args = payload?.args || [];
    try {
      if (op === "loadFile") win.loadFile(capsulePage).catch(() => {});
      else if (op === "setPosition") win.setPosition(args[0], args[1]);
      else if (op === "setBounds") win.setBounds(args[0]);
      else if (op === "setShape" && typeof win.setShape === "function") {
        win.setShape(Array.isArray(args[0]) ? args[0] : []);
      } else if (op === "setAlwaysOnTop") win.setAlwaysOnTop(args[0], args[1]);
      else if (op === "moveTop" && typeof win.moveTop === "function") win.moveTop();
      else if (op === "setVisibleOnAllWorkspaces" && typeof win.setVisibleOnAllWorkspaces === "function") {
        win.setVisibleOnAllWorkspaces(args[0], args[1]);
      } else if (op === "setIgnoreMouseEvents") win.setIgnoreMouseEvents(args[0], args[1]);
      else if (op === "setFocusable") win.setFocusable(args[0]);
      else if (op === "focus") win.focus();
      else if (op === "blur") win.blur();
      else if (op === "showInactive") win.showInactive();
      else if (op === "show") win.show();
      else if (op === "destroy") destroyCapsuleWindowSafely();
      else if (op === "webContentsSend") win.webContents.send(args[0], args[1]);
    } catch (_) {}
  });
}

/* ==================== Main Window Lifecycle ==================== */

function createMainWindow() {
  const cfg = readAppConfig();
  const initialDark =
    cfg.themeMode === "dark" || (cfg.themeMode !== "light" && nativeTheme.shouldUseDarkColors);
  const iconDir = path.join(getBundledAssetsRoot(), "window-icons");
  const selectedIcon = path.join(iconDir, preferences(cfg).windowIcon + ".ico");
  const iconPath = fs.existsSync(selectedIcon) ? selectedIcon : getAppIconPath();

  const win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 520,
    minHeight: 480,
    show: false,
    frame: false,
    title: "洛琪米 Roxymi",
    icon: iconPath || undefined,
    backgroundColor: initialDark ? "#171618" : "#fbfaf7",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      // The local vault adapter still needs fs in the isolated preload.
      sandbox: false,
      webviewTag: true,
      backgroundThrottling: false,
      spellcheck: false
    }
  });

  mainWindow = win;
  if (process.platform === "win32") {
    windowBehavior = createWindowBehavior({
      app, win, Tray, Menu, shell, iconDir, initial: cfg, inactive: CLI_OPTS.testInactive,
      isolated: Boolean(CLI_OPTS.userDataDir || CLI_OPTS.testInactive),
      startupVisible: Boolean(CLI_OPTS.forceOnboarding || CLI_OPTS.vaultPath || pendingShow),
      commit: patch => writeAppConfig(patch, true)
    });
  }

  const pushWindowState = () => {
    if (!win || win.isDestroyed()) return;
    try {
      win.webContents.send("bm:window-state-changed", {
        isMaximized: win.isMaximized(),
        isFullScreen: win.isFullScreen(),
        isFocused: win.isFocused()
      });
    } catch (_) {}
  };
  win.on("maximize", pushWindowState);
  win.on("unmaximize", pushWindowState);
  win.on("enter-full-screen", pushWindowState);
  win.on("leave-full-screen", pushWindowState);
  win.on("focus", pushWindowState);
  win.on("blur", pushWindowState);

  isolateDesktopPages(win.webContents, url => shell.openExternal(url));

  win.once("ready-to-show", () => {
    if (win.isDestroyed()) return;
    if (windowBehavior) return windowBehavior.ready();
    if (CLI_OPTS.testInactive) {
      win.showInactive();
    } else {
      win.show();
    }
  });

  win.on("close", (event) => {
    if (allowMainWindowClose) return;
    event.preventDefault();
    if (windowBehavior?.interceptClose()) return;
    windowBehavior?.beginQuit();
    allowMainWindowClose = true;

    let done = false;
    const finishQuit = () => {
      if (done) return;
      done = true;
      electronIpc.removeListener("bm:host-quit-ready", onReady);
      destroyCapsuleWindowSafely();
      if (!win.isDestroyed()) {
        win.destroy();
      }
      app.quit();
    };

    const onReady = ev => { if (isLibrary(ev)) finishQuit(); };
    electronIpc.on("bm:host-quit-ready", onReady);
    setTimeout(finishQuit, 1500);
    try {
      win.webContents.send("bm:host-before-quit");
    } catch (_) {
      finishQuit();
    }
  });

  win.on("closed", () => {
    destroyCapsuleWindowSafely();
    if (mainWindow === win) { mainWindow = null; windowBehavior = null; }
  });

  const indexHtml = path.join(__dirname, "app", "index.html");
  win.loadFile(indexHtml).catch((err) => {
    console.error("[ElectronMain] Failed to load app/index.html:", err);
  });
}

app.on("second-instance", () => {
  pendingShow = true;
  if (windowBehavior) return windowBehavior.restore();
  if (!mainWindow || mainWindow.isDestroyed() || CLI_OPTS.testInactive) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

app.on("before-quit", () => {
  windowBehavior?.beginQuit();
  destroyCapsuleWindowSafely();
});

app.on("window-all-closed", () => {
  destroyCapsuleWindowSafely();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.whenReady().then(() => {
  if (process.platform === "win32" && typeof app.setAppUserModelId === "function") {
    app.setAppUserModelId(APP_ID);
  }
  registerCustomProtocols();
  registerIpcHandlers();
  createMainWindow();
});
