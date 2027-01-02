"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { Events, normalizePath } = require("./obsidian-shim.js");
const { parseFrontmatter } = require("../note-utils.js");

function hashTextSha256(str) {
  return crypto.createHash("sha256").update(String(str || ""), "utf8").digest("hex");
}

const IGNORED_TREE_DIRS = new Set([
  ".obsidian",
  ".trash",
  ".git",
  ".stfolder",
  ".sync",
  "node_modules",
  "$recycle.bin",
  "system volume information"
]);

function isIgnoredTreeSegment(name) {
  const low = String(name || "").trim().toLowerCase();
  return !low || IGNORED_TREE_DIRS.has(low);
}

function encodeVaultUrlPath(relPath) {
  return normalizePath(relPath)
    .split("/")
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

function toArrayBufferClean(buf) {
  if (!buf) return new ArrayBuffer(0);
  if (buf instanceof ArrayBuffer) return buf;
  if (ArrayBuffer.isView(buf)) {
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }
  return Buffer.from(buf).buffer;
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val) && !(val instanceof Date);
}

function deepClone(val) {
  if (val === undefined) return undefined;
  return JSON.parse(JSON.stringify(val));
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== "object") return Number.isNaN(a) && Number.isNaN(b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k])) return false;
  }
  return true;
}

function getArrayItemKey(item) {
  if (!item || typeof item !== "object") return "";
  if (item.id !== undefined && item.id !== null && String(item.id).trim()) return `id:${item.id}`;
  if (item.path !== undefined && item.path !== null && String(item.path).trim()) return `path:${item.path}`;
  if (item.subjectId !== undefined && item.subjectId !== null && String(item.subjectId).trim()) {
    return `sid:${item.subjectId}`;
  }
  return "";
}

function mergeKeyedArrays(baseArr, diskArr, nextArr) {
  const diskKeyed = diskArr.every((x) => Boolean(getArrayItemKey(x)));
  const nextKeyed = nextArr.every((x) => Boolean(getArrayItemKey(x)));
  if (!diskKeyed || !nextKeyed) return deepClone(nextArr);

  const baseMap = new Map((Array.isArray(baseArr) ? baseArr : []).map((x) => [getArrayItemKey(x), x]).filter(([k]) => k));
  const diskMap = new Map(diskArr.map((x) => [getArrayItemKey(x), x]));
  const nextMap = new Map(nextArr.map((x) => [getArrayItemKey(x), x]));

  const out = [];
  const seen = new Set();

  for (const item of nextArr) {
    const k = getArrayItemKey(item);
    seen.add(k);
    const inBase = baseMap.has(k);
    const inDisk = diskMap.has(k);
    if (!inBase && !inDisk) {
      out.push(deepClone(item));
    } else if (inDisk && deepEqual(item, baseMap.get(k))) {
      out.push(deepClone(diskMap.get(k)));
    } else {
      out.push(deepClone(item));
    }
  }

  for (const item of diskArr) {
    const k = getArrayItemKey(item);
    if (seen.has(k)) continue;
    // Externally added after base snapshot -> preserve!
    if (!baseMap.has(k)) {
      out.push(deepClone(item));
      seen.add(k);
    }
  }
  return out;
}

/**
 * Field-level 3-way merge so concurrent Obsidian + Standalone writes do not clobber unrelated fields.
 */
function mergeSettingsThreeWay(baseObj, diskObj, nextObj, prefix = "", conflictKeys = []) {
  const base = isPlainObject(baseObj) ? baseObj : {};
  const disk = isPlainObject(diskObj) ? diskObj : {};
  const next = isPlainObject(nextObj) ? nextObj : {};
  const allKeys = new Set([...Object.keys(base), ...Object.keys(disk), ...Object.keys(next)]);
  const merged = {};

  for (const k of allKeys) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    const hasBase = Object.prototype.hasOwnProperty.call(base, k);
    const hasDisk = Object.prototype.hasOwnProperty.call(disk, k);
    const hasNext = Object.prototype.hasOwnProperty.call(next, k);

    const baseVal = hasBase ? base[k] : undefined;
    const diskVal = hasDisk ? disk[k] : undefined;
    const nextVal = hasNext ? next[k] : undefined;

    const nextChanged = !deepEqual(nextVal, baseVal);
    const diskChanged = !deepEqual(diskVal, baseVal);

    if (!nextChanged && diskChanged) {
      if (hasDisk) merged[k] = deepClone(diskVal);
      if (fullKey) conflictKeys.push(fullKey);
      continue;
    }
    if (nextChanged && !diskChanged) {
      if (hasNext) merged[k] = deepClone(nextVal);
      continue;
    }
    if (!nextChanged && !diskChanged) {
      if (hasNext) merged[k] = deepClone(nextVal);
      else if (hasDisk) merged[k] = deepClone(diskVal);
      continue;
    }

    // Row numbers on the phone belong to one exact export. Combining two
    // batches as an ordinary object/array can pair a number with a wrong note.
    if (fullKey === "mobileSyncReceipt") {
      conflictKeys.push(fullKey);
      if (diskVal?.batch !== baseVal?.batch) {
        // An already persisted replacement or revocation supersedes a stale write.
        merged[k] = deepClone(diskVal ?? null);
      } else if (nextVal?.batch !== baseVal?.batch) {
        merged[k] = deepClone(nextVal ?? null);
      } else if (diskVal?.batch && Array.isArray(diskVal.rows) &&
                 diskVal.rows.length === nextVal?.rows?.length &&
                 diskVal.rows.every((row,i) => row.path === nextVal.rows[i]?.path)) {
        const receipt = deepClone(diskVal);
        receipt.rows.forEach((row,i) => { if (nextVal.rows[i].used) row.used = true; });
        merged[k] = receipt;
      } else {
        merged[k] = null;
      }
      continue;
    }

    // Both changed the same key
    if (isPlainObject(diskVal) && isPlainObject(nextVal)) {
      merged[k] = mergeSettingsThreeWay(baseVal, diskVal, nextVal, fullKey, conflictKeys).merged;
      continue;
    }
    if (Array.isArray(diskVal) && Array.isArray(nextVal) && nextVal.length > 0 && diskVal.length > 0) {
      merged[k] = mergeKeyedArrays(baseVal, diskVal, nextVal);
      conflictKeys.push(fullKey);
      continue;
    }
    if (hasNext) {
      merged[k] = deepClone(nextVal);
      conflictKeys.push(fullKey);
    } else if (hasDisk) {
      merged[k] = deepClone(diskVal);
    }
  }

  return { merged, conflictKeys };
}

/* ============================== TAbstractFile / TFolder / TFile ============================== */

class TAbstractFile {
  constructor(vault, relPath) {
    this.vault = vault;
    this.path = normalizePath(relPath);
    const idx = this.path.lastIndexOf("/");
    this.name = idx >= 0 ? this.path.slice(idx + 1) : this.path;
    this.parent = null;
  }
}

class TFolder extends TAbstractFile {
  constructor(vault, relPath) {
    super(vault, relPath);
    this.children = [];
  }
  isRoot() {
    return this.path === "";
  }
}

class TFile extends TAbstractFile {
  constructor(vault, relPath, stat = null) {
    super(vault, relPath);
    const dot = this.name.lastIndexOf(".");
    this.basename = dot > 0 ? this.name.slice(0, dot) : this.name;
    this.extension = dot > 0 ? this.name.slice(dot + 1).toLowerCase() : "";
    this.stat = stat || { ctime: Date.now(), mtime: Date.now(), size: 0 };
  }
}

/* ============================== StandaloneVaultAdapter ============================== */

class StandaloneVaultAdapter {
  constructor(options = {}) {
    this.inMemory = Boolean(options.inMemory);
    this.basePath = this.inMemory ? "" : path.resolve(String(options.basePath || ""));
    this.bundledAssetsRoot = String(options.bundledAssetsRoot || "").trim();
    this._memFiles = new Map();
    this._memFolders = new Set([""]);
    this._memBlobUrls = new Map();
  }

  getName() {
    if (this.inMemory) return "示例样片档案库";
    return path.basename(this.basePath) || this.basePath;
  }

  getBasePath() {
    return this.basePath;
  }

  getFullPath(relPath) {
    const clean = normalizePath(relPath);
    if (this.inMemory) return clean;
    if (!clean) return this.basePath;
    if (clean.split("/").some((s) => s === "..")) {
      throw new Error(`Invalid vault relative path: ${relPath}`);
    }
    const target = path.resolve(this.basePath, ...clean.split("/").filter(Boolean));
    if (target !== this.basePath && !target.startsWith(this.basePath + path.sep)) {
      throw new Error(`Path escapes vault root: ${relPath}`);
    }
    return target;
  }

  existsSync(relPath) {
    const clean = normalizePath(relPath);
    if (this.inMemory) {
      return this._memFiles.has(clean) || this._memFolders.has(clean);
    }
    try {
      return fs.existsSync(this.getFullPath(clean));
    } catch (_) {
      return false;
    }
  }

  async exists(relPath) {
    return this.existsSync(relPath);
  }

  async stat(relPath) {
    const clean = normalizePath(relPath);
    if (this.inMemory) {
      if (this._memFiles.has(clean)) {
        const rec = this._memFiles.get(clean);
        return { type: "file", ctime: rec.ctime, mtime: rec.mtime, size: rec.buf.length };
      }
      if (this._memFolders.has(clean)) {
        return { type: "folder", ctime: 0, mtime: 0, size: 0 };
      }
      return null;
    }
    try {
      const abs = this.getFullPath(clean);
      if (!fs.existsSync(abs)) return null;
      const st = fs.statSync(abs);
      return {
        type: st.isDirectory() ? "folder" : "file",
        ctime: st.ctimeMs || st.birthtimeMs || 0,
        mtime: st.mtimeMs || 0,
        size: st.size || 0
      };
    } catch (_) {
      return null;
    }
  }

  async list(relPath) {
    const clean = normalizePath(relPath);
    const files = [];
    const folders = [];
    if (this.inMemory) {
      const prefix = clean ? `${clean}/` : "";
      for (const fp of this._memFiles.keys()) {
        if (!prefix || fp.startsWith(prefix)) {
          const rest = prefix ? fp.slice(prefix.length) : fp;
          if (rest && !rest.includes("/")) files.push(fp);
        }
      }
      for (const dp of this._memFolders) {
        if (!dp) continue;
        if (!prefix || dp.startsWith(prefix)) {
          const rest = prefix ? dp.slice(prefix.length) : dp;
          if (rest && !rest.includes("/")) folders.push(dp);
        }
      }
      return { files, folders };
    }
    const abs = this.getFullPath(clean);
    if (!fs.existsSync(abs)) return { files, folders };
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = clean ? `${clean}/${ent.name}` : ent.name;
      if (ent.isDirectory()) folders.push(childRel);
      else if (ent.isFile()) files.push(childRel);
    }
    return { files, folders };
  }

  async read(relPath) {
    const clean = normalizePath(relPath);
    if (this.inMemory) {
      const rec = this._memFiles.get(clean);
      if (!rec) throw new Error(`ENOENT: ${clean}`);
      return rec.buf.toString("utf8");
    }
    return fs.readFileSync(this.getFullPath(clean), "utf8");
  }

  async readBinary(relPath) {
    const clean = normalizePath(relPath);
    if (this.inMemory) {
      const rec = this._memFiles.get(clean);
      if (!rec) throw new Error(`ENOENT: ${clean}`);
      return toArrayBufferClean(rec.buf);
    }
    const buf = fs.readFileSync(this.getFullPath(clean));
    return toArrayBufferClean(buf);
  }

  async write(relPath, data) {
    const clean = normalizePath(relPath);
    const text = data == null ? "" : String(data);
    if (this.inMemory) {
      this._ensureMemParents(clean);
      const now = Date.now();
      const prev = this._memFiles.get(clean);
      this._memFiles.set(clean, {
        buf: Buffer.from(text, "utf8"),
        ctime: prev ? prev.ctime : now,
        mtime: now
      });
      return;
    }
    const abs = this.getFullPath(clean);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text, "utf8");
  }

  async writeBinary(relPath, data) {
    const clean = normalizePath(relPath);
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(toArrayBufferClean(data));
    if (this.inMemory) {
      this._ensureMemParents(clean);
      const now = Date.now();
      const prev = this._memFiles.get(clean);
      this._memFiles.set(clean, {
        buf,
        ctime: prev ? prev.ctime : now,
        mtime: now
      });
      return;
    }
    const abs = this.getFullPath(clean);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, buf);
  }

  async append(relPath, data) {
    const clean = normalizePath(relPath);
    const prev = (await this.exists(clean)) ? await this.read(clean) : "";
    await this.write(clean, prev + String(data || ""));
  }

  async mkdir(relPath) {
    const clean = normalizePath(relPath);
    if (!clean) return;
    if (this.inMemory) {
      const segs = clean.split("/").filter(Boolean);
      let cur = "";
      for (const s of segs) {
        cur = cur ? `${cur}/${s}` : s;
        this._memFolders.add(cur);
      }
      return;
    }
    fs.mkdirSync(this.getFullPath(clean), { recursive: true });
  }

  async remove(relPath) {
    const clean = normalizePath(relPath);
    if (this.inMemory) {
      this._memFiles.delete(clean);
      this._memFolders.delete(clean);
      return;
    }
    const abs = this.getFullPath(clean);
    if (!fs.existsSync(abs)) return;
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      fs.rmSync(abs, { recursive: true, force: true });
    } else {
      fs.unlinkSync(abs);
    }
  }

  async rename(oldRel, newRel) {
    const oldClean = normalizePath(oldRel);
    const newClean = normalizePath(newRel);
    if (this.inMemory) {
      if (this._memFiles.has(oldClean)) {
        const rec = this._memFiles.get(oldClean);
        this._memFiles.delete(oldClean);
        this._ensureMemParents(newClean);
        this._memFiles.set(newClean, rec);
      }
      return;
    }
    const oldAbs = this.getFullPath(oldClean);
    const newAbs = this.getFullPath(newClean);
    fs.mkdirSync(path.dirname(newAbs), { recursive: true });
    fs.renameSync(oldAbs, newAbs);
  }

  async copy(oldRel, newRel) {
    const buf = await this.readBinary(oldRel);
    await this.writeBinary(newRel, buf);
  }

  _ensureMemParents(relFile) {
    const idx = relFile.lastIndexOf("/");
    if (idx <= 0) return;
    const segs = relFile.slice(0, idx).split("/").filter(Boolean);
    let cur = "";
    for (const s of segs) {
      cur = cur ? `${cur}/${s}` : s;
      this._memFolders.add(cur);
    }
  }

  getResourcePath(relPath) {
    const clean = normalizePath(relPath);
    if (!clean) return "";

    // Bundled asset fallback when referencing plugin assets not overridden in vault
    const pluginAssetPrefix = ".obsidian/plugins/bangumi-manager/assets/";
    if (clean.startsWith(pluginAssetPrefix) && !this.existsSync(clean) && this.bundledAssetsRoot) {
      const sub = clean.slice(pluginAssetPrefix.length);
      const absBundled = path.resolve(this.bundledAssetsRoot, ...sub.split("/").filter(Boolean));
      if (absBundled.startsWith(path.resolve(this.bundledAssetsRoot) + path.sep) && fs.existsSync(absBundled)) {
        return `bm-fs://bundled/${encodeVaultUrlPath(sub)}`;
      }
    }

    if (this.inMemory) {
      const rec = this._memFiles.get(clean);
      if (rec && typeof Blob !== "undefined" && typeof URL !== "undefined") {
        if (!this._memBlobUrls.has(clean)) {
          this._memBlobUrls.set(clean, URL.createObjectURL(new Blob([rec.buf])));
        }
        return this._memBlobUrls.get(clean);
      }
      return "";
    }

    return `bm-vault://local/${encodeVaultUrlPath(clean)}`;
  }
}

/* ============================== StandaloneVault ============================== */

class StandaloneVault extends Events {
  constructor(options = {}) {
    super();
    this.configDir = ".obsidian";
    this.adapter = new StandaloneVaultAdapter(options);
    this.trashItemFn = typeof options.trashItemFn === "function" ? options.trashItemFn : null;
    this._root = new TFolder(this, "");
    this._filesByPath = new Map();
    this._foldersByPath = new Map([["", this._root]]);
    this._lowerPathMap = new Map([["", ""]]);
    this._textCache = new Map();
    this._selfWritingPaths = new Map();
    // A File may outlive many reads. Keep the committed revision separate
    // from the read cache so that a fresh read cannot hide an external edit.
    this._writtenMarkdown = new WeakMap();
    this._watcher = null;
    this._watchTimers = new Map();

    if (!this.adapter.inMemory) {
      this.rescan();
    }
  }

  getName() {
    return this.adapter.getName();
  }

  getRoot() {
    return this._root;
  }

  _markSelfWrite(relPath) {
    const clean = normalizePath(relPath);
    if (!clean) return;
    const expireAt = Date.now() + 800;
    this._selfWritingPaths.set(clean.toLowerCase(), expireAt);
  }

  _isSelfWriting(relPath) {
    const key = normalizePath(relPath).toLowerCase();
    const exp = this._selfWritingPaths.get(key);
    if (!exp) return false;
    if (Date.now() <= exp) return true;
    this._selfWritingPaths.delete(key);
    return false;
  }

  _ensureFolderNode(relFolder) {
    const clean = normalizePath(relFolder);
    if (!clean) return this._root;
    if (this._foldersByPath.has(clean)) return this._foldersByPath.get(clean);
    const parentRel = clean.includes("/") ? clean.slice(0, clean.lastIndexOf("/")) : "";
    const parentNode = this._ensureFolderNode(parentRel);
    const folderNode = new TFolder(this, clean);
    folderNode.parent = parentNode;
    parentNode.children.push(folderNode);
    this._foldersByPath.set(clean, folderNode);
    this._lowerPathMap.set(clean.toLowerCase(), clean);
    return folderNode;
  }

  _upsertFileNode(relFile, statObj = null) {
    const clean = normalizePath(relFile);
    if (!clean) return null;
    const existing = this._filesByPath.get(clean);
    if (existing) {
      if (statObj) existing.stat = statObj;
      return existing;
    }
    const parentRel = clean.includes("/") ? clean.slice(0, clean.lastIndexOf("/")) : "";
    const parentNode = this._ensureFolderNode(parentRel);
    const fileNode = new TFile(this, clean, statObj);
    fileNode.parent = parentNode;
    parentNode.children.push(fileNode);
    this._filesByPath.set(clean, fileNode);
    this._lowerPathMap.set(clean.toLowerCase(), clean);
    return fileNode;
  }

  _removeNode(relPath) {
    const clean = normalizePath(relPath);
    if (!clean) return null;
    const file = this._filesByPath.get(clean);
    if (file) {
      this._filesByPath.delete(clean);
      this._lowerPathMap.delete(clean.toLowerCase());
      this._textCache.delete(clean);
      if (file.parent && Array.isArray(file.parent.children)) {
        file.parent.children = file.parent.children.filter((c) => c !== file);
      }
      return file;
    }
    const folder = this._foldersByPath.get(clean);
    if (folder) {
      for (const child of Array.from(folder.children)) {
        this._removeNode(child.path);
      }
      this._foldersByPath.delete(clean);
      this._lowerPathMap.delete(clean.toLowerCase());
      if (folder.parent && Array.isArray(folder.parent.children)) {
        folder.parent.children = folder.parent.children.filter((c) => c !== folder);
      }
      return folder;
    }
    return null;
  }

  rescan() {
    this._root = new TFolder(this, "");
    this._filesByPath.clear();
    this._foldersByPath.clear();
    this._foldersByPath.set("", this._root);
    this._lowerPathMap.clear();
    this._lowerPathMap.set("", "");
    this._textCache.clear();

    if (this.adapter.inMemory) return;
    const base = this.adapter.getBasePath();
    if (!base || !fs.existsSync(base)) return;

    const walk = (absDir, relDir) => {
      let entries = [];
      try {
        entries = fs.readdirSync(absDir, { withFileTypes: true });
      } catch (_) {
        return;
      }
      for (const ent of entries) {
        if (isIgnoredTreeSegment(ent.name)) continue;
        const nextRel = relDir ? `${relDir}/${ent.name}` : ent.name;
        const nextAbs = path.join(absDir, ent.name);
        if (ent.isDirectory()) {
          this._ensureFolderNode(nextRel);
          walk(nextAbs, nextRel);
        } else if (ent.isFile()) {
          let st = null;
          try {
            const rawSt = fs.statSync(nextAbs);
            st = {
              ctime: rawSt.ctimeMs || rawSt.birthtimeMs || 0,
              mtime: rawSt.mtimeMs || 0,
              size: rawSt.size || 0
            };
          } catch (_) {}
          this._upsertFileNode(nextRel, st);
        }
      }
    };
    walk(base, "");
  }

  getFiles() {
    return Array.from(this._filesByPath.values());
  }

  getMarkdownFiles() {
    const out = [];
    for (const f of this._filesByPath.values()) {
      if (f.extension === "md") out.push(f);
    }
    return out;
  }

  getAllLoadedFiles() {
    return [...this._foldersByPath.values(), ...this._filesByPath.values()];
  }

  getAbstractFileByPath(rawPath) {
    const clean = normalizePath(rawPath);
    if (!clean) return this._root;
    if (this._filesByPath.has(clean)) return this._filesByPath.get(clean);
    if (this._foldersByPath.has(clean)) return this._foldersByPath.get(clean);
    if (process.platform === "win32" || process.platform === "darwin") {
      const actual = this._lowerPathMap.get(clean.toLowerCase());
      if (actual) {
        return this._filesByPath.get(actual) || this._foldersByPath.get(actual) || null;
      }
    }
    return null;
  }

  getFileByPath(rawPath) {
    const af = this.getAbstractFileByPath(rawPath);
    return af instanceof TFile ? af : null;
  }

  getFolderByPath(rawPath) {
    const af = this.getAbstractFileByPath(rawPath);
    return af instanceof TFolder ? af : null;
  }

  async read(file) {
    const relPath = file instanceof TAbstractFile ? file.path : normalizePath(file);
    const text = await this.adapter.read(relPath);
    this._textCache.set(relPath, text);
    return text;
  }

  async cachedRead(file) {
    const relPath = file instanceof TAbstractFile ? file.path : normalizePath(file);
    if (this._textCache.has(relPath)) return this._textCache.get(relPath);
    return await this.read(file);
  }

  async readBinary(file) {
    const relPath = file instanceof TAbstractFile ? file.path : normalizePath(file);
    return await this.adapter.readBinary(relPath);
  }

  async create(relPath, data) {
    const clean = normalizePath(relPath);
    if (!clean) throw new Error("Invalid file path");
    if (this.getAbstractFileByPath(clean)) {
      throw new Error(`File already exists: ${clean}`);
    }
    const markdown = /\.md$/i.test(clean);
    if (markdown) this._selfWritingPaths.delete(clean.toLowerCase());
    else this._markSelfWrite(clean);
    await this.adapter.write(clean, data);
    const st = await this.adapter.stat(clean);
    const file = this._upsertFileNode(clean, {
      ctime: st?.ctime || Date.now(),
      mtime: st?.mtime || Date.now(),
      size: st?.size || 0
    });
    this._textCache.set(clean, String(data || ""));
    if (markdown) this._writtenMarkdown.set(file, hashTextSha256(data));
    this.trigger("create", file);
    return file;
  }

  async createBinary(relPath, binaryData) {
    const clean = normalizePath(relPath);
    if (!clean) throw new Error("Invalid binary file path");
    this._markSelfWrite(clean);
    await this.adapter.writeBinary(clean, binaryData);
    const st = await this.adapter.stat(clean);
    const file = this._upsertFileNode(clean, {
      ctime: st?.ctime || Date.now(),
      mtime: st?.mtime || Date.now(),
      size: st?.size || 0
    });
    this.trigger("create", file);
    return file;
  }

  async modify(file, data) {
    const target = file instanceof TFile ? file : this.getFileByPath(file);
    if (!target) throw new Error(`Cannot modify missing file: ${file?.path || file}`);
    const markdown = /\.md$/i.test(target.path);
    if (markdown) this._selfWritingPaths.delete(target.path.toLowerCase());
    else this._markSelfWrite(target.path);
    await this.adapter.write(target.path, data);
    const st = await this.adapter.stat(target.path);
    if (st) {
      target.stat = { ctime: st.ctime, mtime: st.mtime, size: st.size };
    }
    this._textCache.set(target.path, String(data || ""));
    if (markdown) this._writtenMarkdown.set(target, hashTextSha256(data));
    this.trigger("modify", target);
    return target;
  }

  async modifyBinary(file, binaryData) {
    const target = file instanceof TFile ? file : this.getFileByPath(file);
    if (!target) throw new Error(`Cannot modify missing binary file: ${file?.path || file}`);
    this._markSelfWrite(target.path);
    await this.adapter.writeBinary(target.path, binaryData);
    const st = await this.adapter.stat(target.path);
    if (st) {
      target.stat = { ctime: st.ctime, mtime: st.mtime, size: st.size };
    }
    this.trigger("modify", target);
    return target;
  }

  async createFolder(relPath) {
    const clean = normalizePath(relPath);
    if (!clean) return this._root;
    const existed = Boolean(this._foldersByPath.get(clean));
    await this.adapter.mkdir(clean);
    const folder = this._ensureFolderNode(clean);
    if (!existed) {
      this.trigger("create", folder);
    }
    return folder;
  }

  async delete(abstractFile, force = true) {
    const target = abstractFile instanceof TAbstractFile ? abstractFile : this.getAbstractFileByPath(abstractFile);
    if (!target || target.isRoot?.()) return;
    this._markSelfWrite(target.path);
    await this.adapter.remove(target.path);
    this._removeNode(target.path);
    this.trigger("delete", target);
    void force;
  }

  async trash(abstractFile, system = false) {
    const target = abstractFile instanceof TAbstractFile ? abstractFile : this.getAbstractFileByPath(abstractFile);
    if (!target || target.isRoot?.()) return;
    this._markSelfWrite(target.path);
    if (this.adapter.inMemory) {
      await this.delete(target, true);
      return;
    }
    const abs = this.adapter.getFullPath(target.path);
    if (system && this.trashItemFn && fs.existsSync(abs)) {
      await this.trashItemFn(abs);
    } else if (!system && fs.existsSync(abs)) {
      const trashDst = path.join(this.adapter.getBasePath(), ".trash", path.basename(abs));
      fs.mkdirSync(path.dirname(trashDst), { recursive: true });
      fs.renameSync(abs, trashDst);
    } else {
      await this.adapter.remove(target.path);
    }
    this._removeNode(target.path);
    this.trigger("delete", target);
  }

  async rename(abstractFile, newPath) {
    const target = abstractFile instanceof TAbstractFile ? abstractFile : this.getAbstractFileByPath(abstractFile);
    const cleanNew = normalizePath(newPath);
    if (!target || !cleanNew) return;
    const oldPath = target.path;
    if (oldPath === cleanNew) return;
    this._markSelfWrite(oldPath);
    this._markSelfWrite(cleanNew);
    await this.adapter.rename(oldPath, cleanNew);
    if (target instanceof TFile) {
      const cached = this._textCache.get(oldPath);
      this._removeNode(oldPath);
      const st = await this.adapter.stat(cleanNew);
      const nextFile = this._upsertFileNode(cleanNew, st || target.stat);
      if (cached !== undefined) this._textCache.set(cleanNew, cached);
      this.trigger("rename", nextFile, oldPath);
    } else {
      this.rescan();
      const nextFolder = this.getAbstractFileByPath(cleanNew) || target;
      this.trigger("rename", nextFolder, oldPath);
    }
  }

  getResourcePath(fileOrPath) {
    const rel = fileOrPath instanceof TAbstractFile ? fileOrPath.path : normalizePath(fileOrPath);
    return this.adapter.getResourcePath(rel);
  }

  startWatching(onExternalFileChange = null) {
    this.stopWatching();
    if (this.adapter.inMemory) return;
    const base = this.adapter.getBasePath();
    if (!base || !fs.existsSync(base)) return;

    try {
      this._watcher = fs.watch(base, { recursive: true }, (_eventType, filename) => {
        if (!filename) return;
        const rel = normalizePath(String(filename));
        if (!rel) return;
        const firstSeg = rel.split("/")[0];
        if (isIgnoredTreeSegment(firstSeg)) return;
        if (this._isSelfWriting(rel)) return;

        if (this._watchTimers.has(rel)) {
          clearTimeout(this._watchTimers.get(rel));
        }
        const tid = setTimeout(() => {
          this._watchTimers.delete(rel);
          this._handleDiskChange(rel, onExternalFileChange);
        }, 240);
        this._watchTimers.set(rel, tid);
      });
      this._watcher.on("error", () => {});
    } catch (_) {
      this._watcher = null;
    }
  }

  _collectDescendantFiles(folderNode, out = []) {
    if (!folderNode || !Array.isArray(folderNode.children)) return out;
    for (const child of folderNode.children) {
      if (child instanceof TFile) out.push(child);
      else if (child instanceof TFolder) this._collectDescendantFiles(child, out);
    }
    return out;
  }

  _scanNewSubdir(absDir, relDir, onExternalFileChange) {
    let entries = [];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const ent of entries) {
      if (isIgnoredTreeSegment(ent.name)) continue;
      const nextRel = relDir ? `${relDir}/${ent.name}` : ent.name;
      const nextAbs = path.join(absDir, ent.name);
      if (ent.isDirectory()) {
        this._ensureFolderNode(nextRel);
        this._scanNewSubdir(nextAbs, nextRel, onExternalFileChange);
      } else if (ent.isFile()) {
        let st = null;
        try {
          const rawSt = fs.statSync(nextAbs);
          st = {
            ctime: rawSt.ctimeMs || rawSt.birthtimeMs || 0,
            mtime: rawSt.mtimeMs || 0,
            size: rawSt.size || 0
          };
        } catch (_) {}
        const existed = this.getFileByPath(nextRel);
        if (!existed) {
          const file = this._upsertFileNode(nextRel, st);
          this.trigger("create", file);
          if (typeof onExternalFileChange === "function") onExternalFileChange("create", file);
        }
      }
    }
  }

  _handleDiskChange(relPath, onExternalFileChange) {
    if (this._isSelfWriting(relPath)) return;
    let abs = "";
    try {
      abs = this.adapter.getFullPath(relPath);
    } catch (_) {
      return;
    }
    const existing = this.getAbstractFileByPath(relPath);
    if (!fs.existsSync(abs)) {
      if (existing) {
        const deletedFiles = existing instanceof TFolder ? this._collectDescendantFiles(existing) : [];
        this._removeNode(existing.path);
        for (const df of deletedFiles) {
          this.trigger("delete", df);
          if (typeof onExternalFileChange === "function") onExternalFileChange("delete", df);
        }
        this.trigger("delete", existing);
        if (typeof onExternalFileChange === "function") onExternalFileChange("delete", existing);
      }
      return;
    }
    let st;
    try {
      st = fs.statSync(abs);
    } catch (_) {
      return;
    }
    if (st.isDirectory()) {
      if (!existing) {
        const folder = this._ensureFolderNode(relPath);
        this.trigger("create", folder);
      }
      this._scanNewSubdir(abs, relPath, onExternalFileChange);
      return;
    }
    const statObj = {
      ctime: st.ctimeMs || st.birthtimeMs || 0,
      mtime: st.mtimeMs || 0,
      size: st.size || 0
    };
    if (!existing) {
      const file = this._upsertFileNode(relPath, statObj);
      this.trigger("create", file);
      if (typeof onExternalFileChange === "function") onExternalFileChange("create", file);
    } else if (existing instanceof TFile) {
      const committed = this._writtenMarkdown.get(existing);
      const previousSize = existing.stat?.size;
      existing.stat = statObj;
      if (committed) {
        // Windows may deliver a notification after a long renderer stall.
        // Match this exact revision, even if another consumer has read ahead.
        if (previousSize === st.size) {
          try {
            if (hashTextSha256(fs.readFileSync(abs, "utf8")) === committed) return;
          } catch (_) { /* treat a failed read as a possible external edit */ }
        }
        this._writtenMarkdown.delete(existing);
      }
      this._textCache.delete(existing.path);
      this.trigger("modify", existing);
      if (typeof onExternalFileChange === "function") onExternalFileChange("modify", existing);
    }
  }

  stopWatching() {
    for (const tid of this._watchTimers.values()) {
      clearTimeout(tid);
    }
    this._watchTimers.clear();
    if (this._watcher) {
      try {
        this._watcher.close();
      } catch (_) {}
      this._watcher = null;
    }
  }
}

/* ============================== StandaloneMetadataCache ============================== */

function extractMarkdownMetadata(content) {
  const text = String(content || "");
  const fm = parseFrontmatter(text);
  const bodyStart = fm ? fm.full.length : 0;
  const body = text.slice(bodyStart);

  const tags = [];
  const seenTag = new Set();
  const bodyNoCode = body.replace(/```[\s\S]*?```/g, " ").replace(/`[^`]*`/g, " ");
  for (const m of bodyNoCode.matchAll(/(?:^|[\s(>])(#[^\s#\[\](),.;:!?，。；：！？]+)/gm)) {
    const tag = m[1].trim();
    if (tag && tag.length > 1 && !/^#\d+$/.test(tag) && !seenTag.has(tag)) {
      seenTag.add(tag);
      tags.push({ tag });
    }
  }

  const links = [];
  const embeds = [];
  for (const m of bodyNoCode.matchAll(/(!)?\[\[([^\]]+)\]\]/g)) {
    const isEmbed = Boolean(m[1]);
    const rawTarget = String(m[2] || "").split("|")[0].trim();
    if (!rawTarget) continue;
    const rec = { link: rawTarget, original: m[0] };
    if (isEmbed) embeds.push(rec);
    else links.push(rec);
  }

  const headings = [];
  for (const m of bodyNoCode.matchAll(/^(#{1,6})\s+(.+)$/gm)) {
    headings.push({ level: m[1].length, heading: m[2].trim() });
  }

  return {
    frontmatter: fm ? Object.assign({}, fm.fields) : undefined,
    tags,
    links,
    embeds,
    headings
  };
}

class StandaloneMetadataCache extends Events {
  constructor(vault) {
    super();
    this.vault = vault;
    this._cache = new Map();
    this._bindVaultEvents();
    this.rebuildAll();
  }

  _bindVaultEvents() {
    if (!this.vault || typeof this.vault.on !== "function") return;
    this.vault.on("create", (af) => {
      if (af instanceof TFile && af.extension === "md") {
        this.refreshFileSync(af, true);
      }
    });
    this.vault.on("modify", (af) => {
      if (af instanceof TFile && af.extension === "md") {
        this.refreshFileSync(af, true);
      }
    });
    this.vault.on("delete", (af) => {
      if (af && af.path) this._cache.delete(af.path);
    });
    this.vault.on("rename", (af, oldPath) => {
      if (oldPath) this._cache.delete(oldPath);
      if (af instanceof TFile && af.extension === "md") {
        this.refreshFileSync(af, true);
      }
    });
  }

  rebuildAll() {
    this._cache.clear();
    if (!this.vault) return;
    for (const file of this.vault.getMarkdownFiles()) {
      this.refreshFileSync(file, false);
    }
  }

  refreshFileSync(file, emit = false) {
    if (!file || file.extension !== "md") return null;
    try {
      let text = this.vault._textCache.get(file.path);
      if (text === undefined) {
        if (this.vault.adapter.inMemory) {
          const rec = this.vault.adapter._memFiles.get(file.path);
          text = rec ? rec.buf.toString("utf8") : "";
        } else {
          text = fs.readFileSync(this.vault.adapter.getFullPath(file.path), "utf8");
        }
        this.vault._textCache.set(file.path, text);
      }
      const meta = extractMarkdownMetadata(text);
      this._cache.set(file.path, meta);
      if (emit) this.trigger("changed", file, text, meta);
      return meta;
    } catch (_) {
      return null;
    }
  }

  getFileCache(file) {
    if (!file || !file.path) return null;
    if (this._cache.has(file.path)) return this._cache.get(file.path);
    if (file.extension === "md") return this.refreshFileSync(file, false);
    return null;
  }

  getCache(filePath) {
    const file = this.vault.getFileByPath(filePath);
    return file ? this.getFileCache(file) : null;
  }

  getFirstLinkpathDest(linkpath, sourcePath = "") {
    const cleanRaw = String(linkpath || "")
      .split("|")[0]
      .split("#")[0]
      .split("^")[0]
      .trim();
    if (!cleanRaw) return null;
    const norm = normalizePath(cleanRaw);
    const hasExt = /\.[a-zA-Z0-9]{1,8}$/.test(norm);

    const tryDirect = (cand) => {
      const f = this.vault.getFileByPath(cand);
      if (f) return f;
      if (!hasExt) {
        const md = this.vault.getFileByPath(`${cand}.md`);
        if (md) return md;
      }
      return null;
    };

    const directHit = tryDirect(norm);
    if (directHit) return directHit;

    const srcDir = sourcePath && sourcePath.includes("/") ? sourcePath.slice(0, sourcePath.lastIndexOf("/")) : "";
    if (srcDir) {
      const relHit = tryDirect(`${srcDir}/${norm}`);
      if (relHit) return relHit;
    }

    const lowNorm = norm.toLowerCase();
    const lowMd = hasExt ? lowNorm : `${lowNorm}.md`;
    const allFiles = this.vault.getFiles();
    for (const f of allFiles) {
      const fpLow = f.path.toLowerCase();
      if (fpLow === lowNorm || fpLow === lowMd) return f;
    }
    for (const f of allFiles) {
      const nameLow = f.name.toLowerCase();
      const baseLow = f.basename.toLowerCase();
      if (nameLow === lowNorm || (!hasExt && baseLow === lowNorm)) return f;
      if (fpLowEndsWith(f.path, norm, hasExt)) return f;
    }
    return null;
  }
}

function fpLowEndsWith(fullPath, targetNorm, hasExt) {
  const fp = fullPath.toLowerCase();
  const suffix = "/" + targetNorm.toLowerCase();
  if (fp.endsWith(suffix)) return true;
  if (!hasExt && fp.endsWith(suffix + ".md")) return true;
  return false;
}

/* ============================== StandaloneFileManager & Workspace ============================== */

class StandaloneFileManager {
  constructor(vault) {
    this.vault = vault;
  }

  async renameFile(file, newPath) {
    await this.vault.rename(file, newPath);
  }

  async trashFile(file) {
    await this.vault.trash(file, true);
  }

  async processFrontMatter(file, fn) {
    if (!(file instanceof TFile) || typeof fn !== "function") return;
    const raw = await this.vault.read(file);
    const parsed = parseFrontmatter(raw);
    const fm = parsed ? Object.assign({}, parsed.fields) : {};
    fn(fm);
    const lines = ["---"];
    for (const [k, v] of Object.entries(fm)) {
      if (Array.isArray(v)) {
        lines.push(`${k}:`);
        v.forEach((item) => lines.push(`  - ${JSON.stringify(String(item))}`));
      } else {
        lines.push(`${k}: ${v ?? ""}`);
      }
    }
    lines.push("---");
    const body = parsed ? raw.slice(parsed.full.length).replace(/^\r?\n/, "") : raw;
    await this.vault.modify(file, `${lines.join("\n")}\n${body}`);
  }
}

class StandaloneWorkspaceLeaf {
  constructor(workspace) {
    this.workspace = workspace;
    this.view = null;
  }

  async openFile(file) {
    if (!file) return;
    this.workspace.activeFile = file;
    if (typeof this.workspace._onOpenFile === "function") {
      await this.workspace._onOpenFile(file);
    }
  }

  async setViewState(state) {
    const type = state?.type || "";
    const creator = this.workspace._viewRegistry.get(type);
    if (!creator) return;
    if (this.view && typeof this.view.onClose === "function") {
      await this.view.onClose().catch(() => {});
    }
    const nextView = creator(this);
    this.view = nextView;
    if (typeof this.workspace._onMountView === "function") {
      await this.workspace._onMountView(nextView, this);
    }
    if (typeof nextView.load === "function") nextView.load();
    if (typeof nextView.onOpen === "function") await nextView.onOpen();
  }
}

class StandaloneWorkspace extends Events {
  constructor(app, options = {}) {
    super();
    this.app = app;
    this._viewRegistry = new Map();
    this._leaves = [];
    this._layoutReady = false;
    this._layoutReadyQueue = [];
    this._onOpenFile = typeof options.onOpenFile === "function" ? options.onOpenFile : null;
    this._onMountView = typeof options.onMountView === "function" ? options.onMountView : null;
    this.activeFile = null;
    this.rootSplit = { containerEl: null };
  }

  _registerView(type, creator) {
    this._viewRegistry.set(type, creator);
  }

  onLayoutReady(cb) {
    if (typeof cb !== "function") return;
    if (this._layoutReady) {
      cb();
    } else {
      this._layoutReadyQueue.push(cb);
    }
  }

  _fireLayoutReady() {
    this._layoutReady = true;
    const queue = this._layoutReadyQueue.splice(0);
    for (const cb of queue) {
      try {
        cb();
      } catch (err) {
        console.warn("[StandaloneWorkspace] onLayoutReady callback error:", err);
      }
    }
  }

  getLeavesOfType(type) {
    return this._leaves.filter((leaf) => leaf.view && typeof leaf.view.getViewType === "function" && leaf.view.getViewType() === type);
  }

  getLeaf(_newLeaf = false) {
    const leaf = new StandaloneWorkspaceLeaf(this);
    this._leaves.push(leaf);
    return leaf;
  }

  async revealLeaf(leaf) {
    if (leaf && leaf.view && typeof leaf.view.onResize === "function") {
      leaf.view.onResize();
    }
  }

  async openLinkText(linktext, sourcePath = "", _newLeaf = false) {
    const dest = this.app?.metadataCache?.getFirstLinkpathDest?.(linktext, sourcePath);
    if (dest) {
      const leaf = this.getLeaf(false);
      await leaf.openFile(dest);
      return true;
    }
    return false;
  }

  getActiveFile() {
    return this.activeFile;
  }

  async closeAllLeaves() {
    for (const leaf of this._leaves.splice(0)) {
      if (leaf.view && typeof leaf.view.unload === "function") {
        leaf.view.unload();
      }
      if (leaf.view && typeof leaf.view.onClose === "function") {
        await leaf.view.onClose().catch(() => {});
      }
    }
  }
}

/* ============================== Dual-Client Safe PluginDataStore ============================== */

class PluginDataStore {
  constructor(options = {}) {
    this.inMemory = Boolean(options.inMemory);
    this.vaultBasePath = this.inMemory ? "" : path.resolve(String(options.vaultBasePath || ""));
    this.pluginId = String(options.pluginId || "bangumi-manager").trim();
    this.onConflictMerged = typeof options.onConflictMerged === "function" ? options.onConflictMerged : null;
    this.onExternalDataChange =
      typeof options.onExternalDataChange === "function" ? options.onExternalDataChange : null;
    this.getLocalData = typeof options.getLocalData === "function" ? options.getLocalData : null;

    this._memoryData = null;
    this._lastReadMtimeMs = 0;
    this._lastKnownDiskHash = "";
    this._baseSnapshot = null;
    this._lastConflictInfo = null;
    this._lockTimer = null;
    this._watcher = null;
    this._watchTimer = null;
    this._watchRetryTimer = null;
    this._selfWritingUntilMs = 0;
    this._writeQueue = Promise.resolve();
    this._disposed = false;
  }

  getPluginDir() {
    if (this.inMemory || !this.vaultBasePath) return "";
    return path.join(this.vaultBasePath, ".obsidian", "plugins", this.pluginId);
  }

  getDataJsonPath() {
    const dir = this.getPluginDir();
    return dir ? path.join(dir, "data.json") : "";
  }

  getLockFilePath() {
    const dir = this.getPluginDir();
    return dir ? path.join(dir, ".bm-desktop-lock.json") : "";
  }

  async readData({ remember = true } = {}) {
    if (this.inMemory) {
      return this._memoryData ? deepClone(this._memoryData) : null;
    }
    const dataPath = this.getDataJsonPath();
    if (!dataPath || !fs.existsSync(dataPath)) {
      if (!remember) return null;
      this._lastReadMtimeMs = 0;
      this._lastKnownDiskHash = "";
      this._baseSnapshot = null;
      return null;
    }
    const st = fs.statSync(dataPath);
    const rawText = fs.readFileSync(dataPath, "utf8").replace(/^\uFEFF/, "");
    const parsed = rawText.trim() ? JSON.parse(rawText) : null;
    if (!remember) return parsed;
    this._lastReadMtimeMs = st.mtimeMs || 0;
    this._lastKnownDiskHash = hashTextSha256(rawText);
    this._baseSnapshot = parsed ? deepClone(parsed) : null;
    return parsed;
  }

  _rotateBackup(dataPath) {
    try {
      const dir = path.dirname(dataPath);
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const bakPath = path.join(dir, `data.json.conflict.${stamp}.bak`);
      fs.copyFileSync(dataPath, bakPath);

      const baks = fs
        .readdirSync(dir)
        .filter((f) => /^data\.json\.conflict\..+\.bak$/.test(f))
        .sort()
        .reverse();
      for (let i = 5; i < baks.length; i++) {
        try {
          fs.unlinkSync(path.join(dir, baks[i]));
        } catch (_) {}
      }
      return bakPath;
    } catch (_) {
      return "";
    }
  }

  _atomicWriteFile(targetPath, contentStr) {
    const dir = path.dirname(targetPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = path.join(dir, `.data.json.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`);
    fs.writeFileSync(tmpPath, contentStr, "utf8");
    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        fs.renameSync(tmpPath, targetPath);
        return;
      } catch (err) {
        lastErr = err;
        if (err && (err.code === "EPERM" || err.code === "EBUSY") && attempt < 3) {
          const until = Date.now() + 25;
          while (Date.now() < until) {
            /* brief sync yield for Windows file lock */
          }
          continue;
        }
        break;
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch (_) {}
    if (lastErr) throw lastErr;
  }

  async writeData(nextData) {
    const run = async () => await this._writeDataImpl(nextData);
    const queued = this._writeQueue.catch(() => {}).then(run);
    this._writeQueue = queued;
    return await queued;
  }

  async _writeDataImpl(nextData) {
    if (this.inMemory) {
      this._memoryData = deepClone(nextData);
      return nextData;
    }
    const dataPath = this.getDataJsonPath();
    let finalPayload = deepClone(nextData || {});
    let conflictMerged = false;
    let bakPath = "";
    let mergedKeys = [];

    if (fs.existsSync(dataPath)) {
      const st = fs.statSync(dataPath);
      const diskMtime = st.mtimeMs || 0;
      const rawDisk = fs.readFileSync(dataPath, "utf8").replace(/^\uFEFF/, "");
      const diskHash = hashTextSha256(rawDisk);
      const mtimeChanged = this._lastReadMtimeMs > 0 && diskMtime > this._lastReadMtimeMs + 1;
      const hashChanged = Boolean(this._lastKnownDiskHash && diskHash !== this._lastKnownDiskHash);
      if (mtimeChanged || hashChanged) {
        let diskObj = null;
        try {
          diskObj = rawDisk.trim() ? JSON.parse(rawDisk) : null;
        } catch (_) {
          diskObj = null;
        }
        if (!diskObj || !deepEqual(diskObj, this._baseSnapshot)) {
          bakPath = this._rotateBackup(dataPath);
          if (isPlainObject(diskObj) && isPlainObject(finalPayload)) {
            const res = mergeSettingsThreeWay(this._baseSnapshot || {}, diskObj, finalPayload);
            finalPayload = res.merged;
            mergedKeys = res.conflictKeys;
            conflictMerged = true;
          }
        }
      }
    }

    const serialized = JSON.stringify(finalPayload, null, 2);
    const nextHash = hashTextSha256(serialized);
    this._selfWritingUntilMs = Date.now() + 900;
    this._lastKnownDiskHash = nextHash;
    this._atomicWriteFile(dataPath, serialized);
    const nextStat = fs.statSync(dataPath);
    this._lastReadMtimeMs = nextStat.mtimeMs || Date.now();
    this._baseSnapshot = deepClone(finalPayload);

    if (conflictMerged) {
      this._lastConflictInfo = {
        atMs: Date.now(),
        bakPath,
        mergedKeys
      };
      if (this.onConflictMerged) {
        try {
          this.onConflictMerged(this._lastConflictInfo);
        } catch (_) {}
      }
      if (typeof this.onExternalDataChange === "function") {
        try {
          await this.onExternalDataChange(finalPayload, {
            atMs: Date.now(),
            bakPath,
            conflictKeys: mergedKeys,
            conflictMerged: true,
            hasLocalUnsavedEdits: false,
            fromWriteConflict: true,
            diskObj: finalPayload
          });
        } catch (_) {}
      }
    }
    return finalPayload;
  }

  startWatching(onExternalDataChange = null) {
    this.stopWatching();
    if (this.inMemory || this._disposed) return;
    if (typeof onExternalDataChange === "function") {
      this.onExternalDataChange = onExternalDataChange;
    }
    const pluginDir = this.getPluginDir();
    if (!pluginDir) return;
    try {
      fs.mkdirSync(pluginDir, { recursive: true });
      this._watcher = fs.watch(pluginDir, { persistent: false }, (_eventType, filename) => {
        if (this._disposed) return;
        const nameLow = filename ? String(filename).trim().toLowerCase() : "";
        if (nameLow && nameLow !== "data.json") return;
        this._scheduleExternalDataCheck(220, 0);
      });
      this._watcher.on("error", () => {});
    } catch (_) {
      this._watcher = null;
    }
  }

  _scheduleExternalDataCheck(delayMs = 220, retryCount = 0) {
    if (this._disposed || this.inMemory) return;
    if (this._watchTimer) {
      clearTimeout(this._watchTimer);
      this._watchTimer = null;
    }
    this._watchTimer = setTimeout(() => {
      this._watchTimer = null;
      this._handleExternalDataDiskChange(retryCount).catch(() => {});
    }, delayMs);
  }

  async _handleExternalDataDiskChange(retryCount = 0) {
    if (this._disposed || this.inMemory) return;
    const dataPath = this.getDataJsonPath();
    if (!dataPath || !fs.existsSync(dataPath)) return;

    let rawText = "";
    let st = null;
    try {
      st = fs.statSync(dataPath);
      rawText = fs.readFileSync(dataPath, "utf8").replace(/^\uFEFF/, "");
    } catch (_) {
      if (retryCount < 2) {
        this._scheduleExternalDataCheck(180, retryCount + 1);
      }
      return;
    }

    const diskHash = hashTextSha256(rawText);
    if (this._lastKnownDiskHash && diskHash === this._lastKnownDiskHash) {
      this._lastReadMtimeMs = st.mtimeMs || this._lastReadMtimeMs;
      return;
    }

    let diskObj = null;
    try {
      diskObj = rawText.trim() ? JSON.parse(rawText) : null;
    } catch (_) {
      if (retryCount < 2) {
        this._scheduleExternalDataCheck(180, retryCount + 1);
      }
      return;
    }
    if (!isPlainObject(diskObj)) return;

    const prevBase = this._baseSnapshot ? deepClone(this._baseSnapshot) : {};
    if (this._baseSnapshot && deepEqual(diskObj, prevBase)) {
      this._lastReadMtimeMs = st.mtimeMs || this._lastReadMtimeMs;
      this._lastKnownDiskHash = diskHash;
      return;
    }

    const rawLocal = this.getLocalData ? this.getLocalData() : null;
    const hasLocalUnsavedEdits = Boolean(isPlainObject(rawLocal) && this._baseSnapshot && !deepEqual(rawLocal, prevBase));

    let mergedPayload = deepClone(diskObj);
    let conflictKeys = [];
    let bakPath = "";
    let conflictMerged = false;

    if (hasLocalUnsavedEdits) {
      const res = mergeSettingsThreeWay(prevBase, diskObj, rawLocal);
      mergedPayload = res.merged;
      conflictKeys = res.conflictKeys;
      if (conflictKeys.length > 0) {
        bakPath = this._rotateBackup(dataPath);
        conflictMerged = true;
        this._lastConflictInfo = {
          atMs: Date.now(),
          bakPath,
          mergedKeys: conflictKeys
        };
      }
    }

    this._lastReadMtimeMs = st.mtimeMs || Date.now();
    this._lastKnownDiskHash = diskHash;
    this._baseSnapshot = deepClone(diskObj);

    const info = {
      atMs: Date.now(),
      bakPath,
      conflictKeys,
      conflictMerged,
      hasLocalUnsavedEdits,
      diskObj
    };
    if (conflictMerged && this.onConflictMerged) {
      try {
        this.onConflictMerged(this._lastConflictInfo);
      } catch (_) {}
    }
    if (typeof this.onExternalDataChange === "function") {
      await this.onExternalDataChange(mergedPayload, info);
    }
  }

  stopWatching() {
    if (this._watchTimer) {
      clearTimeout(this._watchTimer);
      this._watchTimer = null;
    }
    if (this._watchRetryTimer) {
      clearTimeout(this._watchRetryTimer);
      this._watchRetryTimer = null;
    }
    if (this._watcher) {
      try {
        this._watcher.close();
      } catch (_) {}
      this._watcher = null;
    }
  }

  dispose() {
    this._disposed = true;
    this.stopWatching();
    this.releaseSoftLock();
  }

  acquireSoftLock() {
    if (this.inMemory) return;
    const lockPath = this.getLockFilePath();
    if (!lockPath) return;
    const writeMarker = () => {
      try {
        fs.mkdirSync(path.dirname(lockPath), { recursive: true });
        fs.writeFileSync(
          lockPath,
          JSON.stringify(
            {
              pid: process.pid,
              app: "bangumi-manager-desktop",
              hostname: os.hostname(),
              updatedAtMs: Date.now(),
              updatedAt: new Date().toISOString()
            },
            null,
            2
          ),
          "utf8"
        );
      } catch (_) {}
    };
    writeMarker();
    this.stopSoftLockTimer();
    this._lockTimer = setInterval(writeMarker, 30000);
    if (typeof this._lockTimer.unref === "function") this._lockTimer.unref();
  }

  stopSoftLockTimer() {
    if (this._lockTimer) {
      clearInterval(this._lockTimer);
      this._lockTimer = null;
    }
  }

  releaseSoftLock() {
    this.stopSoftLockTimer();
    if (this.inMemory) return;
    const lockPath = this.getLockFilePath();
    if (!lockPath || !fs.existsSync(lockPath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(lockPath, "utf8"));
      if (parsed && Number(parsed.pid) === process.pid) {
        fs.unlinkSync(lockPath);
      }
    } catch (_) {}
  }

  getCoexistenceStatus() {
    if (this.inMemory) {
      return {
        mode: "sample",
        hasObsidianDir: false,
        hasObsidianWorkspace: false,
        obsidianRecentlyActive: false,
        lastConflictInfo: null
      };
    }
    const obsDir = path.join(this.vaultBasePath, ".obsidian");
    const hasObsidianDir = fs.existsSync(obsDir);
    const workspaceMarkerFiles = [
      "workspace.json",
      "workspace-mobile.json",
      "app.json",
      "appearance.json",
      "core-plugins.json",
      "community-plugins.json"
    ];
    const hasObsidianWorkspace =
      hasObsidianDir &&
      workspaceMarkerFiles.some((fname) => {
        try {
          return fs.existsSync(path.join(obsDir, fname));
        } catch (_) {
          return false;
        }
      });
    let obsidianRecentlyActive = false;
    try {
      for (const wsName of ["workspace.json", "workspace-mobile.json"]) {
        const wsPath = path.join(obsDir, wsName);
        if (fs.existsSync(wsPath)) {
          const st = fs.statSync(wsPath);
          if (Date.now() - (st.mtimeMs || 0) < 10 * 60 * 1000) {
            obsidianRecentlyActive = true;
            break;
          }
        }
      }
    } catch (_) {}
    return {
      mode: "vault",
      hasObsidianDir,
      hasObsidianWorkspace,
      obsidianRecentlyActive,
      lastConflictInfo: this._lastConflictInfo
    };
  }
}

/* ============================== StandaloneApp Factory ============================== */

function createStandaloneApp(options = {}) {
  const vault = new StandaloneVault({
    basePath: options.vaultPath,
    inMemory: Boolean(options.inMemory),
    bundledAssetsRoot: options.bundledAssetsRoot || "",
    trashItemFn: options.trashItemFn || null
  });
  const metadataCache = new StandaloneMetadataCache(vault);
  const fileManager = new StandaloneFileManager(vault);
  const dataStore = new PluginDataStore({
    vaultBasePath: options.vaultPath,
    inMemory: Boolean(options.inMemory),
    pluginId: options.pluginId || "bangumi-manager",
    onConflictMerged: options.onConflictMerged || null,
    onExternalDataChange: options.onExternalDataChange || null,
    getLocalData: options.getLocalData || null
  });

  const app = {
    vault,
    metadataCache,
    fileManager,
    workspace: null,
    _commands: [],
    _settingTabs: [],
    _markdownPostProcessors: [],
    _markdownCodeBlockProcessors: new Map(),
    _dataStore: dataStore,
    setting: {
      open: () => {
        if (typeof options.onOpenSettings === "function") options.onOpenSettings();
      },
      openTabById: (id) => {
        if (typeof options.onOpenSettings === "function") options.onOpenSettings(id);
      }
    },
    showInFolder: (relPath) => {
      if (typeof options.onShowInFolder === "function" && !vault.adapter.inMemory) {
        try {
          const abs = vault.adapter.getFullPath(relPath);
          options.onShowInFolder(abs);
          return true;
        } catch (_) {}
      }
      return false;
    },
    async _readPluginData() {
      return await dataStore.readData();
    },
    async _peekMobileReceipt() {
      return (await dataStore.readData({ remember: false }))?.mobileSyncReceipt;
    },
    async _writePluginData(_id, payload) {
      return await dataStore.writeData(payload);
    },
    dispose() {
      vault.stopWatching();
      dataStore.dispose();
    }
  };

  app.workspace = new StandaloneWorkspace(app, {
    onOpenFile: options.onOpenFile,
    onMountView: options.onMountView
  });

  if (!options.inMemory) {
    dataStore.acquireSoftLock();
    dataStore.startWatching(options.onExternalDataChange || null);
    vault.startWatching((kind, file) => {
      if (typeof options.onExternalFileChange === "function") {
        options.onExternalFileChange(kind, file);
      }
    });
  }

  globalThis.__bmStandaloneApp = app;
  return app;
}

module.exports = {
  TAbstractFile,
  TFolder,
  TFile,
  StandaloneVaultAdapter,
  StandaloneVault,
  StandaloneMetadataCache,
  StandaloneFileManager,
  StandaloneWorkspace,
  StandaloneWorkspaceLeaf,
  PluginDataStore,
  mergeSettingsThreeWay,
  extractMarkdownMetadata,
  createStandaloneApp
};
