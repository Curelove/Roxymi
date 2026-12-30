"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { aliasesFromSubject, matchesTitle, searchByTitle, rankSubjects } = require("../src/animation-title-search.js");

const queries = [];
let lookup;
const old = Module._load;
let api, notes, desk, parse;
try {
  Module._load = function (id, ...args) {
    if (id === "obsidian") return {
      requestUrl: async options => {
        assert.equal(new URL(options.url).hostname, "api.bgm.tv");
        const keyword = JSON.parse(options.body).keyword;
        queries.push(keyword);
        return lookup(keyword);
      },
      Platform: { isMobile: false, isDesktop: true }, Modal: class {}, Menu: class {},
      Notice: class {}, Setting: class {}, normalizePath: p => p
    };
    return old.call(this, id, ...args);
  };
  api = require("../src/bangumi-api.js");
  notes = require("../src/note-manager.js");
  parse = require("../src/note-utils.js").parseFrontmatter;
  desk = require("../src/dashboard-2d-desk.js");
} finally { Module._load = old; }

const cn = "至燃×至死 死神与我的异常之恋";
const jp = "メラ×デス 死神と僕の異常な恋";
const tc = "至燃×至死 死神與我的異常之戀";
const user = "至燃 至死 死神与我的异常之恋";
const result = { id: 708167, name: jp, name_cn: cn, type: 2,
  infobox: [{ key: "别名", value: [{v: tc}, {v: cn}] }, { key: "导演", value: "其他姓名" }] };

test("normalized Chinese, exact Japanese and explicit aliases skip additional requests", async () => {
  lookup = () => ({ status: 200, json: { data: [{id:11, name: "至NET奇兵"}, result, result] } });
  for (const q of [user, jp, tc, "《至燃・至死》死神与我的异常之恋"]) {
    queries.length = 0;
    const list = await api.searchBangumi(q);
    assert.deepEqual(queries, [q]);
    assert.equal(list.length, 2);
    assert.equal(list[0].url, "https://bgm.tv/subject/708167");
    assert.equal(list[0].title, cn);
    assert.equal(list[0].description.includes(tc), q === tc);
  }
});

test("promote aliases above weak direct matches only, retain stable ties and type", () => {
  const rows = rankSubjects("墨色画卷", [
    {id:11, name:"墨色画卷 第五季 剧场版"}, {id:10, name:"别的名字", infobox:[{key:"别名",value:"墨色画卷"}]},
    {id:9, type:1, name:"墨色画卷"}, {id:12,name:"墨色画卷"}, {id:13,name:"墨色画卷 2"},
    {id:14, name:"墨色画卷"}
  ]);
  assert.deepEqual(rows.map(r => r.item.id), [12, 14, 13, 10, 11]);
  assert.equal(rows[2].alias, "");
  assert.equal(rows[3].alias, "墨色画卷");
  assert.deepEqual(rankSubjects("★", [{id:1,name:"some"}, {id:2,name:"★"}]).map(r => r.item.id), [2,1]);
});

test("only broaden weak matches, with bounded queries, preserving primary results on errors", async () => {
  const requested = [];
  const rows = await searchByTitle(user, async (q, timeout) => {
    requested.push([q,timeout]);
    if (q === user) return [{id:12, name:"另一部"}];
    if (q === "死神与我的异常之恋") return [{id:31,name:"死神"},result];
    throw Error("network");
  });
  assert.deepEqual(rows.map(r=>r.item.id), [708167,12]);
  assert.equal(requested.length, 3);
  assert.ok(requested.slice(1).every(q => q[1] <= 2500));
  queries.length = 0;
  lookup = () => ({ status:429 });
  await assert.rejects(api.searchBangumi(user), /稍后/);
  assert.deepEqual(queries,[user]);
});

test("new notes retain public aliases for local search, without leaking metadata or initiating requests", () => {
  const before = queries.length;
  const titleAliases = aliasesFromSubject(result);
  assert.deepEqual(titleAliases,[tc]);
  const info = {CN:cn,JP:jp,url:"https://bgm.tv/subject/708167",titleAliases};
  const note = notes.buildNoteContent(info);
  const { fields } = parse(note);
  assert.equal(fields.番名别名,tc);
  const item = {name:cn,japaneseName:jp,titleAliases:fields.番名别名,year:"2026",subjectId:"708167"};
  for (const q of [tc,user,cn,jp,"至燃至死"]) {
    assert.equal(matchesTitle(item,q),true);
    assert.equal(desk.matchesInstantSearch(item,q),true);
  }
  assert.equal(desk.matchesInstantSearch(item,"#708167 2026"),true);
  assert.equal(matchesTitle(item,"其他姓名"),false);
  assert.equal(matchesTitle(item,"!!!"),false);
  assert.equal(queries.length,before);
  assert.equal(notes.buildNoteContent({...info,titleAliases:[]}).includes("番名别名:"),false);
});
