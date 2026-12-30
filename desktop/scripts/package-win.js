"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { pathToFileURL } = require("url");
const { execFileSync } = require("child_process");

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const DESKTOP_ROOT = path.join(REPO_ROOT, "desktop");
const DIST_PKG_ROOT = path.join(DESKTOP_ROOT, process.argv.includes("--public") ? "dist-public" : "dist-pkg");
const KEEP_LOCALES = new Set(["zh-cn.pak", "en-us.pak"]);

function getDirStats(dirPath) {
  let bytes = 0;
  let files = 0;
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (ent.isFile()) {
        files += 1;
        bytes += fs.statSync(p).size;
      }
    }
  };
  if (fs.existsSync(dirPath)) walk(dirPath);
  return { files, bytes };
}

function formatMB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(1024 * 1024);
    while (true) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (n <= 0) break;
      hash.update(n === buf.length ? buf : buf.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex").toLowerCase();
}

function ensureAppIcon() {
  const iconDir = path.join(DESKTOP_ROOT, "resources", "window-icons");
  for (const name of ["tv-1", "tv-2", "tray"]) {
    for (const ext of [".ico", ".png"]) {
      if (!fs.existsSync(path.join(iconDir, name + ext))) {
        throw new Error("Missing desktop icon " + name + ext);
      }
    }
  }
  return path.join(iconDir, "tv-1.ico");
}

function ensureDesktopBundle(skipBuild) {
  const bundleJs = path.join(DESKTOP_ROOT, "app", "renderer.bundle.js");
  const indexHtml = path.join(DESKTOP_ROOT, "app", "index.html");
  const assetsDir = path.join(DESKTOP_ROOT, "resources", "assets");
  if (!skipBuild || !fs.existsSync(bundleJs) || !fs.existsSync(indexHtml) || !fs.existsSync(assetsDir)) {
    execFileSync(process.execPath, [path.join(REPO_ROOT, "build.js"), "--desktop"], {
      cwd: REPO_ROOT,
      stdio: "inherit"
    });
  }
}

/**
 * 使用纯 JS resedit 将多尺寸 app.ico 与 Windows 版本信息直接烧录进 Bangumi-Manager.exe PE 资源。
 */
async function patchExeIconAndVersion(exePath, icoPath, version) {
  const ResEdit = await import(
    pathToFileURL(path.join(DESKTOP_ROOT, "node_modules", "resedit", "dist", "index.js")).href
  );
  const data = fs.readFileSync(exePath);
  const exe = ResEdit.NtExecutable.from(data, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  // 1. Replace Icon Group
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const targetIconId = existingGroups.length > 0 ? existingGroups[0].id : 1;
  const targetLang = existingGroups.length > 0 ? existingGroups[0].lang : 1033;

  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    targetIconId,
    targetLang,
    iconFile.icons.map((item) => item.data)
  );

  // 2. Patch VersionInfo metadata
  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  const vi = viList.length > 0 ? viList[0] : ResEdit.Resource.VersionInfo.createEmpty();
  const verParts = String(version || "1.1.2")
    .replace(/^v/i, "")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const [v1 = 1, v2 = 0, v3 = 0, v4 = 0] = verParts;
  vi.setFileVersion(v1, v2, v3, v4, 1033);
  vi.setProductVersion(v1, v2, v3, v4, 1033);
  vi.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      ProductName: "洛琪米 Roxymi",
      FileDescription: "洛琪米 Roxymi 番剧典藏管理器",
      CompanyName: "Curelove",
      LegalCopyright: "Copyright (c) Curelove",
      OriginalFilename: "Bangumi-Manager.exe",
      InternalName: "Bangumi-Manager",
      FileVersion: `${v1}.${v2}.${v3}`,
      ProductVersion: `${v1}.${v2}.${v3}`
    }
  );
  vi.outputToResourceEntries(res.entries);

  res.outputResource(exe);
  const outBuf = Buffer.from(exe.generate());
  fs.writeFileSync(exePath, outBuf);
  return { iconCount: iconFile.icons.length, targetIconId };
}

function buildZipViaPython(srcFolder, zipOutPath) {
  const python = path.join(os.homedir(),"anaconda3","python.exe");
  const pyExe = process.env.PYTHON || (fs.existsSync(python) ? python : "python");
  const pyCode = [
    "import os, sys, zipfile",
    "src, out = sys.argv[1], sys.argv[2]",
    "base = os.path.dirname(src)",
    "with zipfile.ZipFile(out, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:",
    "    for root, dirs, files in os.walk(src):",
    "        dirs.sort()",
    "        files.sort()",
    "        for fn in files:",
    "            full = os.path.join(root, fn)",
    "            rel = os.path.relpath(full, base).replace('\\\\', '/')",
    "            zf.write(full, rel)",
    "print('ZIP_OK:', out, os.path.getsize(out))"
  ].join("\n");
  execFileSync(pyExe, ["-X", "utf8", "-c", pyCode, srcFolder, zipOutPath], {
    cwd: REPO_ROOT,
    stdio: "inherit"
  });
}

async function buildNsisInstaller(pkgDir, icoPath, version) {
  process.env.ELECTRON_BUILDER_BINARIES_MIRROR =
    process.env.ELECTRON_BUILDER_BINARIES_MIRROR || "https://npmmirror.com/mirrors/electron-builder-binaries/";
  process.env.ELECTRON_MIRROR =
    process.env.ELECTRON_MIRROR || "https://npmmirror.com/mirrors/electron/";

  const builder = require(path.join(DESKTOP_ROOT, "node_modules", "electron-builder"));
  // Stage outside the workspace in pure ASCII temp path (avoids Low Mandatory Level ACL & non-ASCII makensis paths)
  const nsisOutDir = fs.mkdtempSync(path.join(os.tmpdir(), "bm-nsis-stage-"));
  const stagedIco = path.join(nsisOutDir, "app.ico");
  const stagedHooks = path.join(nsisOutDir, "installer-hooks.nsh");
  fs.copyFileSync(icoPath, stagedIco);
  fs.copyFileSync(path.join(DESKTOP_ROOT, "scripts", "installer-hooks.nsh"), stagedHooks);

  const artifactName = `Roxymi-Setup-${version}-win-x64.exe`;

  try {
    let lastErr = null;
    let targets = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        targets = await builder.build({
          targets: builder.Platform.WINDOWS.createTarget("nsis", builder.Arch.x64),
          projectDir: DESKTOP_ROOT,
          prepackaged: pkgDir,
          config: {
            appId: "io.github.curelove.bangumi-manager",
            productName: "洛琪米 Roxymi",
            copyright: "Copyright (c) Curelove",
            directories: {
              output: nsisOutDir
            },
            extraMetadata: {
              version
            },
            win: {
              icon: stagedIco,
              executableName: "Bangumi-Manager",
              signAndEditExecutable: false
            },
            nsis: {
              oneClick: false,
              perMachine: false,
              allowElevation: false,
              allowToChangeInstallationDirectory: true,
              createDesktopShortcut: true,
              createStartMenuShortcut: true,
              shortcutName: "洛琪米 Roxymi",
              menuCategory: false,
              installerLanguages: ["zh_CN", "en_US"],
              language: "2052",
              installerIcon: stagedIco,
              uninstallerIcon: stagedIco,
              installerHeaderIcon: stagedIco,
              uninstallDisplayName: "洛琪米 Roxymi",
              include: stagedHooks,
              artifactName
            }
          }
        });
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) {
          console.warn(`[package-win] NSIS attempt ${attempt} failed (${err.message}), retrying once after 1.5s...`);
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    }
    if (lastErr) throw lastErr;

    const produced =
      targets.find((f) => f && f.toLowerCase().endsWith(".exe") && fs.existsSync(f)) ||
      path.join(nsisOutDir, artifactName);
    if (!fs.existsSync(produced)) {
      throw new Error(`NSIS installer output not found in ${nsisOutDir}`);
    }
    const finalSetupPath = path.join(DIST_PKG_ROOT, artifactName);
    fs.copyFileSync(produced, finalSetupPath);
    return finalSetupPath;
  } finally {
    fs.rmSync(nsisOutDir, { recursive: true, force: true });
  }
}

function writeSha256Sums(entries, outFile) {
  const lines = [];
  for (const { name, filePath } of entries) {
    if (!filePath || !fs.existsSync(filePath)) continue;
    lines.push(`${sha256File(filePath)}  ${name}`);
  }
  fs.writeFileSync(outFile, lines.join("\n") + "\n", "utf8");
  return lines;
}

async function main() {
  const skipBuild = process.argv.includes("--skip-build");
  const skipNsis = process.argv.includes("--skip-nsis");
  const manifest = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "manifest.json"), "utf8").replace(/^\uFEFF/, "")
  );
  const version = String(manifest.version || "1.1.2").trim();

  const icoPath = ensureAppIcon();
  ensureDesktopBundle(skipBuild);

  const electronDist = path.dirname(require.resolve("electron/package.json", { paths: [DESKTOP_ROOT] }));
  const electronDistDir = path.join(electronDist, "dist");
  if (!fs.existsSync(path.join(electronDistDir, "electron.exe"))) {
    throw new Error(`Electron dist not found at ${electronDistDir}`);
  }

  const pkgDir = path.join(DIST_PKG_ROOT, "Bangumi-Manager-win-x64");
  const zipPath = path.join(DIST_PKG_ROOT, `Roxymi-v${version}-win-x64.zip`);

  fs.mkdirSync(DIST_PKG_ROOT, { recursive: true });
  fs.rmSync(pkgDir, { recursive: true, force: true });
  if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true });
  fs.mkdirSync(pkgDir, { recursive: true });

  // 1. Copy Electron runtime selectively (trim locales & default_app.asar)
  for (const ent of fs.readdirSync(electronDistDir, { withFileTypes: true })) {
    const src = path.join(electronDistDir, ent.name);
    if (ent.name === "electron.exe") {
      fs.copyFileSync(src, path.join(pkgDir, "Bangumi-Manager.exe"));
      continue;
    }
    if (ent.name === "locales") {
      const dstLocales = path.join(pkgDir, "locales");
      fs.mkdirSync(dstLocales, { recursive: true });
      for (const locFile of fs.readdirSync(src)) {
        if (KEEP_LOCALES.has(locFile.toLowerCase())) {
          fs.copyFileSync(path.join(src, locFile), path.join(dstLocales, locFile));
        }
      }
      continue;
    }
    if (ent.name === "resources") {
      const dstRes = path.join(pkgDir, "resources");
      fs.mkdirSync(dstRes, { recursive: true });
      for (const rFile of fs.readdirSync(src)) {
        if (rFile.toLowerCase() === "default_app.asar") continue;
        fs.cpSync(path.join(src, rFile), path.join(dstRes, rFile), { recursive: true, force: true });
      }
      continue;
    }
    fs.cpSync(src, path.join(pkgDir, ent.name), { recursive: true, force: true });
  }

  // 2. Assemble resources/app/
  const resRoot = path.join(pkgDir, "resources");
  const appDir = path.join(resRoot, "app");
  const appBundleDir = path.join(appDir, "app");
  fs.mkdirSync(appBundleDir, { recursive: true });

  const runtimePkgJson = {
    name: "bangumi-manager-desktop",
    productName: "洛琪米 Roxymi",
    version,
    description: manifest.description || "洛琪米 Roxymi standalone desktop shell",
    main: "electron-main.js",
    author: manifest.author || "Curelove"
  };
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify(runtimePkgJson, null, 2), "utf8");
  fs.copyFileSync(path.join(DESKTOP_ROOT, "electron-main.js"), path.join(appDir, "electron-main.js"));
  for (const file of ["preload.js", "capsule-preload.js", "local-access.js"]) {
    fs.copyFileSync(path.join(DESKTOP_ROOT, file), path.join(appDir, file));
  }
  fs.copyFileSync(path.join(DESKTOP_ROOT, "app", "capsule.html"), path.join(appBundleDir, "capsule.html"));
  fs.copyFileSync(path.join(DESKTOP_ROOT, "window-behavior.js"), path.join(appDir, "window-behavior.js"));
  fs.copyFileSync(path.join(DESKTOP_ROOT, "desktop-updater-main.js"), path.join(appDir, "desktop-updater-main.js"));
  fs.copyFileSync(path.join(DESKTOP_ROOT, "app", "index.html"), path.join(appBundleDir, "index.html"));
  fs.copyFileSync(path.join(DESKTOP_ROOT, "app", "renderer.bundle.js"), path.join(appBundleDir, "renderer.bundle.js"));

  fs.copyFileSync(path.join(REPO_ROOT, "src", "release-channel.js"), path.join(appDir, "release-channel.js"));
  // Compile from source using the Windows .NET Framework compiler. A failed
  // build must not produce a client that cannot install its next update.
  const csc = path.join(process.env.SystemRoot,"Microsoft.NET","Framework64","v4.0.30319","csc.exe");
  execFileSync(csc,["/nologo","/target:winexe","/optimize+","/reference:System.Web.Extensions.dll",
    "/out:"+path.join(appDir,"Roxymi.Update.exe"),path.join(DESKTOP_ROOT,"scripts","RoxymiUpdate.cs")],
    {windowsHide:true,stdio:"inherit"});
  // 3. Copy resources/app.ico and resources/assets/
  fs.copyFileSync(icoPath, path.join(resRoot, "app.ico"));
  const assetsSrc = path.join(DESKTOP_ROOT, "resources", "assets");
  const assetsDst = path.join(resRoot, "assets");
  fs.cpSync(assetsSrc, assetsDst, {
    recursive: true, force: true,
    filter: file => !process.argv.includes("--public") || !["reading08","atelier-hd-pack"].includes(path.basename(file))
  });
  if (process.argv.includes("--public") && fs.existsSync(path.join(assetsDst,"reading08"))) throw Error("Unexpected local character");
  fs.cpSync(path.dirname(icoPath), path.join(assetsDst, "window-icons"), { recursive: true, force: true });

  // 4. Include user guide in portable folder root
  const guideSrc = path.join(DESKTOP_ROOT, "桌面版使用说明.md");
  if (fs.existsSync(guideSrc)) {
    fs.copyFileSync(guideSrc, path.join(pkgDir, "使用说明.md"));
  }

  // 5. Embed the default TV icon + VersionInfo directly into Bangumi-Manager.exe PE resources
  const exeOut = path.join(pkgDir, "Bangumi-Manager.exe");
  const patchRes = await patchExeIconAndVersion(exeOut, icoPath, version);

  // 6. Compress portable archive
  buildZipViaPython(pkgDir, zipPath);

  // 7. Build Windows NSIS Setup installer (.exe)
  let setupPath = "";
  if (!skipNsis) {
    setupPath = await buildNsisInstaller(pkgDir, icoPath, version);
  }

  // 8. Write SHA256SUMS.txt covering plugin + desktop release assets
  const sumsPath = path.join(DIST_PKG_ROOT, "SHA256SUMS.txt");
  const sumLines = writeSha256Sums(
    [
      { name: "main.js", filePath: path.join(REPO_ROOT, "main.js") },
      { name: "manifest.json", filePath: path.join(REPO_ROOT, "manifest.json") },
      { name: path.basename(zipPath), filePath: zipPath },
      setupPath ? { name: path.basename(setupPath), filePath: setupPath } : null
    ].filter(Boolean),
    sumsPath
  );

  const assetStats = getDirStats(assetsDst);
  const pkgStats = getDirStats(pkgDir);
  const zipBytes = fs.statSync(zipPath).size;
  const setupBytes = setupPath && fs.existsSync(setupPath) ? fs.statSync(setupPath).size : 0;

  console.log("=== Portable & Installer Package Summary ===");
  console.log("Folder:", pkgDir);
  console.log("  Files:", pkgStats.files, "| Uncompressed:", formatMB(pkgStats.bytes), `(${pkgStats.bytes} bytes)`);
  console.log("  Bundled assets:", assetStats.files, "files");
  console.log("  Locales kept:", fs.readdirSync(path.join(pkgDir, "locales")).join(", "));
  console.log("  PE icon embedded via resedit:", `yes (${patchRes.iconCount} sizes, groupId=${patchRes.targetIconId})`);
  console.log("Portable Zip:", zipPath);
  console.log("  Compressed:", formatMB(zipBytes), `(${zipBytes} bytes)`);
  if (setupPath) {
    console.log("NSIS Installer:", setupPath);
    console.log("  Installer size:", formatMB(setupBytes), `(${setupBytes} bytes)`);
  }
  console.log("SHA256SUMS:", sumsPath, `(${sumLines.length} entries)`);
}

main().catch((err) => {
  console.error("[package-win] Failed:", err);
  process.exit(1);
});
