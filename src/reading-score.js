"use strict";
// Use the value shown to the reader as the comparison key. No invisible tie breakers.
function rating(a,field){
 const n=Number(a[field]);
 return Number.isFinite(n)&&n>0&&n<=10 ? Math.round(n*10)/10 : null;
}
function topTitles(all,field){
 return all.filter(a=>rating(a,field)>=8).sort((a,b)=>rating(b,field)-rating(a,field)||b.updated-a.updated)
}
// Legacy preview sampler only. Live sessions use the uncapped lazy decks.
function pairs(all,field,shuffle){
 // Bound both work and memory on large collections. Never mutate the library order.
 const list=shuffle([...new Map(all.filter(a=>rating(a,field)).map(a=>[a.title.trim().toLowerCase(),a])).values()]);
 const rounds=[],seen=new Set();
 for(let gap=1;gap<list.length&&rounds.length<5;gap++){
  let changed=false;
  for(let i=0;i<list.length&&rounds.length<5;i++){
   const j=(i+gap)%list.length,key=Math.min(i,j)+"/"+Math.max(i,j);
   if(seen.has(key)||rating(list[i],field)===rating(list[j],field))continue;
   seen.add(key);changed=true;rounds.push(shuffle([list[i],list[j]]))
  }
  if(gap===1&&!changed)break;
 }
 return rounds
}
module.exports={rating,topTitles,pairs};
