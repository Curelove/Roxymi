"use strict";
const fs = require("fs");
const path = require("path");

const APP_ID = "io.github.curelove.bangumi-manager";
function preferences(cfg = {}) {
  return {
    windowIcon: cfg.windowIcon === "tv-2" ? "tv-2" : "tv-1",
    closeToTray: cfg.closeToTray === true,
    minimizeToTray: cfg.minimizeToTray === true,
    startInTray: cfg.startInTray === true
  };
}

function needsTray(cfg) {
  return cfg.closeToTray || cfg.minimizeToTray || cfg.startInTray;
}

// Only update the two installer-owned links to this executable. Do not replace
// custom shortcuts or icons, touch pinned items or edit anything in QA profiles.
function updateShortcuts({ app, shell, iconDir, isolated }, icon, exe = process.execPath) {
  if (isolated || !app.isPackaged || path.basename(exe).toLowerCase() !== "bangumi-manager.exe") return;
  const canonical = file => path.resolve(file).toLowerCase();
  const own = new Set([exe, path.resolve(iconDir, "../../app.ico"),
    path.join(iconDir, "tv-1.ico"), path.join(iconDir, "tv-2.ico")].map(canonical));
  const dirs = [app.getPath("desktop"), path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs")];
  for (const dir of dirs) for(const fileName of ["洛琪米 Roxymi.lnk","Bangumi Manager.lnk"]){
    try {
      const file = path.join(dir, fileName);
      if (!fs.existsSync(file) || fs.lstatSync(file).isSymbolicLink()) continue;
      const link = shell.readShortcutLink(file);
      if (!link.target || canonical(link.target) !== canonical(exe) || link.args || link.iconIndex) continue;
      if (link.icon && (!own.has(canonical(link.icon)) || canonical(link.icon) === canonical(icon))) continue;
      shell.writeShortcutLink(file, "update", { icon, iconIndex: 0 });
    } catch (_) { /* Missing or user-managed link. Keep the running window icon. */ }
  }
}

function createWindowBehavior(options) {
  const { app, win, Tray, Menu, iconDir, inactive, initial, startupVisible, commit } = options;
  let cfg = preferences(initial);
  let tray = null, exiting = false, requested = false, hidden = false;
  const alive = () => !win.isDestroyed();
  function restore() {
    if (exiting || !alive()) return;
    requested = true;
    hidden = false;
    if (win.isMinimized()) win.restore();
    if (inactive) win.showInactive();
    else { win.show(); win.focus(); }
  }
  function dispose() {
    if (tray && !tray.isDestroyed()) tray.destroy();
    tray = null;
  }
  function exit() {
    if (exiting) return;
    exiting = true;
    if (alive()) win.close(); // preserve renderer flush and the normal quit handshake
    else app.quit();
  }
  function ensureTray() {
    if (exiting) return false;
    if (tray && !tray.isDestroyed()) return true;
    try {
      tray = new Tray(path.join(iconDir, "tray.ico"));
      tray.setToolTip("洛琪米 Roxymi");
      tray.on("click", restore);
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: "显示主窗口", click: restore },
        { label: "搜索番剧与指令", click: () => {
          restore();
          if (alive() && !exiting) win.webContents.send("bm:tray-search");
        } },
        { type: "separator" },
        { label: "退出 洛琪米 Roxymi", click: exit }
      ]));
      return true;
    } catch (_) {
      dispose();
      return false;
    }
  }
  function hide() {
    if (!alive() || !needsTray(cfg) || !ensureTray()) return false;
    hidden = true;
    win.hide();
    return true;
  }
  function applyIcon(name, updateLinks) {
    const icon = path.join(iconDir, name + ".ico");
    win.setIcon(icon);
    try {
      if (app.isPackaged && !options.isolated) win.setAppDetails({
        appId: APP_ID, appIconPath: icon, appIconIndex: 0,
        relaunchDisplayName: "洛琪米 Roxymi", relaunchCommand: '"' + process.execPath + '"'
      });
      if (updateLinks) updateShortcuts(options, icon);
    } catch (_) { /* Shell metadata is optional on restricted Windows installations. */ }
  }
  function save(patch) {
    if (exiting || !alive()) throw new Error("Window is closing");
    const next = preferences({ ...cfg, ...patch });
    if (needsTray(next) && !ensureTray()) throw new Error("Tray unavailable");
    const iconChanged = next.windowIcon !== cfg.windowIcon;
    try {
      if (iconChanged) applyIcon(next.windowIcon, false);
      commit(next);
    } catch (err) {
      if (!needsTray(cfg)) dispose();
      if (iconChanged) applyIcon(cfg.windowIcon, false);
      throw err;
    }
    cfg = next;
    if (iconChanged) {
      try { updateShortcuts(options, path.join(iconDir, cfg.windowIcon + ".ico")); } catch (_) {}
    }
    if (!needsTray(cfg)) {
      if (hidden) restore();
      dispose();
    }
    return { ...cfg };
  }

  // Failure to create a tray must never leave the main window inaccessible.
  try { applyIcon(cfg.windowIcon, Object.hasOwn(initial, "windowIcon")); } catch (_) {}
  if (needsTray(cfg)) ensureTray();
  win.on("minimize", () => {
    if (cfg.minimizeToTray && !exiting) hide();
  });
  win.on("show", () => { hidden = false; });
  win.on("closed", dispose);
  win.on("query-session-end", () => { exiting = true; });
  return {
    save, restore, dispose,
    ready() {
      if (!alive() || exiting) return;
      if (cfg.startInTray && !startupVisible && !requested && hide()) return;
      if (inactive) win.showInactive();
      else win.show();
    },
    minimize() {
      if (!cfg.minimizeToTray || !hide()) win.minimize();
    },
    interceptClose() {
      return !exiting && cfg.closeToTray && hide();
    },
    beginQuit() { exiting = true; dispose(); }
  };
}


// The main view and companion capsule display local UI only. Explicit loadFile
// calls still work. An ordinary link cannot replace either view with a website.
function webAddress(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password || !["http:", "https:"].includes(url.protocol)) return null;
    return url.href;
  } catch { return null; }
}

function isolateDesktopPages(contents, openExternal) {
  const cancel = event => event.preventDefault();
  contents.on("will-navigate", cancel);
  contents.on("will-redirect", cancel);
  contents.setWindowOpenHandler(({ url }) => {
    const target = webAddress(url);
    if (target && openExternal) openExternal(target).catch(() => {});
    return { action: "deny" };
  });
  // The encyclopedia tool can paste a custom page or let a user complete a
  // challenge. Its persistent session stays separate from the library window.
  contents.on("will-attach-webview", (event, prefs, params) => {
    const partition = params.partition ?? prefs.partition;
    if (!openExternal || partition !== "persist:moegirl" ||
        (params.src && params.src !== "about:blank" && !webAddress(params.src))) {
      event.preventDefault();
      return;
    }
    delete prefs.preload;
    delete prefs.preloadURL;
    Object.assign(prefs, {
      nodeIntegration: false, nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false, contextIsolation: true, sandbox: true,
      webSecurity: true, webviewTag: false, allowRunningInsecureContent: false
    });
  });
  contents.on("did-attach-webview", (_event, guest) => {
    guest.setWindowOpenHandler(() => ({ action: "deny" }));
    const check = (event, url) => {
      const dest = event.url ?? url;
      if (dest !== "about:blank" && !webAddress(dest)) event.preventDefault();
    };
    guest.on("will-navigate", check);
    guest.on("will-redirect", check);
    guest.session.setPermissionRequestHandler((_page, _permission, callback) => callback(false));
    guest.session.setPermissionCheckHandler(() => false);
  });
}

module.exports = { isolateDesktopPages, createWindowBehavior, preferences, updateShortcuts, APP_ID };
