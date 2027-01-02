"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// Use only the local host's functional shim. No test dials Bangumi or opens a vault.
const original = Module._load;
let api;
try {
  Module._load = function(id, ...rest) {
    return id === "obsidian" ? require("../src/host/obsidian-shim") : original.call(this, id, ...rest);
  };
  require("../src/note-utils");
  require("../src/note-manager");
  api = require("../src/bangumi-api");
} finally { Module._load = original; }

const { candidate, createDrawSession, libraryIndex, readCatalog, seedCatalog, withSubjectLock } = require("../src/random-collection");
const { loadCover, persistCover } = require("../src/random-collection-cover");

const subject = (id, extra = {}) => ({
  type: 2, nsfw: false, id, name: "Title " + id, name_cn: "作品 " + id, summary: "简介", date: "2020-04-06", platform: "TV",
  images: { large: "https://lain.bgm.tv/pic/cover/l/dd/ee/" + id + "_Test.jpg" },
  infobox: [{ key: "动画制作", value: "制作室" }, { key: "别名", value: [{v: "原作别名"}]}],
  eps: 12, rating: { total: 1000, score: 8.1, count: {8: 900, 9: 100} }, ...extra
});
const host = () => {
  const store = new Map(), files = [];
  const win = {
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    navigator: {onLine: true}
  };
  const vault = { read: async f => f.body, cachedRead: async f => f.body };
  const plugin = { app: {vault}, getAnimeMarkdownFiles: () => files, settings: { bangumiUserId: "123456", coverFolder: "covers" }};
  return { plugin, vault, win, files, store };
};
const note = id => ({body:'---\nBGM链接: "https://bgm.tv/subject/' + id + '"\n中文名: "改过名字"\n---\n'});
const blocked = () => { throw Error("Network not expected"); };

test("Skip NSFW, locked, ambiguous, malformed, no-cover, mismatched and non-animation results", () => {
  for (const overrides of [
    { nsfw: true }, {nsfw: undefined}, {type: 4}, {locked: true}, {summary:""}, {images:{}},
    { tags:["R18"] }, { infobox:[{key:"年龄分级",value:"18禁"}] },
    { infobox:[{key:"别名",value:[{v:"Hentai"}]}] }, { summary:"只限18歳以上" },
    { id:-2 }, { id: "1" }, { date: "2021-02-30" }, {name:"[image](https://bad.invalid/a)"}, { tags:[{name:"里番"}] }, {meta_tags:["Ｒ１８"]},
    {images:{large:"https://lain.bgm.tv.evil.invalid/pic/cover/l/dd/ee/123_Real.jpg"}},
    {images:{large:"https://lain.bgm.tv/pic/cover/l/dd/ee/999_Other.jpg"}}
  ]) assert.equal(candidate(subject(123, overrides)), null);
  assert.equal(candidate(subject(123)).id,123);
});

test("Cached projection keeps only public note fields, maps to standard import data, validates duplicate edits", () => {
  const {win, store} = host();
  seedCatalog(win, [subject(1), subject(1, {summary:"替换", userRating:"PRIVATE", cookies:"SECRET"})]);
  assert.equal(readCatalog(win).length, 1);
  const row = readCatalog(win)[0].subject;
  assert.equal(row.summary, "替换");
  assert.doesNotMatch([...store.values()].join(""), /PRIVATE|SECRET/);
  const info = api.animeInfoFromSubject(row);
  assert.equal(info.url, "https://bgm.tv/subject/1");
  assert.equal(info.subjectId, "1");
  assert.equal(info.AnimeMake, "制作室");
  assert.equal(info.rating, "8.1");
  assert.equal(info.preciseRating, 8.1);
  assert.equal(info.episode, "12");
  assert.deepEqual(info.titleAliases, ["原作别名"]);
  assert.equal(info.userRating, undefined);
  assert.equal(api.animeInfoFromSubject(null), null);
  const fallback = api.animeInfoFromSubject(null, {cn:"HTML only",tags:[]}, "https://bangumi.tv/subject/258");
  assert.equal(fallback.subjectId, "258");
  assert.equal(fallback.CN, "HTML only");
  const key = [...store.keys()][0];
  for (const json of ["not-json", "{}", JSON.stringify([{subject:subject(2),at:0}]),
    JSON.stringify([{subject:subject(3,{nsfw:true}),at:Date.now()}])]) {
    store.set(key, json);
    assert.deepEqual(readCatalog(win), []);
  }
});

test("Fresh adult or locked flags invalidate an older cached public subject", () => {
  const {win} = host();
  seedCatalog(win,[subject(12),subject(13),subject(14)]);
  seedCatalog(win,[subject(12,{nsfw:true}),subject(13,{locked:true})]);
  assert.deepEqual(readCatalog(win).map(entry => entry.subject.id), [14]);
});

test("Repeated draws are without replacement and exclude renamed, custom and newly added works", async () => {
  const {win,files,plugin} = host();
  files.push(note(1), {body:"---\n中文名: '作品 2'\n---\n"});
  const calls = [];
  const request = async p => {calls.push(p); return {data:[1,2,3,3,4,5].map(id => subject(id))};};
  const session = createDrawSession(plugin, win, request, () => 0);
  assert.equal((await session.draw()).subject.id,3);
  files.push(note(4));
  assert.equal((await session.draw()).subject.id,5);
  assert.deepEqual(calls, [{sort:"rank",limit:24,offset:0}]);
  assert.equal(await session.draw(), null);
  assert.deepEqual(calls[1], {sort:"rank",limit:24,offset:24});
  assert.equal(files.length,3);
});

test("A late network response excludes titles just added by another window, even in a large catalog", async () => {
  const {win,plugin,files} = host();
  for (let id=1;id<=2000;id++) files.push(note(id));
  const next=await createDrawSession(plugin,win,async()=>{
    files.push(note(2001));
    return {data:[subject(2000),subject(2001),subject(2002)]};
  },()=>0).draw();
  assert.equal(next.subject.id,2002);
});

test("Subsequent batches reach the entire reported rank range and skip the previous page", async () => {
  const {win,plugin} = host();
  const offsets=[];
  const request = async ({offset}) => {
    offsets.push(offset);
    return {data:[subject(90+offsets.length)],total:9172};
  };
  const session=createDrawSession(plugin,win,request,()=>0.999999);
  for (let i=0;i<3;i++) await session.draw();
  assert.deepEqual(offsets,[2856,9168,0]);
});

test("Rankings can prefill a bounded cache for an offline draw. No vault data leaves the host", async () => {
  const {win,plugin,files} = host();
  files.push(note(1));
  const rows = Array.from({length:110}, (_,i) => subject(i+1));
  seedCatalog(win, rows);
  assert.equal(readCatalog(win).length,64);
  win.navigator.onLine = false;
  let calls=0;
  const picked=await createDrawSession(plugin,win,()=>{calls++;throw Error();},()=>0).draw();
  assert.equal(picked.cached,true);
  assert.equal(picked.subject.id,2);
  assert.equal(calls,0);
  const offline = createDrawSession({...plugin,getAnimeMarkdownFiles:()=>rows.map(r=>note(r.id))},win,()=>{calls++;throw Error();});
  await assert.rejects(offline.draw(), /离线/);
  assert.equal(calls,0);
});

test("Stale cached candidates survive an outage. An empty cache exposes retry. Blocked storage does not prevent online use",async()=>{
  const {win,plugin,store} = host();
  seedCatalog(win,[subject(1)]);
  const key = [...store.keys()][0];
  store.set(key,JSON.stringify([{subject:subject(2), at:Date.now()-25*3600000}]));
  assert.equal((await createDrawSession(plugin,win,blocked).draw()).subject.id,2);
  store.clear();
  await assert.rejects(createDrawSession(plugin,win,blocked).draw(),/联网/);
  await assert.rejects(createDrawSession(plugin,win,()=>{throw {status:429}}).draw(),/请求较多/);
  const disabled = { get localStorage(){throw Error();} };
  const entry=await createDrawSession(plugin,disabled,async()=>({data:[subject(5)]})).draw();
  assert.equal(entry.subject.id,5);
});

test("Recheck on confirm bypasses stale metadata and fails closed on unreadable notes", async () => {
  const {plugin, files, vault} = host();
  files.push(note(22));
  plugin.app.metadataCache = { getFileCache: () => ({frontmatter:{BGM链接:"https://bgm.tv/subject/1"}}) };
  assert.equal((await libraryIndex(plugin))(subject(22)),false);
  assert.equal((await libraryIndex(plugin,true))(subject(22)),true);
  vault.read = async () => {throw Error("unreadable private path")};
  await assert.rejects(libraryIndex(plugin,true),/读不到/);
});

test("Async saves are mutually exclusive per subject and vault, with no permanent lock after error", async () => {
  const {vault} = host();
  let release;
  const first = withSubjectLock(vault,"13",()=>new Promise(r=>{release=r;}));
  await assert.rejects(withSubjectLock(vault,13,blocked),/正在收录/);
  assert.equal(await withSubjectLock({},13,()=>true),true);
  assert.equal(await withSubjectLock(vault,14,()=>true),true);
  release(true); await first;
  await assert.rejects(withSubjectLock(vault,13,blocked));
  assert.equal(await withSubjectLock(vault,13,()=>42),42);
});

test("Cover cache uses the exact validated URL, can persist offline, never overwrites a file, and falls back to a public URL", async () => {
  const {win,plugin,vault} = host();
  const entry = candidate(subject(82));
  const data = new Uint8Array(190); data.set([255,216,255]);
  let count = 0;
  const image = await loadCover(win,entry,async opts=>{
    count++;
    assert.equal(opts.url,entry.images.large);
    assert.equal(opts.method,"GET");
    assert.deepEqual(Object.keys(opts.headers),["User-Agent"]);
    return {status:200,arrayBuffer:data.buffer};
  });
  const offline = await loadCover(win,entry,blocked);
  assert.equal(count,1);
  assert.equal(offline.src,image.src);
  assert.deepEqual(offline.bytes,data);
  assert.equal(await loadCover(win,subject(1),blocked),null);
  assert.equal(await loadCover(win,subject(1),async()=>({status:200,arrayBuffer:new Uint8Array(200).buffer})),null);
  const info=api.animeInfoFromSubject(entry);
  const written = [];
  vault.adapter={exists:async path=>written.includes(path)};
  vault.getAbstractFileByPath=()=>true;
  vault.createBinary=async path=>written.push(path);
  assert.equal(await persistCover(plugin,info,offline),"covers/bangumi-cover-82.jpg");
  assert.equal(await persistCover(plugin,info,offline),"covers/bangumi-cover-82.jpg");
  assert.deepEqual(written,["covers/bangumi-cover-82.jpg"]);
  assert.equal(await persistCover(plugin,info,null),info.Poster);
});
