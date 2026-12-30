const assert=require("node:assert/strict");
const {parsePack}=require("../src/mascot-pack.js");
const png="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
const p={format:"roxymi.mascot/1",name:"雪团",portraits:{guide:png},dialogues:{pout:["慢一点。"]}};
const parse=x=>parsePack(JSON.stringify({...p,...x}));
assert.equal(parse({}).customMascotName,p.name);
for(const x of [{main:"foo"},{name:"<html>"},{dialogues:{unknown:[]}},{portraits:{guide:"https://invalid"}},{portraits:{guide:"file:///test.png"}},{portraits:{guide:"data:image/svg+xml;base64,AA=="}},{portraits:{guide:png.slice(0,22)+"AA=="}}])assert.throws(()=>parse(x));
assert.throws(()=>parsePack('{"__proto__":1}'));
console.log("declarative mascot pack validation passed");