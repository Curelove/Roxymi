"use strict";
const assert=require("node:assert/strict"),test=require("node:test"),Module=require("node:module");
const original=Module._load;
Module._load=function(r,p,m){if(r==="obsidian")return {Platform:{isMobile:false,isDesktop:true},normalizePath:x=>x,Notice:class{}};return original.call(this,r,p,m)};
const service=require("../src/review-studio-service.js");
const local=require("../src/local-media-index-service.js");
const routing=require("../src/instant-watch-router-service.js");
const activity=require("../src/anime-activity-and-random-service.js");
const {startStroke}=require("../src/reading-stroke.js");
Module._load=original;
test("scrub 5.2 covers, reverse, no flick when pausing, bounded flick on release",()=>{
 const s=startStroke(1040,100,0,500);
 assert.equal(s(780,50).delta,3);
 const second=s(520,91);assert.equal(second.delta,2);assert.ok(Math.abs(second.offset+.2)<1e-6);
 assert.equal(s(830,140).delta,-3);
 assert.equal(s(830,450,true).coast,0);
 const fling=startStroke(700,100,0,300);
 fling(480,20);
 assert.ok(Math.abs(fling(410,26,true).coast)<=2);
 assert.equal(startStroke(1000,100,0,1)(10,22,true).delta,0)
});
test("opening the first episode never opens the sole EP08 or a tagged special",()=>{
 const fn=local.resolveAnimeLocalMedia;
 try{
  const episode={episode:8,path:"8.mkv",name:"ep08"};
  local.resolveAnimeLocalMedia=()=>({hasAnyBinding:true,fileCount:1,videoFiles:[episode]});
  const item={totalEpisodes:12},match=n=>service.findLocalEpisodeVideoFile(item,n,{});
  assert.equal(match(1).found,false);assert.equal(match(8).found,true);
  episode.episode=null;assert.equal(match(1).found,false);
  item.totalEpisodes=1;assert.equal(match(1).found,true)
 }finally{local.resolveAnimeLocalMedia=fn}
});
test("confirm the actual episode, never advance an updated library, never exceed the finale",()=>{
 const item={watchedEpisodes:3,totalEpisodes:12,file:{path:"A.md"},subjectId:17};
 const session={episode:8,subjectId:"17",filePath:"A.md"};
 assert.equal(routing.confirmedEpisode(item,session),8);
 for(const delta of [{watchedEpisodes:9},{subjectId:91},{file:{path:"B.md"}},{totalEpisodes:6}]){
  assert.equal(routing.confirmedEpisode({...item,...delta},session),null)
 }
});
test("review retries, concurrent typing, duplicates and failed refresh after a successful write",async()=>{
 const notices=[];
 global.__BangumiManagerModal=class{open(){}};
 global.__BangumiManagerNotice=class{constructor(msg){notices.push(msg)}};
 activity.recordAnimeActivity=async()=>{};
 let writes=0,release,content="",fail=true,delayed=false;
 const plugin={settings:{},app:{vault:{read:async()=>content,modify:async(_,s)=>{
  writes++;if(fail)throw Error("mock private location");
  if(delayed)await new Promise(r=>release=r);
  content=s;
 }}},applyQuickUpdateToOpenDashboards:async()=>{throw Error("view only")}};
 const item={name:"Example",file:{path:"A.md"},reviews:[]};
 const modal=service.openAnimeReviewStudioModal(plugin,item);modal.render=()=>{};
 modal.composerText="draft";modal.composerTitle="saved title";modal.composerImages=[{path:"a.png",isCover:true}];
 await modal.submitComposer();
 assert.equal(item.reviews.length,0);assert.equal(modal.composerText,"draft");assert.equal(modal.composerTitle,"saved title");assert.equal(modal.composerImages.length,1);assert(!notices.join(" ").includes("private location"));
 fail=false;delayed=true;
 const running=modal.submitComposer();await modal.submitComposer();
 await new Promise(r=>setImmediate(r));modal.composerText="next text";release();await running;
 assert.equal(item.reviews.length,1);assert.equal(writes,2);assert.equal(modal.composerText,"next text");
 assert.ok(content.includes("draft"));delayed=false;await modal.submitComposer();
 assert.equal(modal.composerText,"");assert.equal(item.reviews.length,2);assert.ok(content.includes("next text"))
});
