"use strict";

const assert = require("node:assert/strict");
const {
  makeTapGate, findLedge, constrain, directionOf, fly, hasCustomPortrait
} = require("../src/roxy-bookmark.js");

// A four-click burst cannot trigger on the fifth tap minutes later. The quick
// five-tap window has no relationship with the existing 15-second / 100-tap streak.
const coord = {};
const sequence = makeTapGate(coord);
assert.deepEqual([100, 200, 300, 400, 2400].map(sequence.tap), Array(5).fill(false));
assert.deepEqual([2450, 2550, 2670, 2810].map(sequence.tap), [false, false, false, true]);
sequence.started(2810);
assert.deepEqual(Array.from({length:10}, (_,i) => sequence.tap(2900+i*90)), Array(10).fill(false));
const remount = makeTapGate(coord);
assert.deepEqual([7000, 7100, 7200, 7300, 7400].map(remount.tap), Array(5).fill(false));
assert.deepEqual([80000, 80100, 80200, 80300, 80400].map(remount.tap), [false, false, false, false, true]);
assert.equal(remount.tap(80500), false);
remount.clear();
assert.deepEqual([80600, 80700, 80800, 80900].map(remount.tap), Array(4).fill(false));
assert.equal(hasCustomPortrait({}), false);
assert.equal(hasCustomPortrait({customMascotPortraits:{explain:"  "}}),false);
assert.equal(hasCustomPortrait({customMascotPortraits:{panic:"unused.png"}}),true);

const bounds = { left:-1200, right:90, top:-780, bottom:38 };
const h = 146;
const ledge = findLedge(bounds,h,[
  {left:-300,right:90,top:-735}, // too high for a short throw
  {left:-320,right:90,top:-142}, // actual panel
  {left:100,right:105,top:-160}, // outside pane
  {left:-550,right:-350,top:125} // below viewport
]);
assert.equal(ledge.y,-152);
assert.equal(findLedge(bounds,h,[]).y,-10);
const start = fly(0,h,ledge,bounds.top);
assert.equal(start.opacity,0);
const stop = fly(1900,h,ledge,bounds.top);
assert.equal(stop.opacity,1);
assert.equal(stop.x,ledge.x);
assert.equal(stop.y,ledge.y);
let prev = start;
for (let t = 4; t <= 1900; t += 4) {
  const point = fly(t,h,ledge,bounds.top);
  assert.ok(point.x > bounds.left && point.x < bounds.right);
  assert.ok(point.y > bounds.top && point.y < bounds.bottom);
  assert.ok(Math.hypot(point.x - prev.x, point.y - prev.y)<3);
  prev = point;
}
assert.deepEqual(constrain({x:0,y:0},bounds,h),{x:0,y:0});
for (const [x,y,dir] of [[1,0,"e"],[1,2,"se"],[-1,2,"sw"],[-1,0,"w"],[-1,-2,"nw"],[1,-2,"ne"]]) {
  assert.equal(directionOf(x,y),dir);
  const p=constrain({x:x*4000,y:y*4000},bounds,h);
  assert.ok(p.x > bounds.left && p.x < bounds.right);
  assert.ok(p.y > bounds.top && p.y < bounds.bottom);
}
console.log("Roxymi bookmark: tap window, shared cooldown, custom portrait, ledge, flight and chase passed.");
