const assert = require("node:assert/strict");
const test = require("node:test");
const Module = require("node:module");
const path = require("node:path");

// 使用实际订阅匹配、RSS 解析和轮询代码。隔离文件、客户端、宿主及网络依赖。
const service = require.resolve("../src/anime-download-service.js");
const originalLoad = Module._load;
let poll;
try {
  Module._load = function (id, parent, main) {
    if (parent?.filename !== service) return originalLoad.call(this, id, parent, main);
    if (id === "./platform-env.js") return {
      isDesktopNodeAvailable: () => true, isMobileEnv: () => false, tryRequireNode: () => null,
      normalizeUnicodeNfc: (value) => String(value).normalize("NFC"), crossPlatformPath: path,
      crossPlatformFs: { existsSync: () => false }
    };
    if (id === "./downloader-adapters.js") return {
      detectQbittorrentCliStatus: () => ({ installed: true, enabled: true }),
      resolveActiveDownloaderId: (plugin) => plugin.adapter,
      canDownloaderAutoFollow: () => true
    };
    return {};
  };
  poll = require(service).pollPluginRssSubscriptions;
} finally {
  Module._load = originalLoad;
  delete require.cache[service];
}

const hash = "a".repeat(40);
const xml = '<item><title>[Sub] 追更测试 [02][1080p]</title><link>https://example.invalid/show-' + hash + '.html</link></item>';
function fixture() {
  const item = { name: "追更测试", watchedEpisodes: 1, state: "在看" };
  const sub = { enabled: true, animeName: item.name, rssUrl: "https://example.invalid/rss/test", matchedHashes: [] };
  const map = { [item.name]: sub };
  const plugin = {
    settings: { pluginRssSubscriptions: map }, adapter: "qb_cli",
    collectDashboardItems: async () => [item],
    saveSettings: async () => { plugin.saved = true; }
  };
  const calls = [];
  const options = {
    fetchRssXmlFn: async () => xml, localInspectOverride: () => null,
    dispatchFn: async (_plugin, _item, targets) => {
      calls.push(...targets.map(t => t.infoHash));
      return { ok: true };
    }
  };
  const single = { ...options, targetItem: item, allowConcurrentSingle: true, forceAll: true };
  return { plugin, sub, map, item, calls, options, single };
}

for (const [name, change] of Object.entries({
  pause: ({ sub }) => { sub.enabled = false; },
  resume: ({ sub }) => { sub.updatedAt = 5; },
  delete: ({ map, item }) => { delete map[item.name]; },
  replace: ({ map, item, sub }) => { map[item.name] = { ...sub }; },
  source: ({ sub }) => { sub.rssUrl += "-new"; },
  filter: ({ sub }) => { sub.mustContain = "1080p"; },
  path: ({ sub }) => { sub.savePath = "changed"; },
  adapter: ({ plugin }) => { plugin.adapter = "aria2"; },
  unload: ({ plugin }) => { plugin.unloaded = true; }
})) {
  test("ignore stale RSS after " + name, async () => {
    const f = fixture();
    const response = Promise.withResolvers();
    const pending = poll(f.plugin, { ...f.single, fetchRssXmlFn: () => response.promise });
    change(f);
    response.resolve(xml);
    const result = await pending;
    assert.equal(result.checked, 1);
    assert.deepEqual(f.calls, []);
    assert.equal(f.plugin.saved, undefined);
    assert.equal(f.sub.lastCheckStatus, undefined);
  });
}

test("late rejection cannot mark a paused rule as failed", async () => {
  const f = fixture();
  const res = await poll(f.plugin, { ...f.options, fetchRssXmlFn: async () => {
    f.sub.enabled = false;
    throw Error("cancelled");
  } });
  assert.equal(res.errorCount, 0);
  assert.equal(f.sub.lastError, undefined);
});

for (const first of ["options", "single"]) {
  test("overlap: " + first + " owns the rule until dispatch finishes", async () => {
    const f = fixture();
    const started = Promise.withResolvers();
    const done = Promise.withResolvers();
    const pending = poll(f.plugin, { ...f[first], dispatchFn: async (...args) => {
      started.resolve();
      await done.promise;
      return f.options.dispatchFn(...args);
    } });
    await Promise.race([started.promise, pending.then(() => assert.fail("dispatch never started"))]);
    const other = first === "single" ? f.options : f.single;
    const busy = await poll(f.plugin, other);
    assert.equal(busy.checked, 0);
    assert.match(busy.skipMessage, /正在检查/);
    done.resolve();
    assert.equal((await pending).dispatched, 1);
    assert.equal((await poll(f.plugin, other)).dispatched, 0);
    assert.deepEqual(f.calls, [hash]);
  });
}

test("pausing during dispatch retains only accepted hashes for resume", async () => {
  const f = fixture();
  await poll(f.plugin, { ...f.single, dispatchFn: async (...args) => {
    f.sub.enabled = false;
    return f.options.dispatchFn(...args);
  } });
  assert.equal(f.sub.lastCheckStatus, undefined);
  assert.deepEqual(f.sub.matchedHashes, [hash]);
  f.sub.enabled = true;
  assert.equal((await poll(f.plugin, f.options)).dispatched, 0);
  assert.deepEqual(f.calls, [hash]);
});

test("failed dispatch releases both locks for a retry", async () => {
  const f = fixture();
  await assert.rejects(poll(f.plugin, { ...f.options, dispatchFn: async () => { throw Error("offline"); } }), /offline/);
  assert.equal((await poll(f.plugin, f.options)).dispatched, 1);
});

test("unload stops the rest of the batch", async () => {
  const f = fixture();
  f.map.other = { ...f.sub, animeName: "other" };
  let requests = 0;
  await poll(f.plugin, { ...f.options, fetchRssXmlFn: async () => {
    requests++;
    f.plugin.unloaded = true;
    return xml;
  } });
  assert.equal(requests, 1);
  assert.deepEqual(f.calls, []);
});

test("a partially acknowledged RSS batch retries only unconfirmed episodes", async () => {
  const f=fixture(), second="b".repeat(40);
  f.options.fetchRssXmlFn=async()=>xml+xml.replace("[02]","[03]").replace(hash,second);
  f.options.dispatchFn=async(_p,_i,targets)=>{
    f.calls.push(targets.map(t=>t.infoHash));
    return f.calls.length===1?{ok:true,acceptedIndexes:[1]}:{ok:true};
  };
  const first=await poll(f.plugin,f.options);
  assert.equal(first.dispatched,1);assert.equal(first.errorCount,1);
  assert.deepEqual(f.sub.matchedHashes,[f.calls[0][1]]);
  assert.equal((await poll(f.plugin,f.options)).dispatched,1);
  assert.deepEqual(f.calls[1],[f.calls[0][0]]);
  assert.equal((await poll(f.plugin,f.options)).dispatched,0);
});