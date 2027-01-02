"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { createOrb, layout, shape, swarm } = require("../src/reading-orb");
const { createBody, satellite } = require("../src/reading-fluid");
const { createStreams, gather, interval, rank } = require("../src/reading-streams");
const { linesFor, fitHeading, titleAndMeta } = require("../src/reading-inscription");
const { parseQuery, screenTitle } = require("../src/reading-mirror");

function headingSample(text,maxColumns,size=48) {
 let active;
 const measure=s=>Array.from(new Intl.Segmenter("zh",{granularity:"grapheme"}).segment(s)).length*active;
 const result=fitHeading(text,maxColumns*size,size,measure,px=>{active=px});
 assert.equal(active,result.size);
 assert.ok(active>=39&&active<=size);
 assert.ok(result.rows.length<=2&&result.rows.every(s=>s.trim()===s&&measure(s)<=maxColumns*size));
 return result
}

test("A small adjustment keeps a mixed-script title together at the edge",()=>{
 const text="暗机 DARK MACHINE";
 assert.deepEqual(headingSample(text,15,45),{size:45,rows:[text]});
 assert.deepEqual(headingSample(text,14.5,45),{size:43,rows:[text]});
 assert.deepEqual(headingSample("  孤独 \t 摇滚！ ",10).rows,["孤独 摇滚！"]);
 assert.deepEqual(headingSample("",10).rows,[])
});

test("Two-line water titles keep words, brackets and ordinal suffixes together",()=>{
 assert.deepEqual(headingSample("暗机 DARK MACHINE · 2",11).rows,["暗机 DARK","MACHINE · 2"]);
 assert.deepEqual(headingSample("读书会 [新篇] 春季",8).rows,["读书会","[新篇] 春季"]);
 assert.deepEqual(headingSample("SPY×FAMILY 间谍过家家",10).rows,["SPY×FAMILY","间谍过家家"]);
 assert.deepEqual(headingSample("Frieren: Beyond Journey’s End",15).rows,["Frieren: Beyond","Journey’s End"]);
});

test("Water heading overflow respects graphemes and caps unbreakable strings",()=>{
 const z="🧑‍🚀",accent="e\u0301",flag="🇨🇳";
 const glyphs=s=>Array.from(new Intl.Segmenter("zh",{granularity:"grapheme"}).segment(s),q=>q.segment);
 const rows=headingSample((z+accent+flag).repeat(40),9).rows;
 assert.equal(rows.length,2);
 assert.ok(rows[1].endsWith("…"));
 assert.ok(rows.flatMap(glyphs).every(t=>[z,accent,flag,"…"].includes(t)));
 assert.deepEqual(linesFor("你好"+z+accent+"秋天",3,2,s=>glyphs(s).length),["你好"+z,accent+"秋天"]);
 assert.ok(headingSample("A".repeat(140),12).rows.at(-1).endsWith("…"))
});

test("Long summaries preserve the full normalized text, graphemes and reading anchor",()=>{
 const {paragraphs,currentLeaf}=require("../src/reading-inscription");
 const g=new Intl.Segmenter("zh",{granularity:"grapheme"});
 const columns=s=>Array.from(g.segment(s)).length*57;
 const text="  队长突然说：“替我保管。”   日记在风中翻开，又掉出了一张纸。  第一站是 Frieren。\n"+"🧑‍🚀风铃 e\u0301 和气球。".repeat(37);
 const wide=paragraphs(text,false,columns);
 const small=paragraphs(text,true,columns);
 for(const pages of [wide,small]){
  assert.ok(pages.length>3);
  assert.equal(pages.map(p=>p.text).join(""),text.replace(/\s+/gu," ").trim());
  for(const [i,page] of pages.entries()){
   assert.equal(page.number,i+1);assert.equal(page.total,pages.length);
   assert.equal(page.start,i===0?0:pages[i-1].end);
   assert.ok(page.lines.length<=(pages===wide?6:5));
   assert.ok(page.lines.every(r=>columns(r)<=642&&!/^[，。！\u200d\u0301]/.test(r)&&!r.endsWith("\u200d")));
   assert.equal(currentLeaf(pages,page.start),page);
  }
 }
 const anchor=wide[2].start;
 const resumed=currentLeaf(small,anchor);
 assert.ok(resumed.start<=anchor&&anchor<resumed.end);
 assert.strictEqual(currentLeaf(wide,anchor),wide[2]);
});
test("Summary paging keeps a sentence ending together and has no empty final leaf",()=>{
 const {paragraphs,synopsisOf}=require("../src/reading-inscription");
 const width=s=>[...s].length*100;
 const rows=paragraphs("天空忽然暗了。下一秒风吹过。",false,width)[0].lines;
 assert.deepEqual(rows,["天空忽然暗","了。下一秒风","吹过。"]);
 assert.deepEqual(paragraphs("",true,width),[]);
 assert.deepEqual(paragraphs("X".repeat(36),false,width).map(p=>p.lines.length),[6]);
 assert.deepEqual(paragraphs("X".repeat(37),false,width).map(p=>p.lines.length),[4,3]);
 assert.ok(synopsisOf({title:"风",original:"Wind",tags:["日常"]}).includes("Wind"));
 assert.ok(synopsisOf({title:"风"}).includes("暂时没有简介"));
});
test("Reading a summary announces the current page and feedback only",()=>{
 const {screenTitle}=require("../src/reading-mirror");
 const item={title:"新页",summary:"第一页，第二页，第三页。"};
 const s=screenTitle({item,detail:true,leaf:{number:2,total:3,text:"第二页"},message:"已收录为想看"});
 assert.match(s,/第 2 \/ 3 页/);assert.match(s,/第二页，已收录为想看/);
 assert.ok(!s.includes("第一页")&&!s.includes("第三页"));
});

test("Search syntax keeps multiword titles and separates one tag from a preset", () => {
  assert.deepEqual(parseQuery("  星  与  海  ＃奇幻 ", "日常"), { query: "星 与 海", tag: "奇幻" });
  assert.deepEqual(parseQuery(" #历史 "), { query: "", tag: "历史" });
  assert.deepEqual(parseQuery("C#"), { query: "C#", tag: "" });
  assert.deepEqual(parseQuery(" ", "科幻"), { query: "", tag: "科幻" });
  for (const s of ["", "　", "＃", "星 #", "#猫 #鱼", "＃" + "水".repeat(41), "月".repeat(141)])
    assert.ok(parseQuery(s).error, s);
});

test("Readable ink always has a text equivalent, including the fallback without a poster", () => {
  const item = {title: "试阅", year: "2026", total: 13, publicScore: 8, mediaFormat:"TV", summary: "下一章", cover: "not-a-title"};
  const s = {counter:"1 / 8", item, message:"已收录"};
  assert.equal(titleAndMeta({total:0,publicScore:0}), "");
  assert.match(screenTitle(s), /^1 \/ 8，试阅，2026.*TV.*全 13 集.*8\.0，已收录$/);
  assert.ok(!screenTitle(s).includes("下一章"));
  assert.match(screenTitle({...s,detail:true}),/下一章，已收录/);
  assert.equal(screenTitle({title:"无结果",message:"换个标签"}), "无结果，换个标签");
  assert.deepEqual(linesFor("水滴🫧与海，还有更远的地方", 4, 2, s => [...s].length),["水滴🫧与","海，还…"]);
});

test("The projected sphere leaves the title bar and the search controls clear", () => {
  for (const [w,h,bar] of [[320,568,55],[412,830,55],[580,410,49],[1030,560,49],[1152,699,72],[1920,1080,72],[3840,1620,72]]) {
    const p = layout(w,h,bar);
    assert.ok(p.cx-p.r>0 && p.cx+p.r<w && p.cy-p.r>bar && p.cy+p.r<h-98);
    assert.ok(Math.abs((p.x*h+w)/2-p.cx)<1e-6 && Math.abs((1-p.y)*h/2-p.cy)<1e-6);
    assert.ok(Math.abs(p.radius*h/2-p.r)<1e-6);
  }
});

test("Four distinct currents start at one point each and close continuously around the target", () => {
  const source = new T.Vector3(-.7,.25,0);
  assert.deepEqual(interval(0),[0,0]);
  assert.ok(interval(.005)[1] < .005);
  let prev=[0,0];
  for(let j=1;j<=1000;j++){
    const next=interval(j/1000);
    assert.ok(next[0]>=prev[0] && next[1]+1e-7>=prev[1] && next[0]<next[1]+1e-7 && next[1]<=1.000001);
    prev=next;
  }
  for (let i=0;i<4;i++){
    const place = u=>gather(new T.Vector3(),i,u,source,.32,-.02,.68,.7);
    assert.ok(Math.hypot(place(0).x-source.x,place(0).y-source.y)<1e-7);
    let previous=place(0);
    for(let j=1;j<=400;j++){
      const pt=place(j/400);
      assert.ok(previous.distanceTo(pt)<.048);
      previous=pt;
    }
    assert.ok(Math.hypot(previous.x-.32,previous.y+.02)<.14);
  }
  const points=["score","publicScore","all"].map(mode=>rank(new T.Vector3(),0,.62,source,0,0,.68,mode,.7));
  for (const [i,p] of points.entries())assert.ok(p.distanceTo(points[(i+1)%3])>.085)
});

test("Water grows, overshoots, settles and collapses with volume-preserving strain", () => {
  assert.equal(shape(.25,0,0).size,0);
  assert.ok(shape(.44,0,0).size<.02);
  assert.ok(shape(1.63,0,0).size>1);
  assert.ok(Math.abs(shape(6,0,0).size-1)<.0001);
  assert.equal(shape(6,1,0).size,0);
  for (let k=0;k<480;k++){
    const d=shape(k/60,k>420?(k-420)/60:0,Math.sin(k/11));
    assert.ok(d.size>=0&&Math.abs(d.x*d.y*d.z-d.size**3)<1e-6);
  }
});

test("Each larger satellite re-enters the body and detaches with a different path", () => {
  for(let i=0;i<8;i++){
    const d=Array.from({length:901},(_,k)=>satellite(i,k/30));
    const radii=d.map(p=>Math.hypot(p.x,p.y,p.z));
    assert.ok(Math.min(...radii)<.98 && Math.max(...radii)>1.2);
    for(let j=1;j<d.length;j++)assert.ok(Math.abs(radii[j]-radii[j-1])<.045);
  }
  const pose=new T.Object3D(), arrays=[];
  for (const time of [.74,1.18]){
    const mats=[];
    const drops={setMatrixAt:(i,m)=>mats[i]=m.clone().elements.slice(12,15),instanceMatrix:{}};
    swarm(drops,pose,time,2,1,0);arrays.push(mats);
    assert.equal(drops.count,43);
  }
  assert.ok(arrays[0].every((xyz,i)=>xyz.some((v,j)=>Math.abs(v-arrays[1][i][j])>.0001)));
});

test("Low, standard and high use finite, shared implicit surfaces and release their geometry", () => {
  const material=new T.MeshBasicMaterial();
  const counts=[];
  for(const [n,level] of ["light","standard","high"].entries()){
    const body=createBody(material,level),mesh=body.mesh;
    let disposed=0;
    mesh.geometry.addEventListener("dispose",()=>disposed++);
    let peak=0;
    for(let t=0;t<8;t+=.79){
      body.sample(t,Math.sin(t)*.44);
      assert.equal(body.lobes.length,4+2*n);
      assert.ok(mesh.count>0 && mesh.count<mesh.geometry.attributes.position.count);
      assert.equal(mesh.geometry.drawRange.count,mesh.count);
      for(const attr of [mesh.geometry.attributes.position,mesh.geometry.attributes.normal]){
        assert.ok(attr.array.subarray(0,mesh.count*3).every(Number.isFinite));
        assert.equal(attr.updateRanges[0].count,mesh.count*3);
      }
      peak=Math.max(peak,mesh.count);
    }
    counts.push(peak);
    body.dispose();assert.equal(disposed,1);
  }
  assert.ok(counts[0]<counts[1]&&counts[1]<counts[2]);
  material.dispose();
});

test("No sphere in rank-only mode. Interrupt, re-enter, reduce motion and close without a residual effect", () => {
  const quality={level:"high",reduced:false}, still={level:"light",reduced:true};
  let updates=0;
  const orb=createOrb(quality,()=>updates++);
  const advance=n=>{for(let j=0;j<n;j++)orb.step(1/60,1260,760,72)};
  const camera=new T.PerspectiveCamera(38,1.6,.1,40);
  camera.position.set(0,1.4,3);
  assert.equal(orb.casting,false);assert.equal(orb.busy,false);
  orb.invoke("score");advance(22);assert.ok(orb.ranking&&!orb.casting);
  orb.open({kind:"idle"});advance(54);assert.ok(!orb.ranking&&orb.casting&&orb.weight===1);
  assert.ok(Number.isFinite(orb.sight(camera).x));
  orb.leave();advance(8);assert.ok(orb.weight>0&&orb.weight<1);
  orb.open({kind:"idle"});advance(70);assert.ok(orb.weight===1&&orb.focus===1);
  orb.tune(still);advance(1);assert.ok(!orb.busy&&orb.casting);
  orb.leave();assert.equal(orb.sight(camera),null);assert.ok(!orb.busy&&!orb.casting);
  orb.invoke("publicScore");advance(2);assert.ok(!orb.ranking);
  orb.tune(quality);orb.open({kind:"result"});advance(17);orb.leave();orb.invoke("all");
  advance(32);assert.ok(orb.ranking&&!orb.casting);
  advance(120);assert.ok(!orb.ranking&&!orb.busy&&updates>0);orb.dispose();orb.dispose();
});

test("The short return gesture reaches the palm and leaves no active trail in the next draw", () => {
  const scene = new T.Scene();
  const streams = createStreams(scene);
  const state = {x:.34,y:.02,r:.7,t:3,age:3.02,exit:.47,cast:0,mode:"orb",hand:new T.Vector3(-.52,-.19,0),
    staff:new T.Vector3(-1.16,.52,0),aspect:1.6,quality:2,echo:0,dir:-1};
  streams.frame(state);
  const sheet=scene.getObjectByName("Water · tapered currents");
  assert.ok(sheet.visible && sheet.geometry.drawRange.count>0);
  assert.ok(sheet.geometry.attributes.position.array.every(Number.isFinite));
  streams.frame({...state,age:0,exit:0});
  assert.ok(!scene.children.some(o=>o.visible));
  const freed=[];
  for (const o of scene.children) o.geometry.addEventListener("dispose",()=>freed.push(o.name));
  streams.dispose();assert.equal(freed.length,2);
});
