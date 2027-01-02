"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { setTimeout: wait } = require("node:timers/promises");

// No Obsidian, persistent settings, or physical network adapter in this suite.
const env = require.resolve("../src/platform-env.js");
const original = require.cache[env];
require.cache[env] = { loaded: true, exports: { tryRequireNode: name => require("node:" + name) } };
test.after(() => { if (original) require.cache[env] = original; else delete require.cache[env]; });
const { openSession } = require("../src/mobile-link");
const { makeBatch, previewChanges, MAX_BYTES } = require("../src/mobile-sync");

function fixture() {
  const item = { file: { path: "private-note/demo.md" }, name: "折纸飞行社", state: "在看",
    totalEpisodes: 12, watchedEpisodes: 1, personalScore: 8, tags: "校园 私密标记",
    watchUrl: "file:///private-video.mp4", subjectId: "private-subject" };
  const snapshot = makeBatch([item, { ...item, file: { path: "private-note/second.md" },
    name: "</script><script>testHidden()</script>" }], {}, "a".repeat(32));
  const data = { format: snapshot.page.format, batch: snapshot.page.batch,
    changes: [{ id: 0, watchedEpisodes: 2, score: 8.7 }] };
  let writes = 0, stopped = 0;
  const plugin = { settings: { mobileSyncReceipt: snapshot.receipt },
    app: { vault: { getAbstractFileByPath: path => ({ path }), read: async () => "fake text" } },
    collectDashboardItems: async () => [item], quickUpdateAnimeNote: async () => { writes++; } };
  const previews = [];
  const options = { confirmed: true, localOnly: true, ttl: 15000,
    isCurrent: () => snapshot.receipt === plugin.settings.mobileSyncReceipt,
    accept: text => { previews.push(previewChanges(plugin, text)); },
    onStop: () => { stopped++; } };
  return { snapshot, data, item, plugin, previews, options, get writes() { return writes; },
    get stopped() { return stopped; } };
}
async function open(t, f, overrides = {}) {
  const session = await openSession(null, f.snapshot, { ...f.options, ...overrides, localOnly: true });
  t.after(() => session.stop());
  assert.equal(new URL(session.url).hostname, "127.0.0.1");
  return session;
}
function request(session, opts = {}) {
  const url = new URL(session.url);
  assert.equal(url.hostname, "127.0.0.1");
  const { path = url.pathname, method = "GET", body = "", headers = {} } = opts;
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: url.hostname, port: url.port, path, method, headers,
      agent: false, timeout: 3000 }, res => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", s => { text += s; });
      res.on("end", () => resolve({ status: res.statusCode, text, headers: res.headers }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(Error("timeout")));
    req.end(body);
  });
}
function post(s, value, headers = {}) {
  const body = typeof value === "string" ? value : JSON.stringify(value);
  return request(s, { method: "POST", body, headers: { Origin: new URL(s.url).origin,
    "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), ...headers } });
}

test("phone link requires confirmation, bounded lifetime and a matched receipt", async t => {
  const f = fixture();
  for (const opts of [{ confirmed: false }, { ttl: 900001 }, { ttl: 0 }, { isCurrent: null }, { accept: null }])
    await assert.rejects(open(t, f, opts));
  f.snapshot.page.batch = "b".repeat(32);
  await assert.rejects(open(t, f));
  assert.equal(f.stopped, 0);
});

test("only the exact unproxied link can retrieve a restricted phone page", async t => {
  const f = fixture(), s = await open(t, f);
  const { pathname } = new URL(s.url);
  assert.match(pathname, /^\/[\w-]{43}$/);
  for (const opts of [{ path: "/" }, { path: pathname + "?other" }, { path: pathname + "/other" },
    ...[{ Host: "other.invalid" }, { Origin: "https://other.invalid" }, { Referer: "https://other.invalid" },
      { Via: "relay" }, { "X-Forwarded-Host": "relay" }, { "Sec-Fetch-Site": "cross-site" }].map(headers => ({ headers }))]) {
    const reply = await request(s, opts);
    assert.equal(reply.status, 404);
    assert.equal(reply.text, "");
  }
  assert.equal((await request(s, { method: "PUT" })).status, 405);
  const head = await request(s, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.text, "");
  assert.equal(s.connected, false);
  assert.equal((await post(s, f.data)).status, 403);
  const { text, status, headers } = await request(s);
  assert.equal(status, 200);
  assert.equal(s.connected, true);
  assert.match(headers["content-type"], /^text\/html/);
  assert.match(headers["cache-control"], /no-store/);
  assert.equal(headers["referrer-policy"], "no-referrer");
  assert.equal(headers["x-content-type-options"], "nosniff");
  const csp = headers["content-security-policy"];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  const nonce = csp.match(/script-src 'nonce-([a-f0-9]{32})'/)[1];
  assert.ok(text.includes('<script nonce="' + nonce + '">'));
  assert.ok(text.includes("折纸飞行社") && text.includes("发回电脑"));
  assert.ok(!text.includes(pathname) && !/private-|私密标记|<script>testHidden/.test(text));
  assert.equal(f.previews.length, 0);
});

test("reject forged origin, unsafe envelope, unknown fields and invalid changes before preview", async t => {
  const f = fixture(), s = await open(t, f);
  await request(s);
  for (const [headers, code] of [
    [{ Origin: "null" }, 404], [{ Origin: "https://other.invalid" }, 404],
    [{ Origin: "" }, 403], [{ "Content-Type": "text/plain" }, 403],
    [{ "Content-Encoding": "gzip" }, 413], [{ "Content-Length": MAX_BYTES + 1 }, 413]
  ]) assert.equal((await post(s, f.data, headers)).status, code);
  assert.equal((await post(s, "")).status, 413);
  const good = f.data.changes[0];
  for (const invalid of ["{", { ...f.data, batch: "b".repeat(32) }, { ...f.data, action: "apply" },
    ...[[], [good, good], [good, { id: 1, score: 12 }], [{ ...good, path: "other.md" }],
      [{ ...good, id: 2 }], [{ ...good, id: -1 }], [{ id: 0, watchedEpisodes: 13 }],
      [{ id: 0, score: 7.77 }]].map(changes => ({ ...f.data, changes }))]) {
    const res = await post(s, invalid);
    assert.equal(res.status, 400);
    assert.equal(res.text, "");
  }
  assert.equal(f.previews.length, 0);
  assert.equal((await post(s, f.data)).status, 202);
  assert.equal(f.previews.length, 1);
  assert.equal(f.writes, 0);
});

test("single return creates a preview without applying it, blocks replay and stops", async t => {
  const f = fixture(), s = await open(t, f);
  await request(s);
  const replies = await Promise.all([post(s, f.data), post(s, f.data)]);
  assert.equal(replies.filter(r => r.status === 202).length, 1);
  assert.ok(replies.some(r => r.status === 410 || r.status === 409));
  assert.deepEqual(JSON.parse(replies.find(r => r.status === 202).text), { received: true });
  assert.equal(f.previews.length, 1);
  const { rows } = await f.previews[0];
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "ready");
  assert.deepEqual(rows[0].details, ["已看 1 → 2", "评分 8 → 8.7"]);
  assert.deepEqual(rows[0].patch, { _skipAutoPush: true, watchedEpisodes: 2, score: 8.7 });
  assert.equal(f.writes, 0);
  assert.equal(f.item.watchedEpisodes, 1);
  assert.equal(f.item.personalScore, 8);
  await wait(700);
  assert.equal(s.closed, true);
  assert.equal(f.stopped, 1);
  await assert.rejects(request(s), { code: "ECONNREFUSED" });
});

test("changed desktop notes are conflicts and superseded receipts are rejected", async t => {
  const f = fixture(), first = await open(t, f);
  await request(first);
  f.item.watchedEpisodes = 4;
  assert.equal((await post(first, f.data)).status, 202);
  assert.equal((await f.previews[0]).rows[0].kind, "conflict");
  first.stop();
  const second = await open(t, f);
  await request(second);
  f.plugin.settings.mobileSyncReceipt = null;
  assert.equal((await post(second, f.data)).status, 410);
  assert.equal((await request(second)).status, 410);
  assert.equal(f.previews.length, 1);
  assert.equal(f.writes, 0);
});

test("cancel and expiry both close the socket and notify once", async t => {
  const f = fixture(), s = await open(t, f);
  await request(s);
  s.stop(); s.stop();
  assert.equal(s.closed, true);
  assert.equal(f.stopped, 1);
  await assert.rejects(post(s, f.data), { code: "ECONNREFUSED" });
  const expiring = await open(t, f, { ttl: 65 });
  await wait(200);
  assert.equal(expiring.closed, true);
  await assert.rejects(request(expiring), { code: "ECONNREFUSED" });
  assert.equal(f.stopped, 2);
  assert.equal(f.previews.length, 0);
});

test("another upload is blocked while receiving, and a receipt change cancels the pending body", async t => {
  const f = fixture();
  let entered, signalled = false, current = true;
  const receiving = new Promise(resolve => { entered = resolve; });
  const s = await open(t, f, { isCurrent: () => {
    if (signalled) entered();
    return current;
  } });
  await request(s);
  const body = JSON.stringify(f.data);
  signalled = true;
  const req = http.request(s.url, { method: "POST", agent: false, timeout: 3000, headers: {
    Origin: new URL(s.url).origin, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } });
  const result = new Promise((resolve, reject) => {
    req.on("response", res => { res.resume(); res.on("end", () => resolve(res.statusCode)); });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(Error("timeout")));
  });
  req.write(body.slice(0, 8));
  await Promise.race([receiving, result.then(() => assert.fail("pending body ended early"))]);
  const next = await post(s, f.data);
  current = false;
  req.end(body.slice(8));
  assert.equal(await result, 410);
  assert.equal(next.status, 409);
  assert.equal(f.previews.length, 0);
});
