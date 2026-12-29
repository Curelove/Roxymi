"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const os=require("node:os");
const {pathToFileURL}=require("node:url");
const {createSecretStore,localChannels,ownsFrame}=require("../desktop/local-access.js");
test('Only the original local document and top frame can call desktop handlers',async()=>{
 const file=path.resolve(__dirname,"../desktop/app/index.html");
 const frame={url:pathToFileURL(file).href},sender={mainFrame:frame},win={isDestroyed:()=>false,webContents:sender};
 const accept=e=>ownsFrame(e,win,file);
 const local={sender,senderFrame:frame};
 assert.ok(accept(local));assert.equal(accept({...local,senderFrame:{...frame}}),false);
 assert.equal(accept({...local,sender:{mainFrame:frame}}),false);
 let read,ctl,calls=0;
 const ipc=localChannels({handle(_,f){read=f},on(_,f){ctl=f}},accept);
 ipc.handle('read',()=>++calls);ipc.on('call',()=>++calls);
 read(local);ctl(local);assert.equal(calls,2);
 frame.url='about:blank';assert.throws(()=>read(local));
 ctl(local);assert.equal(calls,2);assert.equal(local.returnValue,null);
});
test('Unavailable protected storage keeps the disk empty and cannot replace a credential', t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bm-storage-test-'));
 const key='bm-pat-999-'+'a'.repeat(24);
 const fake={isEncryptionAvailable:()=>false,getSelectedStorageBackend:()=>'gnome_libsecret',
  encryptString:()=>Buffer.from([8,2,3]),decryptString:()=>JSON.stringify({key,token:'sample'})};
 const store=createSecretStore(fake,dir);
 t.after(()=>{store.remove(key);fs.rmdirSync(dir)});
 assert.throws(()=>store.write(key,'sample'));assert.deepEqual(fs.readdirSync(dir),[]);
 fake.isEncryptionAvailable=()=>true;
 assert.throws(()=>store.write("bad","sample"));assert.throws(()=>store.write(key,""));
 assert.equal(store.write(key,'sample'),true);
 assert.equal(store.write(key,'second'),false);
 assert.equal(store.read(key),'sample');
 fake.decryptString=()=>{throw Error('sample')};
 assert.throws(()=>store.read(key),e=>!e.message.includes('sample'));
 assert.equal(store.remove(key),true);assert.equal(store.read(key),null);
});
test('Window bootstrap stays local, capsule uses the sandbox bridge',()=>{
 const desktop=n=>fs.readFileSync(path.join(__dirname,'../desktop',n),'utf8');
 const main=desktop("electron-main.js");
 assert.doesNotMatch(main,/nodeIntegration:\s*true|contextIsolation:\s*false/);
 assert.match(main,/capsule-preload\.js"[\s\S]{0,135}sandbox: true/);
 assert.match(desktop("preload.js"),/require\("\.\/app\/renderer\.bundle\.js"\)/);
 assert.doesNotMatch(desktop("preload.js"),/exposeInMainWorld/);
 const src=desktop("capsule-preload.js");
 assert.doesNotMatch(src,/ipcRenderer\.invoke|ipcRenderer\.sendSync/);
});