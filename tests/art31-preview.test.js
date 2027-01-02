"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const picks = require("../src/gallery-picks");
const { qrCells, drawCode } = require("../src/mobile-episode-share");

test("consolidated costume and expression links match both catalogue editions", () => {
  const [clothes, white, faces] = picks.themes[0][1];
  assert.equal(picks.count,19);
  assert.equal(clothes.key,"meikyu01");
  assert.equal(faces.caption,"神态差分");
  assert.ok(picks.matchesSource(faces.label,"动画官网 · 洛琪希 · 神态三视图"));
  assert.ok(picks.matchesSource(clothes.label,"动画官网 · 洛琪希 · 迷宫篇"));
  assert.ok(!picks.matchesSource(white.label,clothes.label));
  assert.ok(!picks.matchesSource(white.label,"__proto__"));
});

test("a private folder supplies exact artwork IDs only, without filesystem enumeration", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"roxymi-linked-"));
  const prefs = path.join(root,"previews.json");
  const localRoot = path.join(root,"art");
  fs.mkdirSync(localRoot);
  const cover = path.join(localRoot,"pixiv_87221736.jpg");
  fs.writeFileSync(cover,Buffer.alloc(70,36));
  t.after(()=>{fs.unlinkSync(cover);fs.unlinkSync(prefs);fs.rmdirSync(localRoot);fs.rmdirSync(root);});
  const m={exports:{}};
  const code = fs.readFileSync(path.join(__dirname,"../src/gallery-local-previews.js"),"utf8");
  const sandbox = {isDesktopNodeAvailable:()=>true,tryRequireNode:n=>require(n),pickNativeFolderOnDesktop:async()=>localRoot};
  new Function("module","require","process",code)(m,()=>sandbox,{env:{ROXYMI_GALLERY_PREFS_DIR:root}});
  const local=m.exports.localReferences();
  assert.ok(!local.connected);
  await assert.rejects(local.choose(["888888"]));
  assert.ok(await local.choose(["87221736"]));
  assert.deepEqual(await local.read("87221736"),new Uint8Array(70).fill(36));
  assert.equal(await local.read("1234567"),undefined);
  assert.equal(await local.read("../87221736"),undefined);
  assert.ok(m.exports.localReferences().connected);
  await local.disconnect();
  assert.ok(!m.exports.localReferences().connected);
  assert.equal(await local.read("87221736"),undefined);
  assert.equal(fs.statSync(cover).size,70);
});

test("public plan has a dedicated QR, and the old LAN/claim QR stays byte-compatible", () => {
  const src=fs.readFileSync(path.join(__dirname,"../src/author-support.js"),"utf8");
  const url=src.match(/const url = "(https:\/\/afdian\.com\/order\/create\?[^"]+)"/)[1];
  assert.equal(new URL(url).searchParams.get("product_type"),"0");
  assert.equal(new URL(url).searchParams.get("plan_id"),"6227a234042011f2946b525400c8052f");
  const canvas={getContext(){return {fillRect(){}}}};
  drawCode(canvas,url);assert.equal(canvas.width,270);
  assert.equal(qrCells(url,5).length,37);
  assert.throws(()=>qrCells("x".repeat(107),5));
  drawCode(canvas,'RX1-'+'45'.repeat(12));assert.equal(canvas.width,246);
  assert.equal(qrCells("x".repeat(78)).length,33);
  assert.throws(()=>qrCells("x".repeat(79)));
});
