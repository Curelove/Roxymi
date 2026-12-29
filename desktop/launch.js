"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

function isAsciiOnly(str) {
  return /^[\x00-\x7F]*$/.test(String(str || ""));
}

function getLocalAppDataRoot() {
  return process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
}

function syncDirIfChanged(srcDir, dstDir, versionStr) {
  const verFile = path.join(dstDir, ".synced-version");
  const exePath = path.join(dstDir, "electron.exe");
  try {
    if (fs.existsSync(exePath) && fs.existsSync(verFile) && fs.readFileSync(verFile, "utf8").trim() === versionStr) {
      return exePath;
    }
  } catch (_) {}

  fs.mkdirSync(dstDir, { recursive: true });
  fs.cpSync(srcDir, dstDir, { recursive: true, force: true });
  fs.writeFileSync(verFile, versionStr, "utf8");
  return exePath;
}

/**
 * Resolves an executable Electron binary path.
 * On Windows, Chromium/Electron 35 fails early startup if `electron.exe` itself resides under non-ASCII paths;
 * when the repo lives in a CJK directory, mirror `electron/dist` once to an ASCII path under %LOCALAPPDATA%.
 */
function resolveElectronExecutable() {
  const pkgExe = require("electron");
  if (process.platform !== "win32" || isAsciiOnly(pkgExe)) {
    return pkgExe;
  }
  const distDir = path.dirname(pkgExe);
  const versionFile = path.join(distDir, "version");
  const ver = fs.existsSync(versionFile) ? fs.readFileSync(versionFile, "utf8").trim() : "unknown";
  const runtimeBase = path.join(getLocalAppDataRoot(), "bangumi-manager-desktop", "electron-runtime", ver);
  if (!isAsciiOnly(runtimeBase)) {
    const tmpRuntime = path.join(os.tmpdir(), "bangumi-manager-electron-runtime", ver);
    return syncDirIfChanged(distDir, tmpRuntime, ver);
  }
  return syncDirIfChanged(distDir, runtimeBase, ver);
}

if (require.main === module) {
  const exe = resolveElectronExecutable();
  const child = spawn(exe, [__dirname, ...process.argv.slice(2)], {
    stdio: "inherit",
    windowsHide: false
  });
  child.on("exit", (code) => {
    process.exit(code ?? 0);
  });
}

module.exports = { resolveElectronExecutable };
