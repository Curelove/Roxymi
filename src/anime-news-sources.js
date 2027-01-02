"use strict";

// A topic outlives the seasons of an anime. Source IDs are internal, never read from settings.
const MUSHOKU = Object.freeze({
  id: "mushoku-tensei",
  label: "无职转生",
  author: "https://mypage.syosetu.com/mypageblog/list/userid/288399/",
  cast: "https://mushokutensei.jp/staff-cast/",
  sources: Object.freeze([
    { id:"anime", label:"动画官网", url:"https://mushokutensei.jp/news/",
      feed:"https://mushokutensei.jp/feed/", read:readAnime },
    { id:"books", label:"MF Books", url:"https://www.kadokawa.co.jp/label/mfbooks/", read:readBooks }
  ])
});
const MAX_ITEMS = 36;
const JST = 9 * 3600000;

function dateInJapan(ms) {
  return new Date(ms + JST).toISOString().slice(0, 10);
}
function day(value) {
  if (typeof value!=="string" || value.length>16) return "";
  const parts = /^(\d{4})[年.-](\d{1,2})[月.-](\d{1,2})日?$/.exec(value);
  if (!parts) return "";
  const result = parts[1]+"-"+parts[2].padStart(2,"0")+"-"+parts[3].padStart(2,"0");
  const t = Date.parse(result);
  return Number.isFinite(t) && t >= Date.UTC(2010,0) && result === new Date(t).toISOString().slice(0,10) ? result : "";
}
function titleText(raw) {
  if (typeof raw !== "string" || raw.length > 1500) return "";
  const entities = { amp:"&", lt:"<", gt:">", quot:'"', apos:"'", nbsp:" " };
  const s = raw.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/<br\s*\/?>/gi," ")
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#x[\da-fA-F]{1,6}|#\d{1,7});/g, (_,key) => {
      if (key[0] !== "#") return entities[key];
      const n = key[1] === "x" ? parseInt(key.slice(2),16) : Number(key.slice(1));
      return n > 0 && n <= 0x10ffff && !(n>=0xd800 && n<=0xdfff) ? String.fromCodePoint(n) : "";
    })
    .replace(/\s+/gu," ").trim();
  return s.length>220 || /[<>\0-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(s) ? "" : s;
}
function validLink(source, link) {
  if (typeof link !== "string" || link.length > 140 || /\s/.test(link)) return false;
  if (source === "anime") return /^https:\/\/mushokutensei\.jp\/news\/[a-z0-9][a-z0-9_-]{0,64}\/$/i.test(link);
  return source === "books" && /^https:\/\/www\.kadokawa\.co\.jp\/(?:topics\/\d{1,10}|product\/\d{12})\/$/.test(link);
}
function article(source, title, date, url) {
  title = titleText(title);
  date = day(date);
  if (!title || !date || !validLink(source,url)) return null;
  if (source === "books" && !/無職転生/.test(title)) return null;
  return {source, title, date, url};
}
function parseFeed(xml) {
  if (!/<rss\b/i.test(xml) || !/<\/rss\s*>/i.test(xml)) throw Error("rss");
  const articles = [];
  for (const part of xml.split(/<item\b[^>]*>/i).slice(1,41)) {
    // Ignore bodies, media and arbitrary attributes rather than rendering/parsing any markup.
    const text = part.split(/<\/item>|<description\b|<content:encoded\b/i,1)[0].slice(0,4200);
    const title = /<title>([\s\S]{1,1500}?)<\/title>/i.exec(text)?.[1];
    const stamp = Date.parse(/<pubDate>([^<]{1,64})<\/pubDate>/i.exec(text)?.[1]);
    const link = /<link>\s*([^<\s]{1,150})\s*<\/link>/i.exec(text)?.[1];
    if (!Number.isFinite(stamp)) continue;
    const row = article("anime", title, dateInJapan(stamp), link);
    if (row) articles.push(row);
  }
  // Empty or altered RSS should be retried against the human-readable official list.
  if (!articles.length) throw Error("no feed items");
  return articles;
}

function parseArchive(html) {
  const articles = [];
  for (const block of html.split(/<a\s/i).slice(1,500)) {
    const a = block.split(/<\/a>/i,1)[0].slice(0,3200);
    const link = /\bhref=["']([^"']{1,150})["']/i.exec(a)?.[1];
    const date = /\bclass=["']news_date["']>\s*([^<\s]{1,16})/i.exec(a)?.[1];
    const title = /\bclass=["']news_ttl["']>([\s\S]{1,1500}?)<\/div>/i.exec(a)?.[1];
    const url = link?.startsWith("/news/") ? "https://mushokutensei.jp"+link : link;
    const row = article("anime", title, date, url);
    if (row) articles.push(row);
    if (articles.length >= 24) break;
  }
  if (!articles.length) throw Error("no news list");
  return articles;
}

function parseBooks(html) {
  if (!/<title>\s*MFブックス\s*\|\s*KADOKAWA\s*<\/title>/i.test(html)) throw Error("publisher");
  const prefix = "https://www.kadokawa.co.jp", articles = [], products = new Map();
  let recognized = 0;
  for (const part of html.split(/<li\s+class=["']\s*news-list\s*["']\s*>/i).slice(1,61)) {
    const li = part.split(/<\/li>/i,1)[0].slice(0,4400);
    const when = /\bclass=["']news-list-date[^"']*["']>\s*([^<\s]+)/i.exec(li)?.[1];
    const hit = /<a\s+[^>]{0,320}?\bhref=["'](\/topics\/\d+\/)["'][^>]*>([\s\S]{1,1500}?)<\/a>/i.exec(li);
    if (!hit || !day(when)) continue;
    recognized++;
    const row = article("books", hit[2], when, prefix+hit[1]);
    if (row) articles.push(row);
  }
  // A product tile has no publication date. Resolve it on the matching official book page.
  for (const part of html.split(/<a\s/i).slice(1,1100)) {
    const a = part.split(/<\/a>/i,1)[0].slice(0,4600);
    const href = /\bhref=["'](\/product\/\d{12}\/)["']/i.exec(a)?.[1];
    const title = titleText(/\bclass=["']book-detail-title[^"']*["']>([^<]+)<\/h2>/i.exec(a)?.[1]);
    if (!title || !href) continue;
    recognized++;
    if (title.includes("無職転生") && a.includes("理不尽な孫の手")) products.set(prefix+href,title);
  }
  if (!recognized) throw Error("no publisher list");
  return { articles, products:[...products].slice(0,3) };
}

function parseBook(html, url, name) {
  const title = titleText(/<meta\s+property=["']og:title["']\s+content=["']([^"']+)["']/i.exec(html)?.[1]);
  const date = /\bitemprop=["']datePublished["']\s+content=["'](\d{4}-\d{2}-\d{2})["']/i.exec(html)?.[1];
  if (!title || title !== name || !html.includes("理不尽な孫の手")) throw Error("wrong book");
  const row = article("books",title,date,url);
  if (!row) throw Error("missing release date");
  return row;
}

async function readAnime(source, request) {
  try { return { articles:parseFeed(await request(source.feed)), partial:false }; }
  catch (_) { return { articles:parseArchive(await request(source.url)), partial:false }; }
}
async function readBooks(source, request) {
  const {articles, products} = parseBooks(await request(source.url));
  let partial = false;
  const extra = await Promise.all(products.map(async ([url,name]) => {
    try { return parseBook(await request(url),url,name); }
    catch (_) { partial=true; return null; }
  }));
  return { articles:articles.concat(extra.filter(Boolean)), partial };
}

function simplified(title) {
  return title.normalize("NFKC").replace(/\s+/g,"");
}
function eventKey(row) {
  const s = simplified(row.title).toLowerCase();
  const book = /無職転生[~～]?蛇足編[~～]?(\d{1,3})/.exec(s);
  if (book && !/延期|訂正|変更|修正/.test(s)) return "蛇足編:"+book[1];
  const edition = /リコレクション(\d{1,3})/.exec(s);
  if (edition && /無職転生/.test(s) && !/延期|訂正|変更|修正/.test(s)) return "リコレクション:"+edition[1];
  return s.replace(/[「」『』【】、！!？?・。 ～~]/g,"");
}
function isProduct(row) {
  return row.source === "books" && row.url.includes("/product/");
}
function mergeArticles(previous, incoming, now) {
  const byUrl = new Map();
  for (const row of [...previous,...incoming]) {
    const clean = article(row?.source, row?.title, row?.date, row?.url);
    if (!clean) continue;
    if (clean.date > dateInJapan(now+(isProduct(clean) ? 366 : 0)*86400000)) continue;
    const old = byUrl.get(clean.url);
    if (row.edited === true || old && (old.edited || old.title !== clean.title || old.date !== clean.date)) clean.edited=true;
    byUrl.set(clean.url,clean);
  }
  const cmp = (a,b) => b.date.localeCompare(a.date);
  const merged = [];
  for (const row of [...byUrl.values()].sort(cmp)) {
    const key = eventKey(row);
    // Same-day announcements may use slightly different wording. A new year or
    // season can reuse the exact same heading, and a later release is its own event.
    const index = merged.findIndex(entry=>entry.key===key &&
      Math.abs(Date.parse(entry.row.date)-Date.parse(row.date))<=3*86400000);
    if (index<0) merged.push({key,row});
    else if (isProduct(merged[index].row) && !isProduct(row) && merged[index].row.date===row.date) {
      merged[index]={key,row};
    }
  }
  return merged.map(entry=>entry.row).slice(0,MAX_ITEMS);
}

function describeArticle(row) {
  const s = simplified(row.title);
  const category = /理不尽な孫の手|原作者/.test(s) ? "作者"
    : /キャスト|声優|ラジオ|小原好美|内山夕実|杉田智和|茅野愛衣|加隈亜衣|CV[.:：]/i.test(s) ? "声优"
    : row.source === "books" || /小説|書籍|ノベル/.test(s) ? "小说"
    : "动画";
  const corrected = /訂正|誤記|修正|お詫び|延期|変更のお知らせ/.test(s);
  const base = {category, change:corrected ? "变更" : row.edited ? "已更新" : ""};
  // Translate only recognizable announcements; show the actual headline for anything ambiguous.
  let hit, summary = "";
  if (!corrected) {
    if ((hit = /^第?(\d+)期第(\d+)クール、(\d{4})年放送決定/.exec(s))) {
      summary = "第 "+hit[1]+" 季第 "+hit[2]+" 部分定于 "+hit[3]+" 年播出";
    } else if ((hit = /心の声ラジオ[』」]?第(\d+)回公開/.exec(s))) {
      summary = "声优广播《心之声》第 "+hit[1]+" 期公开";
    } else if ((hit = /^ABEMAにて第(\d+)期[~～]第(\d+)期第(\d+)クールの無料一挙放送が決定/.exec(s))) {
      summary = "日本 ABEMA 公布第 "+hit[1]+" 季至第 "+hit[2]+" 季第 "+hit[3]+" 部分的连播安排";
    } else if ((hit = /^第?(\d+)期第(\d+)話の(.*)/.exec(s))) {
      const suffix = /WEB限定予告編を公開/.test(hit[3]) ? "网络限定预告公开"
        : /OPパートノンクレジット版を公開/.test(hit[3]) ? "无字幕片头公开" : "";
      if (suffix) summary="第 "+hit[1]+" 季第 "+hit[2]+" 集"+suffix;
    } else if ((hit = /無職転生[~～]?蛇足編[~～]?(\d+)/.exec(s)) && isProduct(row)) {
      summary="《无职转生 蛇足篇》第 "+hit[1]+" 卷"+(s.includes("特装版")?"特装版":"");
    } else if ((hit = /リコレクション(\d+)[』」]刊行予定/.exec(s))) {
      summary="《无职转生 Recollection "+hit[1]+"》公布出版计划";
    } else if (/オリジナル・サウンドトラック配信開始/.test(s) && (hit=/第(\d+)期/.exec(s))) {
      summary="第 "+hit[1]+" 季原声带开始发行";
    } else if ((hit=/(\d+)期第(\d+)話あらすじと先行場面カットを公開/.exec(s))) {
      summary="第 "+hit[1]+" 季第 "+hit[2]+" 集剧情简介及先行剧照公开";
    } else if ((hit=/(\d+)期(\d+)話エンディングテーマ「([^」]{1,50})」解禁/.exec(s))) {
      summary="第 "+hit[1]+" 季第 "+hit[2]+" 集片尾曲《"+hit[3]+"》公开";
    }
  }
  return { ...base, summary:summary || row.title };
}

module.exports={ MUSHOKU, validLink, dateInJapan, isProduct, mergeArticles, describeArticle, parseFeed, parseArchive, parseBooks, parseBook };
