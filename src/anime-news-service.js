"use strict";

const { MUSHOKU, mergeArticles } = require("./anime-news-sources.js");

const HOUR = 3600000;
const INTERVAL = 12*HOUR;
const STALE = 48*HOUR;
const MANUAL_COOLDOWN = 60000;
const DEADLINE = 11000;
const MAX_CHARS = 750000;

function keysFor(topic) {
  // The opt-out is deliberately independent of feed/cache versions, seasons and URLs.
  const base = "roxymi:anime-news:"+topic.id;
  return { mute:base+":mute", cache:base+":cache:v1", seen:base+":read" };
}

function loadCache(text, now) {
  let data = null;
  try { if (text && text.length<=64000) data=JSON.parse(text); } catch (_) {}
  const stamp = value => Number.isSafeInteger(value) && value>0 && value<=now ? value : 0;
  return {
    attempted:stamp(data?.attempted),
    checked:stamp(data?.checked),
    failed:Array.isArray(data?.failed) ? data.failed.filter(s => typeof s==="string" && s.length<30).slice(0,16) : [],
    articles:mergeArticles([], Array.isArray(data?.articles) ? data.articles.slice(0,36) : [], now)
  };
}

function fingerprint(row) { return row ? row.url+"\n"+row.date+"\n"+row.title : ""; }
function readKeys(raw) {
  try {
    if (typeof raw==="string" && raw.length<=40000) {
      const saved=JSON.parse(raw);
      if (Array.isArray(saved)) return new Set(saved.slice(0,36).filter(key=>typeof key==="string"));
    }
  } catch (_) {}
  return new Set();
}

function withDeadline(promise, timeout) {
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error("timeout")),timeout);
  })]).finally(()=>clearTimeout(timer));
}

function createNewsStore({ topic=MUSHOKU, storage, request, now=Date.now, timeout=DEADLINE }) {
  const keys=keysFor(topic), listeners=new Set();
  let noStorage=!storage, generation=0, active=null;
  const get=(key)=>{
    try { return storage?.getItem(key); } catch (_) { noStorage=true; }
  };
  function set(key,value) {
    if (!storage) return false;
    try {
      storage.setItem(key,value);
      return get(key)===value;
    } catch (_) { return false; }
  }
  let muted=get(keys.mute)==="1", seen=readKeys(get(keys.seen)), preferencePending=false;
  let cache=loadCache(get(keys.cache),now());
  function snapshot() {
    const current=now();
    const failed=topic.sources.filter(s=>cache.failed.includes(s.id)).map(s=>s.label);
    const elapsed=current-cache.attempted;
    return {
      muted, loading:!!active, noStorage, preferencePending,
      failed, checked:cache.checked,
      stale:!!cache.checked && current-cache.checked>=STALE,
      due:cache.attempted ? Math.max(0,(failed.length?HOUR:INTERVAL)-elapsed) : 0,
      articles:muted ? [] : cache.articles,
      fresh:!muted && cache.articles.some(row=>!seen.has(fingerprint(row))),
      lead:muted ? null : cache.articles.find(row=>!seen.has(fingerprint(row))) || cache.articles[0]
    };
  }
  function announce() {
    const state=snapshot();
    for (const fn of listeners) fn(state);
  }
  function changeMuted(value) {
    muted=value;
    generation++;
    active=null;
  }
  function setMuted(value) {
    changeMuted(!!value);
    preferencePending=!set(keys.mute,muted?"1":"0");
    announce();
    return !preferencePending;
  }
  function readPreference() {
    if (preferencePending) return;
    const saved=get(keys.mute);
    // Clearing unrelated browser data must not switch a live opted-out session back on.
    if (saved===undefined || saved===null || muted===(saved==="1")) return;
    changeMuted(saved==="1");
    announce();
  }
  function sync(key) {
    if (key===keys.mute) {
      preferencePending=false;
      readPreference();
    } else if (key===keys.seen) {
      seen=readKeys(get(keys.seen));
      announce();
    } else if (key===keys.cache && !muted) {
      const next=loadCache(get(keys.cache),now());
      if (next.attempted>cache.attempted) { cache=next; announce(); }
    }
  }
  function markRead() {
    if (muted || !cache.articles.length) return;
    const read=cache.articles.map(fingerprint);
    if (read.every(key=>seen.has(key))) return;
    seen=new Set(read);
    set(keys.seen,JSON.stringify(read));
    announce();
  }
  function refresh(manual=false) {
    readPreference();
    if (muted) return Promise.resolve("muted");
    if (active) return active;
    const current=now();
    if (!manual && snapshot().due>0) return Promise.resolve("cached");
    if (manual && cache.attempted && !cache.failed.length && current-cache.attempted<MANUAL_COOLDOWN) {
      return Promise.resolve("recent");
    }
    const token=++generation;
    const allowed=()=>{
      readPreference();
      return !muted && token===generation;
    };
    const read=async(url)=>{
      if (!allowed()) throw Error("cancelled");
      const response=await withDeadline(request({
        url, method:"GET", headers:{Accept:"application/rss+xml, text/html, application/xml;q=0.9"}, throw:false
      }),timeout);
      if (!allowed() || response?.status!==200) throw Error("unavailable");
      const body=response.text;
      if (typeof body!=="string" || !body.length || body.length>MAX_CHARS) throw Error("invalid body");
      return body;
    };
    active=Promise.resolve().then(async()=>{
      const results=await Promise.all(topic.sources.map(async source=>{
        try { return await source.read(source, read); }
        catch (_) { return {articles:[], partial:true}; }
      }));
      if (!allowed()) return "cancelled";
      const latest=loadCache(get(keys.cache),now());
      if (latest.attempted>current) { cache=latest; return "cached"; }
      const failed=topic.sources.filter((_,i)=>results[i].partial).map(s=>s.id);
      const received=results.flatMap(r=>r.articles);
      const good=failed.length!==results.length || received.length>0;
      cache={
        attempted:current, checked:good ? now() : cache.checked, failed,
        articles:mergeArticles(cache.articles,received,now())
      };
      if (!set(keys.cache,JSON.stringify(cache))) noStorage=true;
      return good ? "checked" : "failed";
    }).finally(()=>{
      if (token===generation) {
        active=null;
        announce();
      }
    });
    announce();
    return active;
  }
  return {
    keys, topic, snapshot, refresh, setMuted, sync, markRead,
    subscribe(fn){ listeners.add(fn); return ()=>listeners.delete(fn); }
  };
}

module.exports={createNewsStore,keysFor,INTERVAL,STALE,MANUAL_COOLDOWN};
