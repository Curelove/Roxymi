"use strict";

// Per-computer references. Never put the folder or local bytes into vault/sync settings.
const { isDesktopNodeAvailable, tryRequireNode, pickNativeFolderOnDesktop } = require("./platform-env.js");
function localReferences() {
  if (!isDesktopNodeAvailable?.() || typeof tryRequireNode !== "function") return null;
  const fs = tryRequireNode("fs"), path = tryRequireNode("path"), os = tryRequireNode("os");
  if (!fs?.promises || !path || !os?.homedir) return null;
  const env = typeof process === "object" && process?.env || {};
  const base = env.ROXYMI_GALLERY_PREFS_DIR || (env.LOCALAPPDATA
    ? path.join(env.LOCALAPPDATA, "Roxymi", "Gallery") : path.join(os.homedir(), ".roxymi", "gallery"));
  const config = path.join(base, "previews.json");
  const io = fs.promises;
  const local = value => typeof value === "string" && path.isAbsolute(value)
    && path.parse(value).root !== path.normalize(value) && !/^[\\/]{2}/.test(value);
  let folders = [];
  try {
    const stat = fs.lstatSync(config);
    if (stat.isFile() && stat.size <= 32768) {
      const prefs = JSON.parse(fs.readFileSync(config, "utf8"));
      folders = [prefs.folder, ...(Array.isArray(prefs.also) ? prefs.also : [])].filter(local).slice(0, 8);
    }
  } catch (_) { /* No local index on a new installation. */ }

  // Only exact filenames of the requested work. Do not enumerate any folder.
  async function find(id, roots = folders) {
    if (!/^\d{4,12}$/.test(id)) return;
    for (const root of roots) {
      const handle = await io.lstat(root).catch(() => null);
      if (!handle?.isDirectory() || handle.isSymbolicLink()) continue;
      for (const prefix of ["pixiv_" + id, id + "_p0", id + "_p0_master1200"]) {
        for (const ext of [".jpg", ".png", ".jpeg"]) {
          const file = path.join(root, prefix + ext);
          const stat = await io.lstat(file).catch(() => null);
          if (stat?.isFile() && !stat.isSymbolicLink() && stat.size >= 64 && stat.size <= 4 * 1024 * 1024) {
            return file;
          }
        }
      }
    }
  }
  async function remember(next) {
    await io.mkdir(base, { recursive: true });
    const tmp = config + "." + Date.now() + "-" + Math.random().toString(36).slice(2);
    await io.writeFile(tmp, JSON.stringify({folder:next[0] || ""}), {flag:"wx", mode:0o600});
    await io.rename(tmp, config);
    folders = next;
  }
  return {
    get connected() { return !!folders.length; },
    async choose(ids) {
      const root = await pickNativeFolderOnDesktop({title:"选择已有 Pixiv 图片所在的文件夹",initialDir:folders[0]});
      if (!root) return false;
      if (!local(root)) throw Error("请选择本机图片文件夹");
      for (const id of ids) {
        if (await find(id, [root])) {
          await remember([root]);
          return true;
        }
      }
      throw Error("未匹配到精选作品。请选择含 pixiv_作品编号.jpg 或 作品编号_p0.jpg 的文件夹。");
    },
    disconnect: () => remember([]),
    async read(id) {
      const file = await find(id);
      if (!file) return;
      const buffer = await io.readFile(file);
      return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.length);
    }
  };
}
module.exports = {localReferences};
