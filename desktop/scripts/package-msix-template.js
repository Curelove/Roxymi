"use strict";

/**
 * MSIX staging & packaging script (reserved for SignPath Foundation / Microsoft Store signing).
 *
 * Usage (once Windows SDK makeappx.exe and a trusted code-signing certificate / Store pipeline are configured):
 *   node desktop/scripts/package-msix-template.js --publisher "CN=SignPath Foundation, O=SignPath Foundation, L=Vienna, C=AT"
 *
 * Note: Unsigned or self-signed .msix packages cannot be installed directly by ordinary Windows users
 * (Windows App Installer disables the Install button without LocalMachine Root cert import).
 * Ship NSIS Setup (.exe) + Portable (.zip) publicly until trusted signing is active.
 */

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const DESKTOP_ROOT = path.join(REPO_ROOT, "desktop");
const DIST_PKG_ROOT = path.join(DESKTOP_ROOT, "dist-pkg");
const PORTABLE_DIR = path.join(DIST_PKG_ROOT, "Bangumi-Manager-win-x64");

function getArg(flag, fallback = "") {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? String(process.argv[idx + 1]).trim() : fallback;
}

function findMakeAppx() {
  const res = spawnSync("where.exe", ["makeappx.exe"], { encoding: "utf8", windowsHide: true });
  if (res.status === 0 && res.stdout.trim()) return res.stdout.trim().split(/\r?\n/)[0].trim();
  const kitBase = "C:\\Program Files (x86)\\Windows Kits\\10\\bin";
  if (fs.existsSync(kitBase)) {
    const vers = fs.readdirSync(kitBase).filter((d) => /^\d+\./.test(d)).sort().reverse();
    for (const v of vers) {
      const cand = path.join(kitBase, v, "x64", "makeappx.exe");
      if (fs.existsSync(cand)) return cand;
    }
  }
  return "";
}

function main() {
  if (!fs.existsSync(PORTABLE_DIR)) {
    throw new Error("请先运行 node desktop/scripts/package-win.js 生成便携包底座。");
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "manifest.json"), "utf8").replace(/^\uFEFF/, ""));
  const version = String(manifest.version || "1.1.2").trim();
  const versionQuad = `${version.split(".").slice(0, 3).join(".")}.0`;
  const publisher = getArg("--publisher", "CN=Curelove");

  const stageDir = path.join(DIST_PKG_ROOT, "msix-stage");
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.cpSync(PORTABLE_DIR, stageDir, { recursive: true, force: true });

  const assetsDir = path.join(stageDir, "Assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  const solidIconPng = path.join(DESKTOP_ROOT, "resources", "app-icon-solid-256.png");
  const iconPng = fs.existsSync(solidIconPng)
    ? solidIconPng
    : path.join(DESKTOP_ROOT, "resources", "app-icon-256.png");
  if (fs.existsSync(iconPng)) {
    for (const name of ["StoreLogo.png", "Square44x44Logo.png", "Square150x150Logo.png", "Wide310x150Logo.png", "Square310x310Logo.png"]) {
      fs.copyFileSync(iconPng, path.join(assetsDir, name));
    }
  }

  const tpl = fs.readFileSync(path.join(DESKTOP_ROOT, "resources", "AppxManifest.xml.tpl"), "utf8");
  const rendered = tpl
    .replace(/\{\{PUBLISHER_DN\}\}/g, publisher)
    .replace(/\{\{VERSION_QUAD\}\}/g, versionQuad);
  fs.writeFileSync(path.join(stageDir, "AppxManifest.xml"), rendered, "utf8");

  const makeAppx = findMakeAppx();
  const outMsix = path.join(DIST_PKG_ROOT, `Bangumi-Manager-v${version}-win-x64.msix`);
  if (!makeAppx) {
    console.log("MSIX staging directory prepared at:", stageDir);
    console.log("makeappx.exe not detected locally; run makeappx pack /d <stageDir> /p <out.msix> in Windows SDK / GitHub Actions runner before signing.");
    return;
  }

  const r = spawnSync(makeAppx, ["pack", "/o", "/d", stageDir, "/p", outMsix], { stdio: "inherit" });
  if (r.status !== 0) {
    throw new Error(`makeappx failed with exit code ${r.status}`);
  }
  console.log("MSIX package built (unsigned):", outMsix);
  console.log("Sign via SignPath Foundation GitHub Actions or submit directly to Microsoft Store for free official signing.");
}

main();
