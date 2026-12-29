"use strict";
const {rating} = require("./reading-score.js");
const PAGE = 20;
const AGENT = "Curelove/Roxymi (https://github.com/Curelove/Roxymi)";
const EMPTY = "本地收藏的番不够了，邂逅更多的番剧这里才可以离线猜更多番哦";
const titleKey = a => String(a.title||"").normalize("NFKC").toLowerCase().replace(/\s+/gu,"");
function makeRandom(seed) {
 let x=(Number(seed)%2147483646)+1;
 return ()=>((x=x*48271%2147483647)-1)/2147483646;
}
function shuffle(values,random) {
 const list=[...values];
 for(let i=list.length-1;i>0;i--){
  const j=Math.floor(random()*(i+1));[list[i],list[j]]=[list[j],list[i]];
 }
 return list;
}
// Each answer appears once in the cover deck. Produce all distinct unequal
// pairs lazily, without a quadratic list in memory even for large libraries.
function localDeck(items,type,field,random=Math.random) {
 const source=new Map();
 for(const a of items){
  const k=titleKey(a);
  if(k&&!source.has(k)&&(type==="cover"?a.cover:rating(a,field)))source.set(k,a);
 }
 const entries=shuffle(source.values(),random);
 if(type==="cover"){
  let cursor=0;
  function take(){
   if(cursor>=entries.length||entries.length<3)return null;
   const i=cursor++,n=entries.length,answer=entries[i];
   const j=(i+1+Math.floor(random()*(n-1)))%n;
   let k=Math.floor(random()*(n-2));
   if(k>=Math.min(i,j))k++;
   if(k>=Math.max(i,j))k++;
   return {answer,choices:shuffle([answer,entries[j],entries[k]],random),x:25+Math.floor(random()*50),y:22+Math.floor(random()*36)};
  }
  return {total:entries.length>=3?entries.length:0,take};
 }
 const groups=new Map();
 for(const a of entries){
  const v=rating(a,field);
  if(!groups.has(v))groups.set(v,[]);
  groups.get(v).push(a);
 }
 const lists=[...groups.values()];
 let total=0,cursor=0;
 const cycles=[];
 for(let i=0;i<lists.length;i++){
  for(let j=0;j<i;j++){
   const [a,b]=lists[i].length>=lists[j].length?[lists[i],lists[j]]:[lists[j],lists[i]];
   total+=a.length*b.length;
   cycles.push({a,b,offset:Math.floor(random()*b.length),index:0});
  }
 }
 const remaining=shuffle(cycles,random);
 function take(){
  if(!remaining.length)return null;
  if(cursor>=remaining.length)cursor=0;
  const pair=remaining[cursor],{a,b,offset}=pair;
  const x=pair.index%a.length,y=(x+offset+Math.floor(pair.index/a.length))%b.length;
  if(++pair.index===a.length*b.length)remaining.splice(cursor,1);
  else cursor++;
  const choices=shuffle([a[x],b[y]],random);
  return {choices,answer:rating(choices[0],field)>rating(choices[1],field)?choices[0]:choices[1]};
 }
 return {total,take};
}

const catalogCache=new Map();
async function publicPage(start,end,offset,request) {
 const key=[start,end,offset].join("-");
 const live=!request;
 const cached=live&&catalogCache.get(key);
 if(cached&&cached.expires>Date.now())return cached.promise;
 async function run(){
  const call=request||require("obsidian").requestUrl;
  const query={keyword:"",sort:"heat",filter:{type:[2],meta_tags:["TV"],nsfw:false,rating:[">=1"],
   rating_count:[">=500"],air_date:[">="+start+"-01-01","<"+end+"-01-01"]}};
  let timer;
  try{
   const result=await Promise.race([
    call({url:"https://api.bgm.tv/v0/search/subjects?limit="+PAGE+"&offset="+offset,
     method:"POST",headers:{"User-Agent":AGENT,Accept:"application/json","Content-Type":"application/json"},
     body:JSON.stringify(query),throw:false}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("timeout")),26800)})
   ]);
   if(result?.status!==200)throw new Error(String(result?.status||"network"));
   const {total,data}=result.json;
   if(!Array.isArray(data)||!Number.isSafeInteger(total)||total<0)throw new Error("format");
   const items=[];
   for(const item of data) {
    if(item.nsfw!==false||item.type!==2||item.platform!=="TV"||item.locked||!Number.isSafeInteger(item.id)||item.id<=0)continue;
    const cover=item.images?.common||item.images?.medium,title=String(item.name_cn||item.name||"").trim();
    const publicScore=rating(item.rating||{},"score");
    if(!publicScore||!title||!(item.rating?.total>=500)||!/^https:\/\/lain\.bgm\.tv\/(?:r\/\d+\/)?pic\/cover\/[a-zA-Z0-9_./-]+$/.test(cover||""))continue;
    items.push({id:item.id,title,publicScore,cover,votes:item.rating.total});
   }
   return {total,items};
  }finally{clearTimeout(timer)}
 }
 const promise=run();
 if(live){
  if(catalogCache.size>=48)catalogCache.delete(catalogCache.keys().next().value);
  catalogCache.set(key,{promise,expires:Date.now()+10*60*1000});
 }
 try{return await promise}
 catch(e){if(live)catalogCache.delete(key);throw e}
}
// Split time ranges to stay below the public search offset ceiling. Walk the
// windows in alternating order; a page isn't consumed until its request succeeds.
function onlineDeck(type,code,request) {
 const random=makeRandom(code);
 const year=new Date().getUTCFullYear();
 const ranges=[[1900,2010]];
 for(let y=2010;y<=year;y+=4)ranges.push([y,y+4]);
 let pending=[],seen=new Set(),questions=[],carry=[],generated=0,cycle=0;
 function reset(){
  pending=shuffle(ranges,random).map(([start,end])=>({start,end,offset:0}));
  seen.clear();carry=[];generated=0;cycle++;
 }
 reset();
 async function take(active=()=>true) {
  for(let tries=0;tries<5;tries++){
   if(!active())return null;
   if(questions.length)return questions.pop();
   if(!pending.length){
    if(!generated)throw new Error("empty");
    reset();
   }
   const {start,end,offset}=pending[0];
   const {total,items}=await publicPage(start,end,offset,request);
   if(!active())return null;
   pending.shift();
   if(offset+PAGE<Math.min(1000,total))pending.push({start,end,offset:offset+PAGE});
   const entries=carry.splice(0);
   for(const a of items){
    if(seen.has(a.id)||seen.has(titleKey(a)))continue;
    seen.add(a.id);seen.add(titleKey(a));entries.push(a);
   }
   if(type==="cover"){
    if(entries.length<3){carry=entries;continue}
    const deck=localDeck(entries,type,"publicScore",random);
    for(let i=0;i<deck.total;i++)questions.push(deck.take());
   }else{
    const pool=shuffle(entries,random);
    while(pool.length>=2){
     const a=pool.pop(),i=pool.findIndex(b=>b.publicScore!==a.publicScore);
     if(i<0){carry.push(a);break}
     const b=pool.splice(i,1)[0];
     questions.push({answer:a.publicScore>b.publicScore?a:b,choices:shuffle([a,b],random)});
    }
    carry.push(...pool);
   }
   generated+=questions.length;
   if(questions.length)return questions.pop();
  }
  throw new Error("empty");
 }
 return {take,get cycle(){return cycle}};
}
function valid(n){return Number.isSafeInteger(n)&&n>0?n:0}
function getRecord(raw){
 let value;
 try{value=JSON.parse(raw)}catch(_){}
 const played=valid(value?.played),correct=Math.min(played,valid(value?.correct));
 return {played,correct,best:Math.min(correct,valid(value?.best))};
}
function recordAnswer(record,round,ok){
 round.played++;record.played++;
 if(ok){round.correct++;record.correct++;round.streak++}else round.streak=0;
 round.best=Math.max(round.best,round.streak);
 record.best=Math.max(record.best,round.best);
}
module.exports={localDeck,onlineDeck,publicPage,getRecord,recordAnswer,EMPTY};
