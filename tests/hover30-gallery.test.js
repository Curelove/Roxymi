"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");

const source = fs.readFileSync(require.resolve("../src/v08-gallery-sanctuary.js"), "utf8");
function gallery() {
  const timers = new Map();
  const win = {
    setTimeout(callback, ms) {
      timers.set(callback, ms);
      return callback;
    },
    clearTimeout(id) { timers.delete(id); }
  };
  function createElement(tagName) {
    const events = {}, classes = new Set();
    return {
      tagName,
      classList: {
        contains: cls => classes.has(cls),
        add: cls => classes.add(cls),
        remove: cls => classes.delete(cls)
      },
      setAttribute(key, val) { this[key] = val; },
      appendChild() {},
      insertAdjacentHTML() {},
      addEventListener(type, cb) { events[type] = cb; },
      fire(type, data = {}) {
        const ev = {
          target: this,
          stopPropagation() { this.stopped = true; },
          preventDefault() { this.prevented = true; },
          ...data
        };
        return Promise.resolve(events[type](ev)).then(() => ev);
      }
    };
  }
  const module = { exports: {} };
  // Keep the production exports unchanged. The browser replay exercises these via renderGallerySanctuary.
  vm.runInNewContext(source + "\nObject.assign(module.exports, {unhangBtn, bindPiece});", {
    module, require: () => ({}), window: win, document: { createElement }
  });
  return { ...module.exports, timers, createElement };
}

test("画册通用按钮不在悬停、按下或聚焦时重设命中区域", () => {
  const css = gallery().GALLERY_SANCTUARY_CSS.replace(/\/\*[^]*?\*\//g, "");
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(",").some(s => /^\.bmgs-root (?:button|\.bmgs-unhang):(?:hover|active|focus|focus-visible)$/.test(s.trim()))) continue;
    assert.doesNotMatch(body, /(?:^|;)\s*(?:padding|margin|width|height|transform|scale|translate)\s*:/, selectors);
  }
});

test("首次仅确认，取消、失焦、超时、连点、正在移除时均不误删", async () => {
  const { unhangBtn, timers } = gallery();
  const item = { localPath: "demo.png" };
  let count = 0, release;
  const b = unhangBtn(item, {
    onDeleteItem(ill) {
      assert.equal(ill, item);
      ++count;
      return new Promise(resolve => { release = resolve; });
    }
  });
  const click = (detail=1) => b.fire("click", { detail });
  assert.ok((await click()).stopped);
  assert.match(b["aria-label"], /确认.*回收站/);
  await click(2);
  assert.equal(count, 0);
  assert.ok((await b.fire("keydown", { key: "Escape" })).prevented);
  assert.equal(timers.size, 0);
  await click();
  await b.fire("blur");
  await click();
  const [[timeout,ms]] = timers;
  assert.equal(ms, 3000);
  timeout();
  assert.equal(timers.size, 0);
  await click();
  assert.equal(count, 0);
  const pending = click();
  assert.equal(b.disabled, true);
  await click();
  assert.equal(count, 1);
  release();
  await pending;
  assert.equal(b.disabled, false);
  assert.ok(!b.classList.contains("is-armed"));
  assert.equal(timers.size, 0);
});

test("按键属于聚焦的控件，移除记录不会触发画作预览", async () => {
  const { unhangBtn, bindPiece, createElement } = gallery();
  let opened = 0, removed = 0;
  const piece = createElement("div");
  const ctx = { onOpenLightbox() { ++opened; }, onDeleteItem() { ++removed; } };
  const item = { title: "本地样例", localPath: "https://example.org/picture.jpg" };
  bindPiece(piece, item, [item], 0, ctx);
  const b = unhangBtn(item, ctx);
  for (const key of ["Enter", " "]) {
    const child = await piece.fire("keydown", { key, target: b });
    assert.ok(!child.prevented);
    assert.ok((await b.fire("keydown", { key, repeat: true })).prevented);
    await b.fire("click", { detail: 0 });
    if (!removed) assert.equal(b["aria-label"], "确认移除画作记录");
  }
  assert.equal(removed, 1);
  assert.equal(opened, 0);
  await piece.fire("keydown", { key: "Enter" });
  assert.equal(opened, 1);
});
