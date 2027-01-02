"use strict";

// Keep only a few recently shown, public images. If the quota is full, the
// candidate text still works and the note can retain its public cover URL.
const CACHE = "roxymi:draw:covers:v1";
const MAX = 600000;

function images(win) {
  try {
    const list = JSON.parse(win.localStorage.getItem(CACHE));
    return Array.isArray(list) ? list.slice(0, 8) : [];
  } catch { return []; }
}

function imageType(bytes) {
  if (bytes.length < 128 || bytes.length > 1500000) return "";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpeg";
  if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return "png";
  if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "webp";
  return "";
}

async function loadCover(win, row, request = require("obsidian").requestUrl) {
  const url = row.images.medium || row.images.common || row.images.large;
  const cached = images(win).find(r => r?.url === url && typeof r.data === "string" && r.data.length < MAX);
  if (cached) {
    try {
      const bytes = Uint8Array.from(atob(cached.data), c => c.charCodeAt(0));
      const type = imageType(bytes);
      if (type) return { type, bytes, src: "data:image/" + type + ";base64," + cached.data };
    } catch { /* A truncated cache entry can be fetched again. */ }
  }
  if (win.navigator?.onLine === false) return null;
  let timer;
  try {
    const response = await Promise.race([
      request({ url, method: "GET", throw: false, headers: {
        "User-Agent": "Curelove/Roxymi (https://github.com/Curelove/Roxymi)"
      }}),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), 6500); })
    ]);
    if (response?.status !== 200) return null;
    const bytes = new Uint8Array(response.arrayBuffer);
    const type = imageType(bytes);
    if (!type) return null;
    let binary = "";
    for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
    const data = btoa(binary);
    if (data.length < MAX) {
      try {
        const next = [{ url, data }, ...images(win).filter(r => r?.url !== url)].slice(0, 8);
        while (next.length > 1 && JSON.stringify(next).length > MAX) next.pop();
        win.localStorage.setItem(CACHE, JSON.stringify(next));
      } catch { /* A full or disabled store must not prevent collecting. */ }
    }
    return { type, bytes, src: "data:image/" + type + ";base64," + data };
  } catch { return null; }
  finally { clearTimeout(timer); }
}

async function persistCover(plugin, info, cover) {
  const folder = String(plugin.settings.coverFolder || "").replace(/[\\/]+$/, "");
  if (!folder || !cover) return info.Poster;
  const { ensureVaultFolder } = require("./note-manager");
  const vault = plugin.app.vault;
  const ext = cover.type === "jpeg" ? "jpg" : cover.type;
  const path = folder + "/bangumi-cover-" + info.subjectId + "." + ext;
  try {
    if (!await vault.adapter.exists(path)) {
      await ensureVaultFolder(plugin.app, folder);
      await vault.createBinary(path, cover.bytes.buffer);
    }
    return path;
  } catch { return info.Poster; }
}

module.exports = { loadCover, persistCover };
