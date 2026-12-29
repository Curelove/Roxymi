"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const T=require("three");
const {createPerformance}=require("../src/reading-performance.js");
const {autoBlush,createExpression}=require("../src/reading-expression.js");
const profiles=require("../src/reading-expression-data.js");
function prepare(rig){
 const s={uniforms:{},fragmentShader:"#include <map_fragment>"};
 rig.setup(s);
 return s
}
test("04 and 06 density profiles have bounded extents without bleeding into adjacent channels",()=>{
 for(const [k,w,h] of [["lash",74,34],["lip",32,18],["ivory",32,18],["hatch",72,30]]){
  assert.equal(profiles[k].length,h);
  let sum=0;
  for(const row of profiles[k]){
   const bytes=Buffer.from(row,"base64");
   assert.equal(bytes.length,w);
   for(const n of bytes)sum+=n
  }
  assert.ok(sum>1000&&sum<255*w*h*.65)
 }
 const a=createPerformance(false),s=prepare(a),s2=prepare(a);
 const ink=s.uniforms.readingInk.value;
 assert.equal(s2.uniforms.readingInk.value,ink);
 assert.equal(ink.image.width*ink.image.height,76*88);
 assert.equal(ink.image.data.length,76*88);
 assert.equal(ink.format,T.RedFormat);
 assert.equal(ink.colorSpace,T.NoColorSpace);
 assert.match(s.fragmentShader,/archiveFace\(map,vMapUv\)/);
 for(const y of [0,35,36,55,56,87]){
  assert.ok(ink.image.data.slice(y*76,y*76+76).every(v=>v===0))
 }
 let n=0;
 ink.addEventListener("dispose",()=>n++);
 a.dispose();a.dispose();
 assert.equal(n,1);assert.equal(s.uniforms.readingInk.value,null)
});
test("manual controls clamp, independent rigs remain isolated and idle returns gradually",()=>{
 const a=createPerformance(false),b=createPerformance(true);
 const x=prepare(a).uniforms,y=prepare(b).uniforms;
 assert.notEqual(x.readingInk.value,y.readingInk.value);
 for(const [input,want] of [[0,0],[-1,0],[.64,.64],[1,1],[8,1],[NaN,0],[Infinity,0]]){
  a.setBlush(input);a.setPower(input);
  assert.equal(x.readingBlush.value,want);
  assert.equal(x.readingPower.value,want)
 }
 a.setBlush(1);a.setPower(0);
 for(let i=0;i<45;i++){a.advance(1/60);a.tick(1/60,0,0,0,false)}
 assert.equal(x.readingBlush.value,1);
 assert.equal(y.readingBlush.value,.254);
 assert.equal(y.readingPower.value,0);
 a.setBlush(null);
 let prev=1;
 for(let i=0;i<240;i++){
  a.advance(1/60);a.tick(1/60,0,0,0,false);
  const v=x.readingBlush.value;assert.ok(v<=prev&&prev-v<.05);prev=v
 }
 assert.ok(Math.abs(prev-.254)<1e-5);
 a.dispose();b.dispose()
});
test("autonomous response stays below maximum reference at 30/60/120 Hz",()=>{
 const values=[];
 for(const fps of [30,60,120]){
  const f=createExpression(),s={uniforms:{}};f.bind(s);f.setPower(1);
  for(let i=0;i<fps;i++)f.tick(1/fps,1,1,false);
  const value=s.uniforms.readingBlush.value;
  assert.ok(value>.4&&value<=.4541);values.push(value);f.dispose()
 }
 assert.ok(Math.max(...values)-Math.min(...values)<1e-8)
});
test("daily blush has an explicit upper bound even when all triggers fire",()=>{
 assert.equal(autoBlush(0,0,0),.254);
 assert.equal(autoBlush(-1,NaN,Infinity),.254);
 assert.ok(Math.abs(autoBlush(1,1,1)-.454)<1e-8);
 assert.equal(autoBlush(8,8,8),autoBlush(1,1,1));
 const f=createExpression(),s={uniforms:{}};f.bind(s);
 f.setPower(1);f.tick(10,2,2,true);
 const blush=s.uniforms.readingBlush;
 assert.equal(blush.value,autoBlush(1,1,1));
 f.setBlush(0);assert.equal(blush.value,0);
 f.setBlush(1);assert.equal(blush.value,1);
 f.setBlush(null);f.tick(1/24,0,0,true);assert.equal(blush.value,autoBlush(0,0,1));
 f.setPower(0);f.tick(1/24,0,0,true);assert.equal(blush.value,.254);
 f.dispose()
});
test("04 lash contours pack into the spare rows and preserve original masks",()=>{
 const f=createExpression(),s={uniforms:{}};f.bind(s);
 const a=s.uniforms.readingInk.value.image.data;
 const row=y=>a.subarray(76*y+1,76*y+75);
 for(let i=0;i<28;i++)assert.deepEqual([...row(i+1)],[...Buffer.from(profiles.lash[i],"base64")]);
 for(const y of [29,30,31,32]){
  assert.ok(row(y).some(x=>x>0));
  assert.equal(a[76*y],0);assert.equal(a[76*y+75],0)
 }
 assert.ok(row(32)[37]>145 && row(32)[37]<210);
 assert.ok(row(32)[3]<row(32)[37]&&row(32)[65]<row(32)[37]);
 f.dispose()
});
