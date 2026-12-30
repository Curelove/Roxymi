"use strict";
const test=require('node:test');
const assert=require('node:assert/strict');
const T=require("three");
const {createPerformance}=require("../src/reading-performance.js");
const {sections,describe}=require("../src/reading-volume.js");
test('cover, progress, content and notes are separate; no leaked YAML, image references or duplicate reviews',()=>{
 const record={title:'作品标题',status:'在看',score:8.6,progress:2,total:14,publicScore:7.8,tags:['短篇','喜剧'],synopsis:'这是一段简介',reviews:[{text:'第三集笔记。'}]};
 const body=['---','tags: example','private: 321','---','# 作品标题','![[附件/图片.jpg]]','今天的读后感。','https://example.org/file','第三集笔记。'].join('\r\n');
 const r=sections(record,body);
 assert.equal(r.pages.length,2);
 assert.ok(describe(record).some(([,v])=>v==='2 / 14 集'));
 assert.deepEqual(r.blocks,[['剧情简介','这是一段简介'],['笔记正文','今天的读后感。'],['观片手札','第三集笔记。']]);
 assert.match(sections({title:'空白'},'').blocks[0][1],/没有留下/);
});
test('imported names, duplicate handling and four interruptible reactions on actual transforms',()=>{
 const root=new T.Group(),names=['head','upper_armR','lower_armR','handR','upper_armL'];
 for(const name of names){const b=new T.Bone();b.name=name;root.add(b)}
 const samples=[.1,.7,.83,.98];
 const rig=createPerformance(false,()=>samples.shift());
 assert.equal(rig.bind(root).length,5);
 const head=root.children[0],wrist=root.children[3],old=head.quaternion.clone();
 let delta=0,moved=0;const moods=[];
 for(let j=0;j<420;j++){
  if([0,44,79,118].includes(j)){rig.respond(true);moods.push(rig.response.mood)}
  if(j===163)rig.reset();
  rig.restore();rig.advance(1/60);rig.tick(1/60,0,0,-.45,true);
  delta=Math.max(delta,head.quaternion.angleTo(old));old.copy(head.quaternion);
  moved=Math.max(moved,wrist.quaternion.angleTo(new T.Quaternion()))
 }
 assert.equal(new Set(moods).size,4);assert.ok(delta<.03&&moved>.04);
 const dupe=new T.Bone();dupe.name='hand.R';root.add(dupe);
 assert.equal(rig.bind(root).length,4)
});
test('gaze tracks left and right world targets, then relaxes when reading stops',()=>{
 const root=new T.Group(),head=new T.Bone();head.name="head";root.add(head);
 const rig=createPerformance(false);rig.bind(root);
 function observe(x,away){
  for(let i=0;i<120;i++){rig.restore();rig.advance(1/60);rig.tick(1/60,1,0,0,false,{x,y:1.38,z:.81,active:!away,away})}
  return [head.rotation.y,head.rotation.x,rig.expression.value.x,rig.expression.value.y]
 }
 const left=observe(-.14,0),right=observe(.10,0),rest=observe(.10,1);
 assert.ok(left[0]<0&&right[0]>.15&&left[2]<-.6&&right[2]>.42);
 assert.ok(rest[1]<.01&&rest[3]<.3&&left[3]>.9)
});
