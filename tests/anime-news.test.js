"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const {
  MUSHOKU, parseFeed, parseArchive, parseBooks, parseBook, validLink, describeArticle, mergeArticles
}=require("../src/anime-news-sources.js");
const { createNewsStore, INTERVAL, STALE }=require("../src/anime-news-service.js");

const NOW=Date.UTC(2026,11,31);
const [anime,books]=MUSHOKU.sources;
const story=anime.url+"261231_1/";
const product="https://www.kadokawa.co.jp/product/322605001111/";
const title="無職転生 ～蛇足編～４ 特装版";
const feed=(name="3期第2クール、2027年放送決定！",url=story)=>(
  "<rss><channel><item><title>"+name+"</title><link>"+url+"</link>"+
  "<pubDate>Wed, 30 Dec 2026 15:28:00 +0000</pubDate><description><![CDATA[<img src='https://example.com'>]]></description>"+
  "</item></channel></rss>"
);
const archive='<a class="news" href="/news/261231_1/"><div class="news_date">2026.12.31</div><div class="news_ttl">イベント公開！</div></a>';
function booksHtml(name="無職転生・新刊",tile=true) {
  return '<title>MFブックス | KADOKAWA</title><li class="news-list ">'+
    '<div class="news-list-inner"><p class="news-list-date news-list-date-icon">2026年12月28日</p></div>'+
    '<a href="/topics/88888/" class="topics-detail-link">'+name+'</a></li>'+
    (tile?'<a href="/product/322605001111/"><h2 class="book-detail-title pc-only">'+title+'</h2><p>理不尽な孫の手</p></a>':"");
}
const detail='<meta property="og:title" content="'+title+'"><p>理不尽な孫の手</p><span itemprop="datePublished" content="2026-12-30">';

function memory() {
  const data=new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
}
function mock(storage=memory()) {
  const calls=[];
  let now=NOW;
  const tests={ [anime.feed]:feed(), [anime.url]:archive, [books.url]:booksHtml(), [product]:detail };
  const request=async req=>{
    calls.push(req);
    const answer=tests[req.url];
    if (typeof answer==="function") return await answer();
    return {status:answer?200:503,text:answer};
  };
  const make=()=>createNewsStore({storage,now:()=>now,request,timeout:150});
  return {store:make(),make,calls,storage,tests,tick:ms=>{now+=ms;}};
}

test("RSS uses Japanese release date, accepts titles only, archive preserves date",()=>{
  const [row]=parseFeed(feed());
  assert.equal(row.date,"2026-12-31");
  assert.equal(row.url,story);
  assert.equal(describeArticle(row).summary,"第 3 季第 2 部分定于 2027 年播出");
  assert.equal(parseFeed(feed("放送&amp;情報"))[0].title,"放送&情報");
  assert.equal(parseFeed(feed("<![CDATA[ラジオ第5回]]>"))[0].title,"ラジオ第5回");
  assert.equal(describeArticle(parseFeed(feed("ラジオ第5回"))[0]).category,"声优");
  assert.equal(describeArticle(parseFeed(feed("原作者・理不尽な孫の手インタビュー"))[0]).category,"作者");
  assert.equal(describeArticle(parseFeed(feed("無職転生 予告延期"))[0]).change,"变更");
  assert.equal(parseArchive(archive)[0].date,"2026-12-31");
  assert.throws(()=>parseArchive(archive.replace("12.31","02.31")));
  assert.throws(()=>parseFeed(feed("&#x3C;img src=x&#x3E;")));
  assert.throws(()=>parseFeed(feed("javascript","\u200bhttps://mushokutensei.jp/news/2/")));
  assert.throws(()=>parseFeed(feed("a".repeat(230))));
});

test("Strict article allowlist rejects arbitrary URLs in either source or cache",()=>{
  for (const url of [
    "https://mushokutensei.jp.evil.com/news/1/","http://mushokutensei.jp/news/1/",
    "https://mushokutensei.jp/news/../","https://mushokutensei.jp/news/xx/?url=x",
    "https://mushokutensei.jp/news/%2e./",story+"#anchor",story+"\n","javascript:alert(1)",
    "https://mushokutensei.jp@evil.com/news/a/","https://www.kadokawa.co.jp/product/112233/",
    "https://www.kadokawa.co.jp/admin/","//www.kadokawa.co.jp/topics/2/","file:///x"
  ]) {
    assert.equal(validLink("anime",url),false,url);
    assert.equal(validLink("books",url),false,url);
  }
  assert.equal(validLink("anime",story),true);
  assert.equal(validLink("anime",product),false);
  assert.equal(validLink("books",product),true);
  const m=mock();
  m.storage.setItem(m.store.keys.cache,JSON.stringify({attempted:NOW+86400000,articles:[
    null,[],{source:"anime",url:"javascript:alert(1)",date:"2026-12-31",title:"X"},
    {source:"books",url:product,title:"無職転生",date:"2050-12-31"},
    {source:"anime",url:story,title:"<script>",date:"2026-12-31"}
  ]}));
  assert.equal(m.make().snapshot().articles.length,0);
  assert.equal(m.make().snapshot().due,0);
});

test("Books filter unrelated topics, check author and product identity independently",()=>{
  const {articles,products}=parseBooks(booksHtml());
  assert.equal(articles.length,1);
  assert.equal(articles[0].date,"2026-12-28");
  assert.equal(products[0][0],product);
  assert.equal(parseBooks(booksHtml("同名作家のお知らせ").replace("理不尽な孫の手","別人")).products.length,0);
  assert.equal(parseBooks(booksHtml("無職転職")).articles.length,0);
  assert.equal(parseBook(detail,product,title).date,"2026-12-30");
  assert.throws(()=>parseBook(detail,product,title+"!"));
  assert.throws(()=>parseBooks("<html>login</html>"));
  assert.throws(()=>parseBook(detail.replace("datePublished","lastModified"),product,title));
});

test("Same event merges across providers, reissue or correction replaces the previous headline",()=>{
  const first=parseFeed(feed("無職転生・新刊"))[0];
  const next={...first,title:"無職転生 発売日のお知らせ"};
  const merged=mergeArticles([first],[first,...parseBooks(booksHtml()).articles],NOW);
  assert.equal(merged.length,1);
  assert.equal(mergeArticles([first],[{...first,url:anime.url+"251231_1/",date:"2025-12-31"}],NOW).length,2);
  assert.deepEqual(mergeArticles([],[{...first,date:{toString:null}}],NOW),[]);
  const edited=mergeArticles(merged,[next],NOW);
  assert.equal(edited.length,1);
  assert.equal(edited[0].edited,true);
  assert.equal(describeArticle(edited[0]).change,"已更新");
  assert.equal(mergeArticles(edited,[next],NOW)[0].edited,true);
  assert.equal(mergeArticles([],Array.from({length:100},(_,i)=>({...first,url:anime.url+i+"/",title:"新刊"+i})),NOW).length,36);
});

test("Visible subscriptions share the same in-flight read and repeat at low frequency",async()=>{
  const m=mock();
  const first=m.store.refresh();
  assert.equal(m.store.refresh(true), first);
  assert.equal(await first,"checked");
  assert.equal(m.calls.length,3);
  assert.ok(m.calls.every(q=>q.method==="GET" && !q.body && !q.headers.Authorization && !q.headers.Cookie));
  assert.equal(m.store.snapshot().articles.length,3);
  assert.equal(await m.store.refresh(true),"recent");
  assert.equal(await m.make().refresh(),"cached");
  assert.equal(m.store.snapshot().fresh,true);
  m.store.markRead();
  assert.equal(m.make().snapshot().fresh,false);
  m.tick(INTERVAL-1);
  assert.equal(await m.store.refresh(),"cached");
  m.tick(1);
  m.tests[anime.feed]=feed("無職転生 編集後");
  assert.equal(await m.store.refresh(),"checked");
  assert.equal(m.calls.length,6);
  assert.equal(m.store.snapshot().fresh,true);
  assert.equal(m.store.snapshot().articles[0].edited,true);
});

test("A newly found item or correction below the date leader is still visible until opened",async()=>{
  const m=mock();
  await m.store.refresh();
  m.store.markRead();
  m.tick(INTERVAL);
  m.tests[books.url]=booksHtml("無職転生・発売日変更のお知らせ");
  await m.store.refresh();
  const {fresh,lead,articles}=m.make().snapshot();
  assert.equal(fresh,true);
  assert.equal(articles[0].url,story);
  assert.equal(lead.source,"books");
  assert.equal(lead.edited,true);
  assert.equal(describeArticle(lead).change,"变更");
  m.store.markRead();
  assert.equal(m.make().snapshot().fresh,false);
});

test("Mute suppresses ongoing and future reads, survives restart and keeps the prior feed out of other windows",async()=>{
  const m=mock();
  await m.store.refresh();
  m.tick(INTERVAL);
  let resolve;
  m.tests[books.url]=()=>new Promise(r=>{resolve=r;});
  const first=m.store.refresh();
  await new Promise(r=>setImmediate(r));
  assert.equal(m.store.setMuted(true),true);
  assert.deepEqual(m.store.snapshot().articles,[]);
  const before=m.calls.length;
  resolve({status:200,text:booksHtml("無職転生・未確定情報")});
  assert.equal(await first,"cancelled");
  assert.equal(m.calls.length,before,"no stale follow-up request for a book");
  const other=m.make();
  assert.equal(await other.refresh(true),"muted");
  assert.deepEqual(other.snapshot().articles,[]);
  assert.equal(m.calls.length,before);
  m.store.setMuted(false);
  other.sync(other.keys.mute);
  assert.equal(other.snapshot().muted,false);
  assert.ok(!other.snapshot().articles.some(a=>a.title.includes("未確定")));
  m.store.setMuted(true);
  assert.equal(await other.refresh(),"muted","re-checks durable preference even without a storage event");
});

test("Opt-outs follow the work across seasons and source changes, without opting out of a different topic",()=>{
  const m=mock();
  m.store.setMuted(true);
  const newTopic=topic=>createNewsStore({topic,storage:m.storage,now:()=>NOW,request:()=>{throw Error("unexpected request");}});
  assert.equal(newTopic({...MUSHOKU,label:"无职转生 新一季",sources:[]}).snapshot().muted,true);
  assert.equal(newTopic({...MUSHOKU,id:"separate-work",sources:[]}).snapshot().muted,false);
});

test("Errors use cached items with age and source, fresh data may arrive from just one source",async()=>{
  const m=mock();
  m.tests[anime.feed]=null;
  assert.equal(await m.store.refresh(),"checked");
  assert.equal(m.store.snapshot().articles[0].title,"イベント公開！");
  assert.deepEqual(m.store.snapshot().failed,[]);
  m.tick(STALE);
  for (const url of Object.keys(m.tests)) m.tests[url]=null;
  assert.ok(m.store.snapshot().stale);
  assert.equal(await m.store.refresh(),"failed");
  assert.equal(m.store.snapshot().articles.length,3);
  assert.ok(m.store.snapshot().stale);
  assert.deepEqual(m.store.snapshot().failed,["动画官网","MF Books"]);
  assert.equal(await m.make().refresh(),"cached");
  m.tests[anime.feed]=feed();
  assert.equal(await m.store.refresh(true),"checked");
  assert.deepEqual(m.store.snapshot().failed,["MF Books"]);
  assert.equal(m.store.snapshot().articles.length,3);
});

test("No network data, oversized pages, timeouts, unavailable or corrupt storage are contained",async()=>{
  const m=mock({getItem:()=>{throw Error("denied");},setItem:()=>{throw Error("denied");}});
  m.tests[anime.feed]=feed()+"x".repeat(760000);
  m.tests[anime.url]=()=>new Promise(()=>{});
  m.tests[books.url]=booksHtml("別の作品",false);
  assert.equal(await m.store.refresh(),"checked");
  assert.deepEqual(m.store.snapshot().failed,["动画官网"]);
  assert.deepEqual(m.store.snapshot().articles,[]);
  assert.equal(m.store.setMuted(true),false);
  assert.equal(m.store.snapshot().preferencePending,true);
  assert.equal(await m.store.refresh(true),"muted");
  assert.equal(m.store.snapshot().loading,false);
  const bad=mock();
  bad.storage.setItem(bad.store.keys.cache,"{");
  assert.equal(await bad.make().refresh(),"checked");
});
