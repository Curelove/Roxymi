const { test } = require("node:test");
const assert = require("node:assert/strict");
const picks = require("../src/gallery-picks.js");
const [official, magic] = picks.themes;
const first = magic[1][0];

test("the gallery discovers unregistered files, keeps nested duplicates separate and resolves key visuals", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const mod = { exports:{} };
  const platform = {
    isDesktopNodeAvailable:()=>false, isMobileEnv:()=>true, crossPlatformPath:path.posix,
    normalizeVaultRelPath:p=>p
  };
  const source = fs.readFileSync(path.join(__dirname, "../src/multi-hall-archive-service.js"),"utf8");
  new Function("module","require",source)(mod, key => key === "./platform-env.js" ? platform : {});
  const files = ["photos/bad-date.jpg", "photos/my/book.jpg", "photos/other/book.jpg", "photos/review-a.png", "elsewhere/book.jpg", "photos/keyvisual_200.png", "photos/known.jpg"];
  const plugin = {
    settings:{ illustrationGalleryFolder:"photos", illustrationCollection:[{localPath:"photos/known.jpg"}] },
    app:{ vault:{ getFiles:()=>files.map(path=>({ path, stat:{mtime:"unknown"} })) } }
  };
  const collect = mod.exports.collectAllGalleryIllustrations;
  const rows = collect(plugin, [{ subjectId:"200", title:"纪行" }]);
  assert.equal(rows.length, 5);
  assert.equal(new Set(rows.map(it=>it.id)).size, 5);
  assert.equal(rows.at(-1).title, "《纪行》主视觉图");
  assert.equal(collect(plugin).length, 5);
  assert.equal(plugin.settings.illustrationCollection.length, 1);
});

test("the gallery offers targeted searches only on exact, all-ages requests", () => {
  for (const alias of ["洛琪希", "洛克希","洛琪希·米格路迪亚","Roxy Migurdia","ロキシー・ミグルディア", "ＲＯＸＹ"]) {
    assert.equal(picks.matches(alias, "safe"),true);
    assert.equal(picks.matches(alias, "r18"),false);
  }
  for (const term of ["","proxy","无职转生","洛琪希之外","洛琪希 R18","芙莉莲"]) assert.equal(picks.matches(term,"safe"),false);
});

test("the artwork index contains unique attributed page links, no source files", () => {
  const rows = picks.themes.flatMap(([,rows]) => rows);
  assert.equal(rows.length,picks.count);
  assert.equal(rows.length,new Set(rows.map(item => item.key)).size);
  assert.equal(rows.length,new Set(rows.map(item => item.label)).size);
  for (const row of rows) {
    assert.match(row.page,/^https:\/\/(?:mushokutensei\.jp\/character\/|www\.pixiv\.net\/artworks\/\d+)$/);
    assert.ok(row.artist && row.caption);
    assert.doesNotMatch(JSON.stringify(row),/data:|\.jpg|\.png|\.webp|pximg|donmai|\\\\/);
  }
});

test("only the original website's published character image slots are accepted", () => {
  const entry = official[1][0];
  const image = "https://mushokutensei.jp/wp-content/themes/mushoku_re/img/character/img_" + entry.key + ".png";
  const html = '<div data-imgload="' + image + '"></div>';
  assert.equal(picks.officialImage(entry,html), image);
  assert.throws(() => picks.officialImage(official[1][1],html));
  assert.throws(() => picks.officialImage(entry,html.replace(".jp/",".jp.example.org/")));
});

test("oEmbed must match the original artwork, artist and designated public sharing domain", () => {
  const data = {
    work_type:"illust", provider_name:"pixiv", html:"<iframe></iframe>",
    author_url:"https://www.pixiv.net/users/"+first.user,
    thumbnail_url:"https://embed.pixiv.net/decorate.php?illust_id="+first.key+"&mdate=1611309331"
  };
  assert.equal(picks.sharingImage(first,data),data.thumbnail_url);
  for (const patch of [
    {author_url:data.author_url+"0"},
    {thumbnail_url:data.thumbnail_url.replace(first.key,"1")},
    {thumbnail_url:data.thumbnail_url.replace("embed.pixiv.net","example.org")},
    {thumbnail_url:data.thumbnail_url+"&other=1"}, {work_type:"novel"}, {provider_name:"unknown"}
  ]) assert.throws(() => picks.sharingImage(first,{...data,...patch}));
});

test("unexpected artwork responses never become local files", () => {
  const bytes = new Uint8Array(68);
  bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1]);
  assert.equal(picks.checkedImage(bytes.buffer).ext,".png");
  assert.throws(() => picks.checkedImage(new TextEncoder().encode("<html>denied</html>")));
  assert.throws(() => picks.checkedImage(bytes.slice(0,18)));
  bytes[17]=255;
  assert.throws(() => picks.checkedImage(bytes.buffer));
  bytes.set([255,216,255]);
  bytes.set([255,217],bytes.length-2);
  assert.equal(picks.checkedImage(bytes.buffer).ext, ".jpg");
});
