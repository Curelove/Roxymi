"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const { EventEmitter } = require("node:events");
const { createWindowBehavior, preferences, updateShortcuts } = require("../desktop/window-behavior");
const iconDir = path.join(__dirname, "../desktop/resources/window-icons");

function fixture(initial = {}, flags = {}) {
  const f = { trays:[], saved:[], hidden:true, minimized:false, sent:[], closed:0 };
  const win = new EventEmitter();
  Object.assign(win, {
    isDestroyed:() => false, isMinimized:() => f.minimized,
    restore() { f.minimized = false; },
    hide() { f.hidden = true; },
    show() { f.hidden = false; win.emit("show"); },
    minimize() { f.minimized = true; win.emit("minimize"); },
    focus(){}, close(){ f.closed++; },
    setIcon(p) { assert.ok(fs.existsSync(p)); f.icon = path.basename(p); },
    webContents: { send(key){ f.sent.push(key); } }
  });
  class Tray extends EventEmitter {
    constructor(file) {
      super();
      if (flags.noTray) throw Error("Tray creation failed");
      assert.equal(path.basename(file),"tray.ico");
      f.trays.push(this);
    }
    setToolTip(){} setContextMenu(m) { this.menu=m; }
    destroy(){ this.dead=true; }
    isDestroyed(){ return !!this.dead; }
  }
  const manager = createWindowBehavior({
    app:{}, win, Tray, Menu:{buildFromTemplate:x => x}, iconDir, isolated:true,
    initial, startupVisible:flags.visible, commit(p) {
      if (flags.readOnly) throw Error("read only");
      f.saved.push(p);
    }
  });
  return Object.assign(f,{ win, manager });
}

test("window controls use ordinary close and minimize by default, without a resident tray",()=>{
  assert.deepEqual(preferences({windowIcon:"../abc",startInTray:"false",closeToTray:1}),
    {windowIcon:"tv-1",closeToTray:false,startInTray:false,minimizeToTray:false});
  const f=fixture(); f.manager.ready(); assert.equal(f.hidden,false);
  assert.equal(f.manager.interceptClose(),false); f.manager.minimize();
  assert.equal(f.minimized,true); assert.equal(f.trays.length,0);
});
test("tray startup, click restore, command search and explicit quit work independently",()=>{
  const f=fixture({startInTray:true}); f.manager.ready(); assert.ok(f.hidden);
  const tray=f.trays[0]; tray.emit("click"); assert.ok(!f.hidden);
  assert.equal(f.manager.interceptClose(),false);
  f.manager.save({closeToTray:true,windowIcon:"tv-2",unsafeKey:"bad"});
  assert.equal(f.icon,"tv-2.ico"); assert.ok(!Object.hasOwn(f.saved[0],"unsafeKey"));
  assert.ok(f.manager.interceptClose()); assert.ok(f.hidden);
  tray.menu[1].click(); assert.ok(!f.hidden); assert.deepEqual(f.sent,["bm:tray-search"]);
  assert.ok(f.manager.interceptClose()); tray.menu[3].click();
  assert.equal(f.closed,1); assert.equal(f.manager.interceptClose(),false);
  f.win.emit("closed"); assert.ok(tray.isDestroyed());
});
test("native and title-bar minimize, disabling all switches, and reopening during startup",()=>{
  const f=fixture({minimizeToTray:true}); f.manager.ready();
  f.win.minimize(); assert.ok(f.hidden);
  f.manager.restore(); assert.ok(!f.minimized && !f.hidden);
  f.manager.minimize(); assert.ok(f.hidden);
  f.manager.save({minimizeToTray:false}); assert.ok(!f.hidden && f.trays[0].dead);
  const g=fixture({startInTray:true}); g.manager.restore(); g.manager.ready(); assert.ok(!g.hidden);
  const h=fixture({startInTray:true},{visible:true}); h.manager.ready(); assert.ok(!h.hidden);
});
test("unavailable tray cannot strand window, preferences roll back on errors",()=>{
  const f=fixture({startInTray:true,closeToTray:true,minimizeToTray:true},{noTray:true});
  f.manager.ready(); assert.ok(!f.hidden); assert.equal(f.manager.interceptClose(),false);
  f.manager.minimize(); assert.ok(f.minimized); assert.throws(()=>f.manager.save({windowIcon:"tv-2"}));
  const g=fixture({}, {readOnly:true});
  assert.throws(()=>g.manager.save({windowIcon:"tv-2",closeToTray:true}));
  assert.ok(g.trays[0].dead); assert.equal(g.icon,"tv-1.ico"); assert.ok(!g.manager.interceptClose());
});
test("shortcut update preserves custom icons, different apps and test profiles",()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),"bm-linktest-"));
  const link=path.join(temp,"Bangumi Manager.lnk"), exe=path.join(temp,"Bangumi-Manager.exe");
  const item={ target:exe, icon:exe, iconIndex:0 };
  let writes=0;
  const options={app:{isPackaged:true,getPath:()=>temp},iconDir,shell:{
    readShortcutLink:()=>item,writeShortcutLink(file,mode,details){
      assert.equal(file,link);assert.equal(mode,"update");assert.deepEqual(details,{icon:"new",iconIndex:0});writes++;
    }
  }};
  fs.writeFileSync(link,"fixture");
  try {
    updateShortcuts({...options,isolated:true},"new",exe);
    updateShortcuts(options,"new",exe);
    item.icon="custom.ico";updateShortcuts(options,"new",exe);
    item.icon=exe;item.target="other.exe";updateShortcuts(options,"new",exe);
    assert.equal(writes,1);
  } finally { fs.unlinkSync(link);fs.rmdirSync(temp); }
});
test("all three icons ship as seven-size ICOs and transparent PNG previews",()=>{
  for (const name of ["tv-1","tv-2","tray"]) {
    const ico=fs.readFileSync(path.join(iconDir,name+".ico"));
    assert.equal(ico.readUInt16LE(4),7);
    assert.deepEqual(Array.from({length:7},(_,i)=>ico[6+16*i]||256),[16,24,32,48,64,128,256]);
    const png=fs.readFileSync(path.join(iconDir,name+".png"));
    assert.equal(png.readUInt32BE(16),256);assert.equal(png[25],6);
  }
});
