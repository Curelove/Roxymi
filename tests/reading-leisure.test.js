"use strict";
const assert=require("node:assert/strict");
const {reaction,createLeisure}=require("../src/reading-leisure");
const {dominant}=require("../src/reading-reveal");
assert.equal(reaction(3,()=>.69),1);
assert.equal(reaction(1,()=>.15),1);
assert.equal(Array.from({length:100},(_,i)=>reaction(0,()=>i/100)).filter(n=>n===1).length,57);
for(const [night,kind] of [[false,"read"],[true,"sleep"]]){
 const {step,wake}=createLeisure(()=>.1);
 let v;
 for(let i=0;i<605;i++)v=step(1/60,true,night,()=>{});
 assert(v[kind]>.9);wake();v=step(1/60,true,night,()=>{});assert(v[kind]>.7);
 for(let i=0;i<40;i++)v=step(1/60,true,night,()=>{});
 assert.equal(v[kind],0);
}
assert.deepEqual(dominant([0,0,0,0,255,255,255,255]),[114,203,245]);
assert(dominant([220,12,34,255,33,33,233,0])[0]>220);
console.log("weighted reactions, interruptible leisure, cover hue passed");