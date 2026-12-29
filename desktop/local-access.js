"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

// A loaded webview, child frame, or capsule must never inherit the local
// library's authority. Only the packaged top-level application can call IPC.
function ownsFrame(event, win, html) {
  if (!win || win.isDestroyed() || event.sender !== win.webContents) return false;
  const frame = event.senderFrame;
  return !!frame && frame === event.sender.mainFrame &&
    frame.url.split("#")[0] === pathToFileURL(html).href;
}

function localChannels(ipc, authorized) {
  return {
    handle(channel, fn) {
      ipc.handle(channel, (event, ...args) => {
        if (!authorized(event)) throw Error("仅允许本机主窗口执行该操作");
        return fn(event, ...args);
      });
    },
    on(channel, fn) {
      ipc.on(channel, (event, ...args) => {
        if (!authorized(event)) { event.returnValue = null; return; }
        return fn(event, ...args);
      });
    }
  };
}

// Keys are opaque and unique per change. The old file stays intact until
// the reference has been saved. Neither filenames nor errors include tokens.
function createSecretStore(storage, folder) {
  function available() {
    if (!storage.isEncryptionAvailable()) return false;
    return process.platform !== "linux" || (storage.getSelectedStorageBackend &&
      !["unknown","basic_text"].includes(storage.getSelectedStorageBackend()));
  }
  function locate(key) {
    if (typeof key !== "string" || !/^bm-pat-[1-9]\d{0,15}-[a-f0-9]{24}$/.test(key)) throw Error();
    return path.join(folder, key + ".bin");
  }
  function read(key) {
    const file = locate(key);
    if (!fs.existsSync(file)) return null;
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 65536 || !available()) throw Error();
    const data = JSON.parse(storage.decryptString(fs.readFileSync(file)));
    if (data.key !== key || !data.token || typeof data.token !== "string") throw Error();
    return data.token;
  }
  function write(key, token) {
    const file = locate(key);
    if (typeof token !== "string" || !token.trim() || token.length > 8192 || !available()) throw Error();
    fs.mkdirSync(folder, {recursive:true, mode:0o700});
    if (fs.lstatSync(folder).isSymbolicLink()) throw Error();
    if (fs.existsSync(file)) return read(key) === token;
    const encrypted = storage.encryptString(JSON.stringify({key, token}));
    if (!Buffer.isBuffer(encrypted) || !encrypted.length) throw Error();
    try {
      fs.writeFileSync(file, encrypted, {mode:0o600, flag:"wx", flush:true});
      if (read(key) !== token) throw Error();
      return true;
    } catch (err) {
      if (err.code !== "EEXIST") { try { fs.unlinkSync(file); } catch {} }
      throw Error();
    }
  }
  function remove(key) {
    const file = locate(key);
    if (fs.existsSync(file)) {
      if (fs.lstatSync(folder).isSymbolicLink() || !fs.lstatSync(file).isFile()) throw Error();
      fs.unlinkSync(file);
    }
    return true;
  }
  return Object.fromEntries(Object.entries({write, read, remove}).map(([task, run]) =>
    [task, (...args) => {
      try { return run(...args); }
      catch { throw Error("本机密钥存储不可用，未使用明文替代。"); }
    }]));
}

module.exports = { createSecretStore, ownsFrame, localChannels };
