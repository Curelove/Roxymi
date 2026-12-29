"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const channel = require("../src/release-channel");
const desktop = require("../desktop/desktop-updater-main");
const root = desktop.GITHUB_RELEASES_PAGE;
const entry = (tag) => '<entry><title>' + tag + '</title><link href="' + root + '/tag/' + tag + '"/></entry>';
const asset = (name,tag="v1.2.0-beta.1") => ({name,browser_download_url:root+"/download/"+tag+"/"+name});
const latest = (v,request) => channel.latest(v,request,desktop.parseReleasesAtomLatest,desktop.parseExpandedAssetsHtml);
test("Stable and beta channels rank full versions, numeric beta revisions and drafts",async()=>{
 const req=async()=>({status:200,text:JSON.stringify([{tag_name:"v3.0.0",draft:true},{tag_name:"v1.2.0-beta.10",prerelease:true},{tag_name:"1.1.2"},{tag_name:"v1.2.0-beta.2",prerelease:true}])});
 assert.equal((await latest("1.1.2",req)).hasUpdate,false);
 assert.equal((await latest("1.2.0-beta.2",req)).version,"1.2.0-beta.10");
 assert.equal(channel.compareSemver("1.2.0","v1.2.0-beta.10"),1);
 assert.equal(channel.compareSemver("1.2.0","1.2.0"),0);
});
test("Public feed fallback keeps stable users on stable and limits downloads to the selected release",async()=>{
 const req=async url=>{
  if(url.includes("api.github.com"))return {status:403};
  if(url.endsWith(".atom"))return {status:200,text:entry("v1.2.0-beta.1")+entry("1.1.2")};
  const tag=url.split("/").pop();
  return {status:200,text:'<a href="/Curelove/Roxymi/releases/download/'+tag+'/main.js"></a>'};
 };
 for(const [cur,next] of [["1.0.0","1.1.2"],["1.2.0-beta.0","1.2.0-beta.1"]]){
  const res=await latest(cur,req);
  assert.equal(res.version,next);assert.equal(res.source,"atom");assert.equal(res.assets.length,1);
  assert.equal(channel.validAsset(res,asset("main.js","v9.0.0")),false);
 }
});
test("Installed and portable users only receive matching packages",()=>{
 const zip=asset("Roxymi-v1.2.0-beta.1-win-x64.zip"),exe=asset("Roxymi-Setup-1.2.0-beta.1-win-x64.exe");
 assert.equal(desktop.selectDesktopUpdateAsset([zip,exe],"installed").preferred,exe);
 assert.equal(desktop.selectDesktopUpdateAsset([zip,exe],"portable").preferred,zip);
 assert.equal(desktop.selectDesktopUpdateAsset([zip],"installed").preferred,null);
 assert.equal(desktop.selectDesktopUpdateAsset([exe],"portable").preferred,null);
});
test("A modified cache never triggers a restart",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"roxymi-verify-"));
 const p=path.join(dir,"update.zip");let quit=false;
 try{
  fs.writeFileSync(p,"unexpected");
  await assert.rejects(desktop.applyPrepared({dlPath:p,expected:"0".repeat(64)},()=>{quit=true}),/已变更/);
  assert.equal(quit,false);
 }finally{fs.unlinkSync(p);fs.rmdirSync(dir)}
});