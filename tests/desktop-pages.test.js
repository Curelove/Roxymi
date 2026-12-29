"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { isolateDesktopPages } = require("../desktop/window-behavior.js");
function page() {
 const c = new EventEmitter();
 c.setWindowOpenHandler = f=>c.open=f;
 c.session = {setPermissionRequestHandler(f){this.request=f},setPermissionCheckHandler(f){this.check=f}};
 c.allowed = (name,...args)=>{
   let allowed=true;
   c.emit(name,{preventDefault(){allowed=false}},...args);
   return allowed;
 };
 return c;
}
test("local documents keep their own page and external links use the browser",()=>{
 const main=page(),aux=page(),opened=[];
 isolateDesktopPages(main,async url=>opened.push(url));isolateDesktopPages(aux);
 for(const c of [main,aux]){
  for(const name of ["will-navigate","will-redirect"])assert.equal(c.allowed(name,"https://bgm.tv/"),false);
  assert.equal(c.open({url:"https://bgm.tv/"}).action,"deny");
  for(const url of ["file:///test","not a link","mailto:demo@example.org"])assert.equal(c.open({url}).action,"deny");
 }
 assert.deepEqual(opened,["https://bgm.tv/"]);
});
test("separate encyclopedia session stays readable with no desktop permissions",()=>{
 const main=page(),aux=page(),guest=page();
 isolateDesktopPages(main,async()=>{});isolateDesktopPages(aux);
 const params={partition:"persist:moegirl",src:"https://moegirl.uk/"};
 assert.equal(main.allowed("will-attach-webview",{},{...params,partition:""}),false);
 assert.equal(aux.allowed("will-attach-webview",{},params),false);
 const prefs={};assert.equal(main.allowed("will-attach-webview",prefs,params),true);
 assert.equal(prefs.nodeIntegration,false);assert.equal(prefs.sandbox,true);assert.equal(prefs.contextIsolation,true);
 main.emit("did-attach-webview",{},guest);
 assert.equal(guest.allowed("will-redirect","https://moegirl.uk/"),true);
 assert.equal(guest.allowed("will-navigate","file:///test"),false);
 assert.equal(guest.open({url:params.src}).action,"deny");
 assert.equal(guest.session.check(),false);guest.session.request(null,'media',v=>assert.equal(v,false));
});
