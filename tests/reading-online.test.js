"use strict";

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { createReadingOnline } = require("../src/reading-online");
const arrival = require("../src/library-arrival");
const { withSubjectLock } = require("../src/random-collection");

// Exercise production transformations, note writing and locks against memory
// only. Fail if a helper bypasses the explicit transport supplied by a test.
const original = Module._load;
const unexpected = [];
const obsidian = {
  ...require("../src/host/obsidian-shim"),
  Notice: class {},
  requestUrl: async () => { unexpected.push("network"); throw Error("network disabled"); }
};
Module._load = function (name, ...args) {
  return name === "obsidian" ? obsidian : original.call(this, name, ...args);
};
after(() => { Module._load = original; assert.deepEqual(unexpected, []); });

const row = (id, extra = {}) => ({
  id, type: 2, nsfw: false, locked: false, name: "Series " + id, name_cn: "动画 " + id,
  date: "2023-09-29", eps: 12, summary: "故事简介", platform: "TV", tags: [{ name: "奇幻", count: 52 },{name:"漫画改"}],
  infobox: [{ key: "导演", value: "监督" }, { key: "动画制作", value: "工作室" },
    { key: "别名", value: [{ v: "别称" + id }] }],
  rating: { score: 8.1, total: 10, count: { 8: 9, 9: 1 } }, ...extra
});
const page = (data, extra) => ({ status: 200, json: { total: data.length, data, ...extra } });
const poster = id => "https://lain.bgm.tv/r/400/pic/cover/l/13/c5/" + id + "_Abcd.jpg";
const image = () => {
  const bytes = new Uint8Array(180);
  bytes.set([255, 216, 255, 224]);
  return { status: 200, arrayBuffer: bytes.buffer, headers: { "content-type": "image/jpeg" } };
};

function memory() {
  const files = [], assets = new Map(), folders = new Set();
  const vault = {
    read: async f => f.body,
    cachedRead: async f => f.body,
    adapter: { exists: async p => assets.has(p) },
    getAbstractFileByPath: p => files.find(f => f.path === p) || (folders.has(p) ? {path:p} : null),
    createFolder: async p => { folders.add(p); },
    createBinary: async (p, data) => { assert.ok(!assets.has(p)); assets.set(p, data); },
    create: async (path, body) => {
      assert.ok(!files.some(f => f.path === path));
      const file = { path, body }; files.push(file); return file;
    }
  };
  const plugin = {
    app: { vault }, getAnimeMarkdownFiles: () => files,
    settings: { noteRootFolder: "动画", coverFolder: "封面", bangumiUserId: "LocalOnlyUser",
      netabaEmbedEnabled: false, animeActivityLog: [{ detail: "LocalOnlyHistory" }] }
  };
  function add(id, title = "本地标题") {
    files.push({ path: "动画/" + title + ".md",
      body: '---\nBGM链接: "' + (id ? "https://bgm.tv/subject/" + id : "") +
        '"\n中文名: "' + title + '"\n观看状态: "已看"\n---\nLocalOnlyReview' });
  }
  return { plugin, files, vault, assets, add };
}

test("Long descriptions end on whole characters and keep emoji joiners only in picture sequences",async()=>{
  const {plugin}=memory();
  const net=createReadingOnline(plugin,{request:async()=>page([
    row(51,{summary:"  邮差🧑‍🚀到了。\u200d\n  1\u202e2  <b>3</b>。"}),
    row(52,{summary:"海".repeat(2197)+"🧑‍🚀出门。"})
  ])});
  const {items}=await net.search("动画");
  assert.equal(items.find(x=>x.subjectId==="51").summary,"邮差🧑‍🚀到了。 1 2 3。");
  assert.equal(items.find(x=>x.subjectId==="52").summary,"海".repeat(2197)+"…");
  net.dispose();
});

test("No I/O on creation or blank submission. Only keyword, public tag, sort and paging leave the host", async () => {
  const { plugin, files, add } = memory();
  add(42);
  const calls = [];
  const net = createReadingOnline(plugin, {request: async req => {
    calls.push(req);
    return page([row(42), row(43)], { total: 12, offset: 2 });
  }});
  assert.equal((await net.search("   ")).status, "empty");
  assert.equal((await net.search("超".repeat(141))).status, "error");
  assert.equal(calls.length, 0);
  const got = await net.search("  动画  ", {tag:"奇幻",sort:"heat",page:2,limit:2});
  assert.equal(got.status, "ok");
  assert.deepEqual([got.page,got.hasMore,got.total],[2,true,12]);
  assert.equal(calls.length, 1);
  const [req] = calls;
  assert.equal(req.method, "POST");
  assert.equal(req.url, "https://api.bgm.tv/v0/search/subjects?limit=2&offset=2");
  assert.deepEqual(JSON.parse(req.body), { keyword: "动画", sort: "heat", filter: { type:[2], tag:["奇幻"] } });
  assert.doesNotMatch(JSON.stringify(calls), /LocalOnly|Cookie|Authorization|本地标题/i);
  const [first,second] = got.items;
  assert.equal(first.localId,files[0].path);
  assert.equal(first.status,"看过");
  assert.equal(second.localId,"");
  assert.equal(first.publicScore,8.1);
  assert.equal(first.score,undefined);
  assert.deepEqual(first.titleAliases,["别称42"]);
  assert.equal(first.studio,"工作室");
  assert.deepEqual([first.mediaFormat,first.animeType],["TV","漫画改编"]);
  assert.equal(first.year,"2023");
  assert.equal(first.total,12);
  assert.equal(files.length,1);
  assert.equal(plugin.settings.animeActivityLog.length,1);
});

test("Tag-only search, exact aliases, same-title identities and pagination bounds", async () => {
  const { plugin, add } = memory();
  add(77,"动画 1");
  add(null,"动画 2");
  const requests = [];
  const net = createReadingOnline(plugin, { request: async req => {
    requests.push(JSON.parse(req.body));
    return page([row(1),row(2),row(2)], { total: 3117 });
  }});
  const result = await net.search("", { tag: "科幻",limit:4,page:250 });
  assert.equal(result.hasMore,false);
  assert.equal(result.items.length,2);
  assert.equal(result.items[0].localId,"");
  assert.equal(result.items[1].localId,"动画/动画 2.md");
  assert.deepEqual(requests[0],{keyword:"",filter:{type:[2],tag:["科幻"]},sort:"heat"});
  assert.equal((await net.search("别称2")).items[0].subjectId,"2");
  for (const args of [{page:0},{page:251,limit:4},{page:1.25},{limit:100}])
    assert.equal((await net.search("动画",args)).status,"error");
  assert.equal(requests.length,2);
});

test("Out-of-order search, cancel, identical retry, dispose and unload never restore an old result", async () => {
  const { plugin } = memory();
  const early = Promise.withResolvers();
  let calls = 0;
  const net = createReadingOnline(plugin, {request: () => ++calls === 1 ? early.promise : page([row(calls)])});
  const old = net.search("动画");
  const latest = await net.search("动画");
  assert.equal((await old).status,"cancelled");
  early.reject(Error("late rejection"));
  const [before] = latest.items;
  assert.equal(before.subjectId,"2");
  net.cancel();
  assert.equal(await net.openSource(before),false);
  assert.equal((await net.collect(before)).status,"cancelled");
  assert.equal((await net.search("动画")).items[0].subjectId,"3");
  net.dispose();
  assert.equal((await net.search("动画")).status,"cancelled");
  const next = createReadingOnline(plugin,{request: () => {calls++;}});
  plugin.unloaded = true;
  assert.equal((await next.search("动画")).status,"cancelled");
  assert.equal(calls,3);
});

test("Offline, timeout, server throttling, malformed fields and empty pages return actionable states", async () => {
  const { plugin } = memory();
  const navigator = {onLine:false};
  const replies = [new Promise(()=>{}), {status:429}, {status:503}, {status:200,text:"<html>"},
    page([row(4)],{offset:8}), page([]), page([row(2,{locked:true})],{total:34}), page([row(5)])];
  const net = createReadingOnline(plugin, {navigator,timeoutMs:15,request:()=>replies.shift()});
  for (const status of ["offline","timeout","limited","error","error","error","empty","empty","ok"]) {
    const result = await net.search("动画");
    assert.equal(result.status,status);
    if (status !== "ok") {
      assert.ok(result.message);
      assert.deepEqual(result.items,[]);
      assert.doesNotMatch(result.message,/html|LocalOnly/);
    }
    if (status === "empty" && result.total) assert.equal(result.hasMore,true);
    navigator.onLine = true;
  }
  assert.equal(replies.length,0);
});

test("Reject unsafe recipients and forged rows. Missing announcement dates, synopsis and posters remain optional", async () => {
  const { plugin,files } = memory();
  const raw = [
    row(1,{type:4}),row(2,{nsfw:true}),row(3,{nsfw:undefined}),row(4,{locked:true}),
    row(5,{infobox:[{key:"年龄分级",value:"Ｒ１８"}]}),row(6,{tags:["成人向"]}),row(-1),
    row(7,{name_cn:"<img onerror=1>",name:"[[external]]"}),row("8"),
    row(9,{date:null,summary:null,images:{common:"https://lain.bgm.tv.evil.invalid/a",medium:poster(9000)},
      rating:{score:51},eps:-1,userRating:10,url:"javascript:bad"}),row(10,{images:{common:"file:///x"}})
  ];
  const opened = [], requests = [];
  const net = createReadingOnline(plugin,{request: req=>{requests.push(req);return page(raw);},
    openExternal: url=>{ opened.push(url); return true; }});
  const result = await net.search("动画");
  assert.deepEqual(result.items.map(i=>i.subjectId),["9","10"]);
  const [item] = result.items;
  assert.deepEqual([item.year,item.publicScore,item.total,item.summary],["",null,0,""]);
  assert.equal(item.userRating,undefined);
  item.url = "file:///bad";
  item.subjectId = "99";
  assert.equal(await net.openSource(item),true);
  assert.deepEqual(opened,["https://bgm.tv/subject/9"]);
  assert.equal(await net.openSource({...item}),false);
  assert.equal((await net.collect({...item})).status,"cancelled");
  assert.equal(await net.cover(item),"");
  assert.equal(await net.cover(result.items[1]),"");
  assert.equal(requests.length,1);
  assert.equal(files.length,0);
});

test("CORS-safe poster decoding deduplicates work and refuses HTML, oversized and failed images", async () => {
  const { plugin } = memory(), calls = [];
  const network = async req => {
    if (req.method === "POST") return page([1,2,3,4].map(id=>row(id,{images:{common:poster(id)}})));
    calls.push(req);
    if (req.url === poster(1)) return image();
    if (req.url === poster(2)) return {...image(),headers:{"Content-Type":"text/html"}};
    if (req.url === poster(3)) return {...image(),arrayBuffer:new Uint8Array(1600000).buffer};
    throw Error("CORS");
  };
  const net = createReadingOnline(plugin,{request:network});
  const {items} = await net.search("动画");
  const covers = await Promise.all([items[0],...items].map(net.cover));
  assert.match(covers[0],/^data:image\/jpeg;base64,/);
  assert.equal(covers[1],covers[0]);
  assert.deepEqual(covers.slice(2),["","",""]);
  assert.equal(calls.length,4);
  assert.ok(calls.every(r=>!r.body && !r.headers.Cookie && !r.headers.Authorization));
});

test("Cover queue limits requests and releases waiting cards when the reader switches pages", async () => {
  const { plugin } = memory();
  let count = 0;
  const net = createReadingOnline(plugin,{request: req=>{
    if(req.method === "POST")return page([1,2,3,4,5,6].map(id=>row(id,{images:{common:poster(id)}})));
    count++;
    return new Promise(()=>{});
  }});
  const initial = await net.search("动画");
  const pending = Promise.all(initial.items.map(net.cover));
  assert.equal(count,3);
  net.cancel();
  assert.deepEqual(await pending,["","","","","",""]);
  assert.equal(count,3);
  assert.equal((await net.search("动画")).status,"ok");
  assert.equal(await net.cover(initial.items[0]),"");
});

test("Only explicit collect writes an anonymous local wish. The normal note and receipt are created exactly once", async t => {
  const { plugin,files,assets } = memory();
  const receipt = t.mock.method(arrival,"finishImport",async () => { throw Error("view closed"); });
  const requests = [];
  const net = createReadingOnline(plugin, {request: async req=>{
    requests.push(req);
    if(req.method!=="POST")return image();
    return page([row(7,{images:{common:poster(7)},userRating:9,personalScore:9})]);
  }});
  const [item] = (await net.search("动画")).items;
  await net.cover(item);
  assert.deepEqual([files.length,assets.size],[0,0]);
  const first = net.collect(item);
  const second = await net.collect(item);
  assert.equal(second.status,"busy");
  const result = await first;
  assert.equal(result.status,"created");
  assert.equal(result.localId,"动画/2023/10月新番/动画 7.md");
  assert.equal(item.localId,result.localId);
  assert.equal(item.status,"想看");
  assert.deepEqual([files.length,assets.size],[1,1]);
  assert.ok(assets.has("封面/bangumi-cover-7.jpg"));
  const note = files[0];
  assert.match(note.body,/BGM链接: "https:\/\/bgm.tv\/subject\/7"/);
  assert.match(note.body,/观看状态: "想看"/);
  assert.match(note.body,/番名别名: "别称7"/);
  assert.doesNotMatch(note.body,/LocalOnly|我的评分: "9"/);
  assert.equal(arrival.takeCreate(plugin,note.path,note.body),true);
  assert.equal(receipt.mock.callCount(),1);
  assert.equal(plugin.settings.animeActivityLog[0].type,"import");
  assert.equal((await net.collect(item)).status,"existing");
  assert.equal(files.length,1);
  assert.equal(receipt.mock.callCount(),1);
  assert.deepEqual(requests.map(r=>r.method),["POST","GET"]);
  assert.doesNotMatch(JSON.stringify(requests),/LocalOnly/);
});

test("Refresh IDs after slow covers, respect the common lock and avoid overwrite on a filename collision", async () => {
  const { plugin, add, files, assets, vault } = memory();
  const slow = Promise.withResolvers();
  const net = createReadingOnline(plugin,{request:async req=>req.method==="POST"
    ? page([row(9,{images:{common:poster(9)}}),row(10),row(11)]) : slow.promise});
  const [one,two,three] = (await net.search("动画")).items;
  const first = net.collect(one);
  add(9,"改名的笔记");
  slow.resolve(image());
  const existing = await first;
  assert.equal(existing.status,"existing");
  assert.equal(existing.localId,files[0].path);
  assert.equal(assets.size,0);
  await withSubjectLock(vault,10,async () => {
    assert.equal((await net.collect(two)).status,"busy");
  });
  files.push({path:"动画/2023/10月新番/动画 11.md",body:"保留原内容"});
  assert.equal((await net.collect(three)).status,"error");
  assert.equal(files[1].body,"保留原内容");
  assert.equal(files.length,2);
});

test("Read failures, switched library and cancellation cannot leak local errors or create a note", async () => {
  const { plugin,add,vault,files } = memory();
  add(8);
  vault.read = vault.cachedRead = async () => {throw Error("LocalOnlySecret");};
  const net = createReadingOnline(plugin, {request:()=>page([row(10)])});
  const result = await net.search("动画");
  assert.equal(result.status,"ok");
  assert.match(result.message,/本地/);
  const got = await net.collect(result.items[0]);
  assert.equal(got.status,"error");
  assert.doesNotMatch(JSON.stringify([result,got]),/LocalOnlySecret/);
  plugin.settings.noteRootFolder = "不同的目录";
  assert.equal((await net.collect(result.items[0])).status,"cancelled");
  assert.equal(await net.openSource(result.items[0]),false);
  assert.equal(files.length,1);

  const second = memory();
  const another = createReadingOnline(second.plugin, {request: req => req.method==="POST" ?
    page([row(101,{images:{common:poster(101)}})]) : new Promise(()=>{})});
  const [hit] = (await another.search("动画")).items;
  const saving = another.collect(hit);
  another.dispose();
  assert.equal((await saving).status,"cancelled");
  assert.equal(second.files.length,0);
});

test("A missing larger poster may fall back to a smaller one. A 429 never triggers another request", async () => {
  const { plugin } = memory(), urls = [];
  const rows = [7,8].map(id=>row(id,{images:{common:poster(id),medium:poster(id).replace("/400/","/800/")}}));
  const net = createReadingOnline(plugin, {request: async req => {
    if(req.method==="POST")return page(rows);
    urls.push(req.url);
    if(req.url===rows[0].images.medium)return {status:404};
    if(req.url===rows[1].images.medium)return {status:429};
    return image();
  }});
  const { items } = await net.search("动画");
  assert.match(await net.cover(items[0]),/^data:image\/jpeg/);
  assert.equal(await net.cover(items[1]),"");
  assert.deepEqual(urls,[rows[0].images.medium,poster(7),rows[1].images.medium]);
});

test("An image timeout cannot block a text-only import or attach an unrelated URL", async () => {
  const { plugin, files, assets } = memory();
  const net = createReadingOnline(plugin, {request:req=>req.method==="POST"
    ? page([row(55,{images:{medium:poster(55),large:poster(56)}})]) : new Promise(()=>{})});
  const [item] = (await net.search("动画")).items;
  item.cover = "file:///untrusted";
  item.title = "unsafe replacement";
  const saved = await net.collect(item);
  net.dispose();
  assert.equal(saved.status,"created");
  assert.ok(files[0].body.includes(poster(55)));
  assert.ok(!files[0].body.includes(poster(56)));
  assert.doesNotMatch(files[0].body,/untrusted|unsafe replacement/);
  assert.equal(assets.size,0);
});
