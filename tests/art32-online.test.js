const {test} = require("node:test");
const assert = require("node:assert/strict");
const picks = require("../src/gallery-picks");
const works = picks.themes.slice(1).flatMap(t=>t[1]);
const detail = (row,patch={}) => ({error:false,body:{
  id:row.key,userId:row.user,illustType:0,xRestrict:0,isLoginOnly:false,isUnlisted:false,
  width:1557,height:2314,urls:{regular:"https://i.pximg.net/img-master/img/2021/01/22/18/55/31/"+row.key+"_p0_master1200.jpg"},...patch
}});
test("all curated entries use the actual preview metadata and preserve previous links",()=>{
  assert.equal(works.length,15);
  for(const row of works){
    const data=detail(row);
    const info=picks.regularPreview(row,data);
    assert.equal(info.ratio,1557/2314);
    assert.equal(info.url,data.body.urls.regular);
    assert.ok(picks.matchesSource("Pixiv #"+row.key+" · 原帖预览",row.label));
  }
});
test("only an available, public, all-ages illustration by the credited artist can load",()=>{
  const row=works[0];
  for(const patch of [{id:"42"},{userId:"0"},{xRestrict:1},{xRestrict:undefined},{isMasked:true},
    {isLoginOnly:true},{isUnlisted:true},{isLoginOnly:undefined},{width:0},{height:-1},{illustType:2}]){
    assert.throws(()=>picks.regularPreview(row,detail(row,patch)));
  }
  assert.throws(()=>picks.regularPreview(row,{...detail(row),error:true}));
  assert.throws(()=>picks.regularPreview({...row},detail(row)));
});
test("reject mismatched, cropped, original, non-HTTPS or redirected gallery assets",()=>{
  const row=works[0], src=detail(row).body.urls.regular;
  for(const regular of [src.replace("https:","http:"),src.replace(".net/",".net.evil/"),
    src.replace("/img-master/","/img-original/"),src.replace("p0","p1"),src+"?redirect=1",
    src.replace(row.key,works[1].key),src.replace("img-master","c/250x250/img-master"),undefined]){
    assert.throws(()=>picks.regularPreview(row,detail(row,{urls:{regular,original:src}})));
  }
});
