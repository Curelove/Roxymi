"use strict";
const assert = require("node:assert/strict");
const { parsePack, readStyle, savePack, playPose } = require("../src/mascot-pack.js");
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
const p = {
  format:"roxymi.mascot/2", name:"雪团", theme:"midnight", portraits:{guide:png},
  dialogues:{cheer:["下次见！"]}, poses:{guide:"nod",cheer:"hop"}, menu:["guide","cheer"]
};
const parse = changes => parsePack(JSON.stringify({...p,...changes}));
const valid = parse({});
assert.deepEqual(readStyle(valid), { format:p.format, theme:p.theme, poses:p.poses, menu:p.menu });
const bad = [
  {format:"roxymi.mascot/1"},{format:"roxymi.mascot/3"},{theme:"javascript:alert(1)"},
  {theme:"__proto__"},{theme:{background:"url(...)"}},{theme:["sky"]},
  {menu:["guide","guide"]},{menu:["exec"]},{menu:[{"action":"readFile"}]},{menu:"guide"},
  {poses:{guide:"constructor"}},{poses:{other:"nod"}},{poses:{guide:["hop"]}},
  {dialogues:{guide:["file:///../other"]}},{dialogues:{guide:["https://invalid"]}},
  {dialogues:{guide:["..\\other"]}},{dialogues:{guide:["<script>"]}},
  {name:"javascript:x"},{name:"\u202ebad"},{name:"x".repeat(31)},
  {script:"main.js"},{css:"body{}"},{portraits:{guide:"https://invalid"}},
  {portraits:{guide:"data:image/svg+xml;base64,AAAA"}},{portraits:{guide:png.slice(0,-4)}}
];
for(const change of bad) assert.throws(()=>parse(change), JSON.stringify(change));
assert.throws(()=>parsePack(JSON.stringify(p)+" ".repeat(3*1024*1024)));
assert.equal(readStyle({customMascotStyle:{...valid.customMascotStyle,menu:["command"]}}),null);
const buffer=Buffer.from(png.slice(22),"base64");
buffer.writeUInt32BE(2048,16);buffer.writeUInt32BE(2048,20);
const big="data:image/png;base64,"+buffer.toString("base64");
// Header fixture tests sizing only. Actual 2048px PNG decoding is covered in the browser.
assert.throws(()=>parse({portraits:{guide:big,cheer:big,fluster:big,alert:big}}),/总像素/);
buffer.writeUInt32BE(2049,16);
assert.throws(()=>parse({portraits:{guide:"data:image/png;base64,"+buffer.toString("base64")}}),/2048/);
const el={ownerDocument:{defaultView:{matchMedia:()=>({matches:true})}}, animate(){assert.fail("reduced motion")}};
assert.equal(playPose(el,"hop"),true);
assert.equal(playPose(el,"unknown"),false);

(async()=>{
 const legacy=parsePack(JSON.stringify({format:"roxymi.mascot/1",name:"第一版",portraits:{guide:png}}));
 const state={...legacy,preserved:77};
 await savePack(state,valid,false,async()=>{});
 assert.equal(state.customMascotStyle.theme,p.theme);
 assert.equal(state.mascotPackPrevious.customMascotName,legacy.customMascotName);
 const before=JSON.stringify(state);
 await assert.rejects(savePack(state,legacy,false,async()=>{throw Error("offline");}));
 assert.equal(JSON.stringify(state),before);
 await savePack(state,state.mascotPackPrevious,true,async()=>{});
 assert.equal(state.customMascotName,legacy.customMascotName);
 assert.equal(state.customMascotStyle,null);
 assert.equal(state.mascotPackPrevious,null);
 assert.equal(state.preserved,77);
 await savePack(state,valid,false,async()=>{});
 await savePack(state,legacy,false,async()=>{});
 assert.equal(state.customMascotStyle,null);
 await savePack(state,state.mascotPackPrevious,true,async()=>{});
 assert.deepEqual(state.customMascotStyle,valid.customMascotStyle);
 console.log("v2 presets, untrusted inputs, pixel limits, failed save rollback and v1/v2 restore passed.");
})().catch(error=>{console.error(error);process.exitCode=1;});
