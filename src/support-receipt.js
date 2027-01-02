"use strict";
// Public verification only. The paid order and the private issuer stay on the
// author's machine. Neither a login, a counter nor a local flag is proof.
const VERIFY_SPKI = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE_UGpYNQz0fRnPMcLrQ3b-Kb-Lr3lqHyWfo_2A6Km9m-F5HnlVAVuc7yKuQ1OH1VS5ELNu9YJQhYoD_qTcFP1Rw";
const DB = "roxymi-support-v1";
const encode = text => new TextEncoder().encode(text);
const opening = new WeakMap();

function decode(win, data) {
  const base64 = data.replace(/-/g, "+").replace(/_/g, "/");
  const raw = win.atob(base64);
  if (win.btoa(raw).replace(/=+$/, "") !== base64) throw Error("noncanonical");
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

async function authentic(win, code, ticket) {
  try {
    if (typeof ticket !== "string" || ticket.length !== 124 ||
        !/^RX1-[0-9A-F]{24}$/.test(code)) return false;
    const match = /^RXM1\.([0-9a-f]{32})\.([A-Za-z0-9_-]{86})$/.exec(ticket);
    if (!match) return false;
    const api = win.crypto.subtle;
    const key = await api.importKey("spki", decode(win, VERIFY_SPKI),
      { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await api.verify({ name:"ECDSA", hash:"SHA-256" }, key, decode(win, match[2]),
      encode("roxymi:souvenir:v1|" + code + "|" + match[1]));
  } catch (_) {
    return false;
  }
}

function database(win) {
  if (opening.has(win)) return opening.get(win);
  const pending = new Promise((resolve, reject) => {
    const req = win.indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("private");
    req.onblocked = req.onerror = () => reject(Error("unavailable"));
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { opening.delete(win); db.close(); };
      db.onclose = () => opening.delete(win);
      resolve(db);
    };
  });
  opening.set(win, pending);
  pending.catch(() => opening.delete(win));
  return pending;
}

async function transaction(win, id, value, insertOnly=false) {
  const db = await database(win);
  return new Promise((resolve, reject) => {
    const write = value !== undefined;
    const tx = db.transaction("private", write ? "readwrite" : "readonly");
    const store = tx.objectStore("private");
    const req = store.get(id);
    req.onsuccess = () => {
      if (!write || (insertOnly && req.result)) return;
      try {
        if (value === null) store.delete(id);
        else store.put(value, id);
      } catch (_) { tx.abort(); }
    };
    tx.oncomplete = () => resolve(!write || (insertOnly && req.result) ? req.result : value);
    tx.onabort = () => reject(Error("storage"));
  });
}

// Provision only on request. The browser keeps this random key non-exportable.
// There are no hardware identifiers or account data in a claim code.
async function device(win, create=false) {
  const api = win.crypto.subtle;
  let key = await transaction(win, "device");
  if (!key && create) {
    const fresh = await api.generateKey({ name:"HMAC", hash:"SHA-256", length:256 }, false, ["sign"]);
    key = await transaction(win, "device", fresh, true);
  }
  if (!key) return "";
  if (key.extractable !== false || key.algorithm.name !== "HMAC") throw Error("key");
  const bytes = new Uint8Array(await api.sign("HMAC", key, encode("roxymi:device:v1")));
  return "RX1-" + Array.from(bytes.slice(0,12), n => n.toString(16).padStart(2, "0")).join("").toUpperCase();
}

async function verified(win) {
  try {
    const ticket = await transaction(win, "receipt");
    if (!ticket) return false;
    return await authentic(win, await device(win), ticket);
  } catch (_) { return false; }
}

async function redeem(win, text) {
  const ticket = String(text || "").trim();
  const code = await device(win);
  if (!code || !await authentic(win, code, ticket)) return false;
  await transaction(win, "receipt", ticket);
  return verified(win);
}

module.exports = {
  verified, redeem, requestCode:win=>device(win,true),
  remove:win=>transaction(win,"receipt",null)
};
