const esbuild = require("esbuild");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const SESSION_COOLDOWN_MS = 20 * 60 * 1000;
const MAX_AUTO_SNAPSHOTS = 15;

function formatStamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return {
    folder:
      `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
      `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`,
    human:
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
      `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
  };
}

function sha256Short(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex").slice(0, 12).toUpperCase();
}

function collectSrcFiles(srcDir, curDir = srcDir, out = []) {
  if (!fs.existsSync(curDir)) return out;
  for (const it of fs.readdirSync(curDir, { withFileTypes: true })) {
    const full = path.join(curDir, it.name);
    if (it.isDirectory()) {
      collectSrcFiles(srcDir, full, out);
    } else if (it.isFile()) {
      const rel = path.relative(srcDir, full).replace(/\\/g, "/");
      out.push({ destRel: `src/${rel}`, srcAbs: full });
    }
  }
  return out;
}

function backupPreBuildIfNeeded() {
  try {
    const rootMain = path.resolve("main.js");
    const rootManifest = path.resolve("manifest.json");
    if (!fs.existsSync(rootMain) || !fs.existsSync(rootManifest)) return;

    const autoRoot = path.resolve("backups", "auto");
    fs.mkdirSync(autoRoot, { recursive: true });

    const existing = fs
      .readdirSync(autoRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^\d{8}-\d{6}$/.test(d.name))
      .map((d) => d.name)
      .sort()
      .reverse();

    let latestMeta = null;
    if (existing.length > 0) {
      const metaPath = path.join(autoRoot, existing[0], ".snapshot-meta.json");
      if (fs.existsSync(metaPath)) {
        latestMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      }
      if (
        latestMeta &&
        typeof latestMeta.createdAtMs === "number" &&
        Date.now() - latestMeta.createdAtMs < SESSION_COOLDOWN_MS
      ) {
        return;
      }
    }

    const mainBuf = fs.readFileSync(rootMain);
    const mainSha12 = sha256Short(mainBuf);
    if (latestMeta && latestMeta.mainJsSha12 === mainSha12) {
      return;
    }

    const manifest = JSON.parse(fs.readFileSync(rootManifest, "utf8").replace(/^\uFEFF/, ""));
    const now = new Date();
    const { folder, human } = formatStamp(now);
    const snapDir = path.join(autoRoot, folder);
    if (fs.existsSync(snapDir)) return;
    fs.mkdirSync(snapDir, { recursive: true });

    fs.copyFileSync(rootManifest, path.join(snapDir, "manifest.json"));
    fs.copyFileSync(rootMain, path.join(snapDir, "main.js"));
    if (fs.existsSync("styles.css")) {
      fs.copyFileSync("styles.css", path.join(snapDir, "styles.css"));
    }
    if (fs.existsSync("package.json")) {
      fs.copyFileSync("package.json", path.join(snapDir, "package.json"));
    }
    if (fs.existsSync("build.js")) {
      fs.copyFileSync("build.js", path.join(snapDir, "build.js"));
    }

    const srcFiles = collectSrcFiles(path.resolve("src"));
    for (const f of srcFiles) {
      const dest = path.join(snapDir, f.destRel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(f.srcAbs, dest);
    }

    const infoText = [
      `插件名称: ${manifest.name || manifest.id} (${manifest.id})`,
      `清单版本: ${manifest.version || "unknown"}`,
      `备份时间: ${human}`,
      `备份类型: 构建前自动快照 (build.js)`,
      `构建产物: main.js (${Math.round(mainBuf.length / 1024)} KB, SHA256前12位: ${mainSha12})`,
      `直接替换对比方法:`,
      `  将本目录顶层的 main.js 与 manifest.json 直接复制到 Obsidian 仓库的`,
      `  .obsidian\\plugins\\${manifest.id}\\ 目录下覆盖即可测试该版本（切勿覆盖目标仓库里的 data.json）。`,
      "",
    ].join("\r\n");
    fs.writeFileSync(path.join(snapDir, "BACKUP-INFO.txt"), infoText, "utf8");
    fs.writeFileSync(
      path.join(snapDir, ".snapshot-meta.json"),
      JSON.stringify(
        {
          pluginId: manifest.id,
          version: manifest.version || null,
          kind: "repo",
          pluginRoot: path.resolve("."),
          triggerReason: "build.js:pre-build",
          createdAt: human,
          createdAtMs: now.getTime(),
          mainJsBytes: mainBuf.length,
          mainJsSha12: mainSha12,
        },
        null,
        2
      ),
      "utf8"
    );

    const after = fs
      .readdirSync(autoRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^\d{8}-\d{6}$/.test(d.name))
      .map((d) => d.name)
      .sort()
      .reverse();
    for (let i = MAX_AUTO_SNAPSHOTS; i < after.length; i++) {
      fs.rmSync(path.join(autoRoot, after[i]), { recursive: true, force: true });
    }
    console.log("已自动归档构建前版本快照：backups/auto/" + folder + " (SHA256=" + mainSha12 + ")");
  } catch (err) {
    console.warn("构建前快照归档跳过：", err.message);
  }
}

function updateLatestCurrentSnapshot(distMain) {
  try {
    const rootManifest = path.resolve("manifest.json");
    const manifest = JSON.parse(fs.readFileSync(rootManifest, "utf8").replace(/^\uFEFF/, ""));
    const latestDir = path.resolve("backups", "latest-current");
    fs.mkdirSync(latestDir, { recursive: true });
    fs.copyFileSync(rootManifest, path.join(latestDir, "manifest.json"));
    fs.copyFileSync(distMain, path.join(latestDir, "main.js"));
    if (fs.existsSync("styles.css")) {
      fs.copyFileSync("styles.css", path.join(latestDir, "styles.css"));
    }
    copyDirRecursiveSync(path.resolve("src"), path.join(latestDir, "src"));
    copyDirRecursiveSync(path.resolve("assets", "reading08"), path.join(latestDir, "assets", "reading08"));
    const buf = fs.readFileSync(distMain);
    const sha12 = sha256Short(buf);
    const { human } = formatStamp(new Date());
    const infoText = [
      `插件名称: ${manifest.name || manifest.id} (${manifest.id})`,
      `清单版本: ${manifest.version || "unknown"}`,
      `更新时间: ${human}`,
      `当前最新构建产物: main.js (${Math.round(buf.length / 1024)} KB, SHA256前12位: ${sha12})`,
      `用途说明: 用历史备份替换测试完旧版后，复制本目录下的 main.js、manifest.json 和 assets/reading08 资源 覆盖回 .obsidian\\plugins\\${manifest.id}\\ 即可恢复当前最新版。`,
      "",
    ].join("\r\n");
    fs.writeFileSync(path.join(latestDir, "BACKUP-INFO.txt"), infoText, "utf8");
  } catch (err) {
    console.warn("刷新 backups/latest-current 跳过：", err.message);
  }
}

function copyDirRecursiveSync(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return 0;
  fs.mkdirSync(destDir, { recursive: true });
  let count = 0;
  for (const it of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, it.name);
    const t = path.join(destDir, it.name);
    if (it.isDirectory()) {
      count += copyDirRecursiveSync(s, t);
    } else if (it.isFile()) {
      fs.copyFileSync(s, t);
      count += 1;
    }
  }
  return count;
}

const DESKTOP_INDEX_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'">
  <title>洛琪米 Roxymi</title>
</head>
<body>
  <div id="bm-desktop-root"></div>

</body>
</html>
`;

async function buildDesktopShell() {
  const desktopAppDir = path.resolve("desktop", "app");
  const desktopAssetsDir = path.resolve("desktop", "resources", "assets");
  fs.mkdirSync(desktopAppDir, { recursive: true });
  fs.mkdirSync(desktopAssetsDir, { recursive: true });

  const outfile = path.join(desktopAppDir, "renderer.bundle.js");
  await esbuild.build({
    entryPoints: [path.resolve("src", "host", "desktop-host-entry.js")],
    bundle: true,
    loader: { ".glb": "binary", ".vrm": "binary", ".png": "dataurl" },
    platform: "node",
    format: "cjs",
    target: ["es2020"],
    outfile,
    alias: {
      obsidian: path.resolve("src", "host", "obsidian-shim.js")
    },
    external: [
      "electron",
      "fs",
      "path",
      "child_process",
      "os",
      "crypto",
      "http",
      "https",
      "url",
      "zlib",
      "stream",
      "events",
      "util",
      "buffer",
      "net",
      "tls",
      "module"
    ],
    sourcemap: false,
    minify: true,
    treeShaking: true,
    legalComments: "none",
    logLevel: "info"
  });

  fs.writeFileSync(path.join(desktopAppDir, "index.html"), DESKTOP_INDEX_HTML, "utf8");
  // Ship a fixed, hashed capsule instead of opening a writable temporary script.
  const source = fs.readFileSync(path.resolve("src/game-floating-capsule-service.js"), "utf8");
  const match = source.match(/const CAPSULE_WINDOW_HTML = String\.raw\x60([\s\S]*?<\/html>)\x60;/);
  if (!match) throw Error("Missing capsule template");
  let capsule = match[1].replace(/\r\n/g, "\n").replace('const { ipcRenderer } = require("electron");', 'const ipcRenderer = window.capsule;');
  if (!capsule.includes('const ipcRenderer = window.capsule;')) throw Error("Missing capsule bridge");
  const content = capsule.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = crypto.createHash("sha256").update(content).digest("base64");
  const csp = "script-src 'sha256-" + hash + "'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
  capsule = capsule.replace("<head>", '<head>\n<meta http-equiv="Content-Security-Policy" content="' + csp + '">');
  fs.writeFileSync(path.join(desktopAppDir,"capsule.html"), capsule, "utf8");

  const bundledSubdirs = ["roxy", "roxy-chibi-sprites", "atelier-hd-pack", "reading08"];
  let copiedFiles = 0;
  for (const sub of bundledSubdirs) {
    const srcSub = path.resolve("assets", sub);
    const dstSub = path.join(desktopAssetsDir, sub);
    if (fs.existsSync(dstSub)) {
      fs.rmSync(dstSub, { recursive: true, force: true });
    }
    copiedFiles += copyDirRecursiveSync(srcSub, dstSub);
  }
  const windowIcons = path.resolve("desktop", "resources", "window-icons");
  if (fs.existsSync(windowIcons)) copiedFiles += copyDirRecursiveSync(windowIcons, path.join(desktopAssetsDir, "window-icons"));
  const guideDest = path.join(desktopAssetsDir, "guide");
  if (fs.existsSync(guideDest)) {
    fs.rmSync(guideDest, { recursive: true, force: true });
  }
  const iconAssets = ["app-icon-256.png", "app-icon.svg", "app-icon-mono.svg"];
  for (const iconName of iconAssets) {
    const iconSrc = path.resolve("desktop", "resources", iconName);
    if (fs.existsSync(iconSrc)) {
      fs.copyFileSync(iconSrc, path.join(desktopAssetsDir, iconName));
      copiedFiles += 1;
    }
  }

  const kb = Math.round(fs.statSync(outfile).size / 1024);
  console.log(
    "已完成独立桌面版构建：desktop/app/renderer.bundle.js (" +
      kb +
      " KB) + index.html + " +
      copiedFiles +
      " 个内置资源文件 (roxy, roxy-chibi-sprites, atelier-hd-pack)"
  );
}

const isDesktopBuild = process.argv.includes("--desktop");

if (isDesktopBuild) {
  buildDesktopShell().catch((error) => {
    console.error(error);
    process.exit(1);
  });
} else {
  backupPreBuildIfNeeded();

  const outputDirectory = path.resolve("dist");

  fs.mkdirSync(outputDirectory, {
    recursive: true
  });

  esbuild.build({
    entryPoints: ["src/main.js"],
    bundle: true,
    loader: { ".glb": "binary", ".vrm": "binary", ".png": "dataurl" },
    platform: "node",
    format: "cjs",
    target: ["es2020"],
    outfile: path.join(outputDirectory, "main.js"),
    external: [
      "obsidian",
      "electron",
      "fs",
      "path"
    ],
    sourcemap: false,
    minify: true,
    treeShaking: true,
    legalComments: "none",
    logLevel: "info"
  }).then(() => {
    const distMain = path.join(outputDirectory, "main.js");
    fs.copyFileSync(
      "manifest.json",
      path.join(outputDirectory, "manifest.json")
    );
    fs.copyFileSync(
      distMain,
      path.resolve("main.js")
    );
    updateLatestCurrentSnapshot(distMain);

    const bytes = fs.statSync(distMain).size;
    const kb = Math.round(bytes / 1024);

    console.log("已完成压缩单文件构建：dist/main.js & main.js & backups/latest-current (" + kb + " KB)");
  }).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
