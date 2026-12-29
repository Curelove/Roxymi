"use strict";

const { ipcRenderer } = require("electron");
const path = require("path");
const fs = require("fs");

let cachedAppInfo = null;
const capsuleReadyCallbacks = [];
const capsuleClosedCallbacks = [];
const capsuleIpcCallbacks = [];
const capsuleWinEventCallbacks = [];
const beforeQuitCallbacks = [];
const windowStateCallbacks = [];
const updaterProgressCallbacks = [];

ipcRenderer.on("bm:updater-progress", (_ev, progress) => {
  for (const cb of updaterProgressCallbacks) {
    try {
      cb(progress);
    } catch (_) {}
  }
});

ipcRenderer.on("bm:window-state-changed", (_ev, state) => {
  for (const cb of windowStateCallbacks) {
    try {
      cb(state);
    } catch (_) {}
  }
});

ipcRenderer.on("bm:capsule-ready-to-show", () => {
  for (const cb of capsuleReadyCallbacks.splice(0)) {
    try {
      cb();
    } catch (_) {}
  }
});

ipcRenderer.on("bm:capsule-closed", () => {
  for (const cb of capsuleClosedCallbacks) {
    try {
      cb();
    } catch (_) {}
  }
});

ipcRenderer.on("bm:capsule-ipc-message", (_ev, data) => {
  for (const cb of capsuleIpcCallbacks) {
    try {
      cb(null, data?.channel, data?.payload);
    } catch (_) {}
  }
});

ipcRenderer.on("bm:capsule-win-event", (_ev, data) => {
  const evtName = String(data?.event || "");
  for (const entry of capsuleWinEventCallbacks) {
    if (entry && entry.event === evtName && typeof entry.cb === "function") {
      try {
        entry.cb(data);
      } catch (_) {}
    }
  }
});

ipcRenderer.on("bm:host-before-quit", () => {
  for (const cb of beforeQuitCallbacks) {
    try {
      cb();
    } catch (_) {}
  }
});

function createCapsuleRemoteShim() {
  const screenShim = {
    getAllDisplays: () => ipcRenderer.sendSync("bm:screen-sync", { op: "getAllDisplays" }) || [],
    getPrimaryDisplay: () => ipcRenderer.sendSync("bm:screen-sync", { op: "getPrimaryDisplay" }),
    getDisplayNearestPoint: (point) =>
      ipcRenderer.sendSync("bm:screen-sync", { op: "getDisplayNearestPoint", point }),
    getCursorScreenPoint: () =>
      ipcRenderer.sendSync("bm:screen-sync", { op: "getCursorScreenPoint" }) || { x: 0, y: 0 },
    screenToDipPoint: (point) =>
      ipcRenderer.sendSync("bm:screen-sync", { op: "screenToDipPoint", point }) || point
  };

  class CapsuleBrowserWindowProxy {
    constructor(opts = {}) {
      capsuleReadyCallbacks.length = 0;
      capsuleClosedCallbacks.length = 0;
      capsuleIpcCallbacks.length = 0;
      capsuleWinEventCallbacks.length = 0;
      ipcRenderer.sendSync("bm:capsule-create", opts);
      this.webContents = {
        send: (channel, payload) => {
          ipcRenderer.send("bm:capsule-cmd", { op: "webContentsSend", args: [channel, payload] });
        },
        on: (evt, cb) => {
          if (evt === "ipc-message" && typeof cb === "function") {
            capsuleIpcCallbacks.push(cb);
          }
        }
      };
    }

    isDestroyed() {
      return Boolean(ipcRenderer.sendSync("bm:capsule-sync", { op: "isDestroyed" }));
    }
    getPosition() {
      return ipcRenderer.sendSync("bm:capsule-sync", { op: "getPosition" }) || [0, 0];
    }
    getBounds() {
      return ipcRenderer.sendSync("bm:capsule-sync", { op: "getBounds" }) || { x: 0, y: 0, width: 420, height: 560 };
    }
    getNativeWindowHandle() {
      return ipcRenderer.sendSync("bm:capsule-sync", { op: "getNativeWindowHandle" });
    }
    setPosition(x, y) {
      ipcRenderer.send("bm:capsule-cmd", { op: "setPosition", args: [x, y] });
    }
    setBounds(rect) {
      ipcRenderer.send("bm:capsule-cmd", { op: "setBounds", args: [rect] });
    }
    setShape(rects) {
      ipcRenderer.send("bm:capsule-cmd", { op: "setShape", args: [Array.isArray(rects) ? rects : []] });
    }
    setAlwaysOnTop(flag, level) {
      ipcRenderer.send("bm:capsule-cmd", { op: "setAlwaysOnTop", args: [flag, level] });
    }
    moveTop() {
      ipcRenderer.send("bm:capsule-cmd", { op: "moveTop" });
    }
    setVisibleOnAllWorkspaces(flag, opts) {
      ipcRenderer.send("bm:capsule-cmd", { op: "setVisibleOnAllWorkspaces", args: [flag, opts] });
    }
    setIgnoreMouseEvents(flag, opts) {
      ipcRenderer.send("bm:capsule-cmd", { op: "setIgnoreMouseEvents", args: [flag, opts] });
    }
    setFocusable(flag) {
      ipcRenderer.send("bm:capsule-cmd", { op: "setFocusable", args: [flag] });
    }
    focus() {
      ipcRenderer.send("bm:capsule-cmd", { op: "focus" });
    }
    blur() {
      ipcRenderer.send("bm:capsule-cmd", { op: "blur" });
    }
    showInactive() {
      ipcRenderer.send("bm:capsule-cmd", { op: "showInactive" });
    }
    show() {
      ipcRenderer.send("bm:capsule-cmd", { op: "show" });
    }
    destroy() {
      ipcRenderer.send("bm:capsule-cmd", { op: "destroy" });
    }
    loadFile(htmlPath) {
      ipcRenderer.send("bm:capsule-cmd", { op: "loadFile", args: [htmlPath] });
      return Promise.resolve();
    }
    once(evt, cb) {
      if (evt === "ready-to-show" && typeof cb === "function") {
        capsuleReadyCallbacks.push(cb);
      }
    }
    on(evt, cb) {
      if (evt === "closed" && typeof cb === "function") {
        capsuleClosedCallbacks.push(cb);
      } else if ((evt === "blur" || evt === "focus" || evt === "show") && typeof cb === "function") {
        capsuleWinEventCallbacks.push({ event: evt, cb });
      }
    }
  }

  return {
    BrowserWindow: CapsuleBrowserWindowProxy,
    screen: screenShim,
    getCurrentWindow: () => ({
      isDestroyed: () => false,
      getBounds: () => ipcRenderer.sendSync("bm:screen-sync", { op: "getMainWindowBounds" }) || { x: 0, y: 0, width: 1280, height: 800 }
    })
  };
}

function resolveDefaultBundledRoot() {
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

const defaultBundledRoot = resolveDefaultBundledRoot();
let cachedCapsuleShim = null;

const ALLOWED_EXTERNAL_URI_RE = /^(?:https?:|obsidian:|ani:|animeko:|kazumi:|bilibili:|bilibilihd:|vlc:|vlc-x-callback:|mpv:|infuse:|nplayer-(?:https?|ftp|smb|webdav):|dandanplay:|potplayer:|iina:|kodi:|steam:|com\.epicgames\.launcher:|uplay:|goggalaxy:|xbox:|genshinimpact:|honkaistarrail:|zenless:|arknights:|wutheringwaves:|bluearchive:|taptap:|shortcuts:|magnet:)/i;

function sanitizeExternalUriArg(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const clean = rawUrl.trim();
  if (!clean || /[\x00-\x1F\x7F]/.test(clean)) return "";
  if (!ALLOWED_EXTERNAL_URI_RE.test(clean)) return "";
  return clean;
}

function sanitizeLocalPathArg(rawPath, opts = {}) {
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
  return norm;
}

globalThis.__BANGUMI_STANDALONE_DESKTOP__ = true;
globalThis.__BANGUMI_BUNDLED_ASSETS_ROOT__ = defaultBundledRoot;

globalThis.__BANGUMI_STANDALONE_BRIDGE__ = {
  writeBangumiSecret: (key, token) => ipcRenderer.invoke("bm:secret-write", key, token),
  readBangumiSecret: key => ipcRenderer.invoke("bm:secret-read", key),
  removeBangumiSecret: key => ipcRenderer.invoke("bm:secret-remove", key),
  // Electron creates the webview custom element in the page world. Access
  // that element only. No IPC or page-to-preload function is published.
  createReferenceView() {
    const el = document.createElement("webview");
    const id = require("crypto").randomUUID();
    el.dataset.referenceView = id;
    if (typeof el.executeJavaScript !== "function") {
      Object.defineProperty(el, "src", {
        get() { return el.getAttribute("src") || ""; },
        set(url) { el.setAttribute("src", url); }
      });
      el.executeJavaScript = code => {
        if (!el.isConnected || el.getAttribute("partition") !== "persist:moegirl") {
          return Promise.reject(Error("资料页面已关闭"));
        }
        const tag = JSON.stringify('webview[data-reference-view="' + id + '"]');
        return require("electron").webFrame.executeJavaScript(
          "document.querySelector(" + tag + ").executeJavaScript(" + JSON.stringify(String(code)) + ")"
        );
      };
    }
    return el;
  },
  capsuleHtml: path.join(__dirname, "app", "capsule.html"),
  isStandaloneDesktop: true,
  hasReadingActor: () => fs.existsSync(path.join(defaultBundledRoot,"reading08","Roxy_F08.glb")) ||
    !!cachedAppInfo?.userDataDir && fs.existsSync(path.join(cachedAppInfo.userDataDir,"local-assets","reading08","Roxy_F08.glb")),
  getBundledAssetsRoot: () => cachedAppInfo?.bundledAssetsRoot || defaultBundledRoot,
  getBundledAssetUrl: (cleanSub) => {
    const encoded = String(cleanSub || "")
      .replace(/^assets\//, "")
      .replace(/^\/+/, "")
      .split("/")
      .filter(Boolean)
      .map((s) => encodeURIComponent(s))
      .join("/");
    return encoded ? `bm-fs://bundled/${encoded}` : "";
  },
  getAppInfo: async () => {
    cachedAppInfo = await ipcRenderer.invoke("bm:app-info");
    if (cachedAppInfo?.bundledAssetsRoot) {
      globalThis.__BANGUMI_BUNDLED_ASSETS_ROOT__ = cachedAppInfo.bundledAssetsRoot;
    }
    return cachedAppInfo;
  },
  updateAppConfig: async (patch) => {
    return await ipcRenderer.invoke("bm:app-config-update", patch);
  },
  setActiveVault: async (vaultPath, opts = {}) => {
    return await ipcRenderer.invoke("bm:set-active-vault", {
      vaultPath,
      persist: opts.persist !== false
    });
  },
  requestUrl: async (opts) => {
    return await ipcRenderer.invoke("bm:request-url", opts);
  },
  pickFolder: async (opts) => {
    return await ipcRenderer.invoke("bm:dialog-pick-folder", opts || {});
  },
  pickFiles: async (opts) => {
    return await ipcRenderer.invoke("bm:dialog-pick-files", opts || {});
  },
  openExternal: (url) => {
    const clean = sanitizeExternalUriArg(url);
    if (!clean) return false;
    ipcRenderer.invoke("bm:shell-open-external", clean).catch(() => {});
    return true;
  },
  openPath: async (absPath) => {
    const clean = sanitizeLocalPathArg(absPath);
    if (!clean) return false;
    return Boolean(await ipcRenderer.invoke("bm:shell-open-path", clean));
  },
  showItemInFolder: (absPath) => {
    const clean = sanitizeLocalPathArg(absPath);
    if (!clean) return false;
    return Boolean(ipcRenderer.sendSync("bm:shell-show-item-in-folder", clean));
  },
  trashItem: async (absPath) => {
    const clean = sanitizeLocalPathArg(absPath, { disallowUnc: true });
    if (!clean) return false;
    return Boolean(await ipcRenderer.invoke("bm:shell-trash-item", clean));
  },
  readShortcutLink: (absPath) => {
    const clean = sanitizeLocalPathArg(absPath);
    if (!clean || !/\.lnk$/i.test(clean)) return null;
    return ipcRenderer.sendSync("bm:shell-read-shortcut-link", clean) || null;
  },
  clipboardWriteImagePng: async (bytes) => {
    return await ipcRenderer.invoke("bm:clipboard-write-image", bytes);
  },
  focusMainWindow: () => {
    ipcRenderer.invoke("bm:focus-main-window").catch(() => {});
  },
  setSessionUserAgent: (partition, ua) => {
    ipcRenderer.send("bm:set-session-ua", { partition, ua });
  },
  getCapsuleRemoteShim: () => {
    if (!cachedCapsuleShim) cachedCapsuleShim = createCapsuleRemoteShim();
    return cachedCapsuleShim;
  },
  openInObsidian: async (payload = {}) => {
    return await ipcRenderer.invoke("bm:open-in-obsidian", payload);
  },
  canUseTray: process.platform === "win32",
  setWindowPreferences: patch => ipcRenderer.invoke("bm:window-preferences", patch),
  onTraySearch: cb => {
    const listener = () => cb();
    ipcRenderer.on("bm:tray-search", listener);
    return () => ipcRenderer.removeListener("bm:tray-search", listener);
  },
  getWindowState: async () => {
    return await ipcRenderer.invoke("bm:window-get-state");
  },
  minimizeWindow: async () => {
    return await ipcRenderer.invoke("bm:window-minimize");
  },
  toggleMaximizeWindow: async () => {
    return await ipcRenderer.invoke("bm:window-toggle-maximize");
  },
  closeWindow: async () => {
    return await ipcRenderer.invoke("bm:window-close");
  },
  onWindowStateChange: (cb) => {
    if (typeof cb !== "function") return () => {};
    windowStateCallbacks.push(cb);
    return () => {
      const idx = windowStateCallbacks.indexOf(cb);
      if (idx >= 0) windowStateCallbacks.splice(idx, 1);
    };
  },
  onHostBeforeQuit: (cb) => {
    if (typeof cb === "function") beforeQuitCallbacks.push(cb);
  },
  notifyQuitReady: () => {
    ipcRenderer.send("bm:host-quit-ready");
  },
  updaterGetEnv: async () => {
    return await ipcRenderer.invoke("bm:updater-get-env");
  },
  updaterCheck: async () => {
    return await ipcRenderer.invoke("bm:updater-check");
  },
  updaterDownload: version => ipcRenderer.invoke("bm:updater-download", version),
  updaterInstall: version => ipcRenderer.invoke("bm:updater-install", version),
  onUpdaterProgress: (cb) => {
    if (typeof cb !== "function") return () => {};
    updaterProgressCallbacks.push(cb);
    return () => {
      const idx = updaterProgressCallbacks.indexOf(cb);
      if (idx >= 0) updaterProgressCallbacks.splice(idx, 1);
    };
  }
};

// Never publish the vault/controller, IPC or filesystem into the page world.
// The local application runs with its DOM shims in the isolated preload world.
if (process.isMainFrame) {
  window.addEventListener("DOMContentLoaded", () => {
    const home = require("node:url").pathToFileURL(path.join(__dirname, "app", "index.html"));
    if (location.href.split("#")[0] !== home.href) return;
    require("./app/renderer.bundle.js");
  }, { once: true });
}
