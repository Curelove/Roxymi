"use strict";
// Only the public Bangumi ID and the reconciliation queue travel with a vault.
// A local profile contains a random secret reference, never the bearer token.
const { getStandaloneHostBridge, isStandaloneDesktop } = require("./platform-env.js");
const local = new WeakMap();
const name = "bangumi-manager.personal-token.v1";
const keyPattern = /^bm-pat-([1-9]\d{0,15})-[a-f0-9]{24}$/;
const fields = ["accessToken", "verifiedUser", "autoPushOnEdit"];
const empty = () => ({accessToken:"", verifiedUser:null, autoPushOnEdit:false});
const has = (x,k) => Object.prototype.hasOwnProperty.call(x,k);
function adapter(plugin) {
  const app=plugin.app;
  if (isStandaloneDesktop()) {
    const bridge=getStandaloneHostBridge();
    const vault=app?.vault?.adapter;
    const base=vault?.getBasePath?.();
    if (!base || vault.inMemory || !bridge?.writeBangumiSecret || !bridge?.readBangumiSecret ||
        !bridge?.removeBangumiSecret || !globalThis.localStorage) return null;
    const id=name+":"+base;
    return {
      load:()=>JSON.parse(localStorage.getItem(id)||"null"),
      save:value=>value==null?localStorage.removeItem(id):localStorage.setItem(id,JSON.stringify(value)),
      put:(k,v)=>bridge.writeBangumiSecret(k,v),
      get:k=>bridge.readBangumiSecret(k),
      remove:k=>bridge.removeBangumiSecret(k)
    };
  }
  const store=app?.secretStorage;
  if (!store?.getSecret || !store?.setSecret || !app.loadLocalStorage || !app.saveLocalStorage) return null;
  return {
    load:()=>app.loadLocalStorage(name),
    save:v=>app.saveLocalStorage(name,v),
    put:(k,v)=>{store.setSecret(k,v);return true},
    get:k=>store.getSecret(k),
    remove:k=>{store.setSecret(k,"");return !store.getSecret(k)}
  };
}
function reference(id) {
  const bytes=globalThis.crypto.getRandomValues(new Uint8Array(12));
  return "bm-pat-"+id+"-"+Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
function validKey(key) {
  return typeof key==="string" && keyPattern.test(key);
}
function attach(plugin) {
  const state=local.get(plugin);
  if (!state) return;
  const cfg=plugin.settings.bangumiSync || (plugin.settings.bangumiSync={});
  if (state.cfg===cfg) return;
  // External refresh and desktop three-way merge replace the serialized object.
  // Reattach only the current host's credentials without passing them to the merge.
  if (cfg.tokenStorageVersion===1 || !cfg.accessToken) state.legacy=null;
  else if (state.legacy && cfg.accessToken!==state.legacy.accessToken) {
    state.legacy=Object.fromEntries(fields.filter(k=>has(cfg,k)).map(k=>[k,cfg[k]]));
  }
  state.cfg=cfg;
  for (const field of fields) {
    Object.defineProperty(cfg,field,{
      configurable:true,enumerable:false,
      get:()=>state.cfg===cfg&&!state.committing?state.auth[field]:empty()[field],
      set:value=>{if(state.cfg===cfg&&!state.committing)state.auth[field]=value}
    });
  }
}
async function initialize(plugin) {
  const raw=plugin.settings.bangumiSync;
  const cfg=plugin.settings.bangumiSync=raw&&typeof raw==="object"&&!Array.isArray(raw)?{...raw}:{};
  const legacy=cfg.tokenStorageVersion!==1 && typeof cfg.accessToken==="string" && cfg.accessToken.trim()
    ? Object.fromEntries(fields.filter(k=>has(cfg,k)).map(k=>[k,cfg[k]])) : null;
  const state={auth:empty(), legacy, key:"", store:null, profile:null, busy:false, failed:false};
  local.set(plugin,state);
  attach(plugin);
  try {
    state.store=adapter(plugin);
    if(!state.store)return;
    const profile=state.profile=state.store.load();
    if(!profile)return;
    if(!validKey(profile.key))throw Error();
    state.key=profile.key;
    // A failed recovery may coexist with a previous unprotected config. Never
    // allow that previous token to take over from a protected local reference.
    if(state.legacy)throw Error();
    const token=await state.store.get(profile.key);
    if(local.get(plugin)!==state || plugin.unloaded)return;
    if(typeof token!=="string" || !token.trim())throw Error();
    const user=profile.verifiedUser;
    if(user && String(user.id)!==keyPattern.exec(profile.key)[1])throw Error();
    state.auth={accessToken:token,verifiedUser:user||null,autoPushOnEdit:!!user&&profile.autoPushOnEdit===true};
  }catch{state.failed=true}
}
function metadata(state) {
  // Keep metadata intentionally narrow, including when recovering malformed local data.
  const u=state.auth.verifiedUser;
  return {key:state.key,verifiedUser:u?{
    id:u.id, username:u.username, nickname:u.nickname, avatar:u.avatar, verifiedAtMs:u.verifiedAtMs
  }:null,autoPushOnEdit:state.auth.autoPushOnEdit===true};
}
function setProfile(state,profile) {
  state.store.save(profile);
  if(JSON.stringify(state.store.load()??null)!==JSON.stringify(profile))throw Error();
  state.profile=profile;
}
function persistPreferences(plugin) {
  const s=local.get(plugin);
  if(!s?.key || s.failed || !s.store || s.busy || plugin.unloaded)return;
  const next=metadata(s);
  if(JSON.stringify(s.profile)===JSON.stringify(next))return;
  if(s.store.load()?.key!==s.key)throw Error("账号设置已变化，请重新打开。");
  setProfile(s,next);
}
function payload(plugin,data) {
  const s=local.get(plugin);
  if(!s||!data?.bangumiSync)return data;
  const cfg={...data.bangumiSync};
  for(const k of fields)delete cfg[k];
  if(s.legacy)Object.assign(cfg,s.legacy);
  return {...data,bangumiSync:cfg};
}
async function savePayload(plugin,data) {
  const s=local.get(plugin);
  if(!s)return data;
  // Desktop already merges against the file just before its atomic write.
  // Obsidian can save an old view before the external change notification arrives.
  if(s.legacy && !isStandaloneDesktop()){
    const current=(await plugin.loadData())?.bangumiSync;
    if(current?.accessToken!==s.legacy?.accessToken || current?.tokenStorageVersion===1){
      throw Error("另一端已更新令牌，请重新打开设置后保存。");
    }
  }
  persistPreferences(plugin);
  return payload(plugin,data);
}
function status(plugin) {
  const s=local.get(plugin);
  const who=isStandaloneDesktop()?"桌面版":"Obsidian";
  const legacy=!!s?.legacy && !s.key && !s.failed;
  const stored=!!s?.key;
  let note;
  if(s?.failed)note="本机令牌读取失败，已暂停连接。请重新验证或移除本机令牌。";
  else if(s&&!s.store)note=legacy?"旧令牌仍在共享设置中，已暂停使用。请用支持密钥存储的版本迁移，或移除旧令牌。":"当前环境无法保存密钥。仍可按用户 ID 只读核对。";
  else if(legacy)note="旧令牌仍以明文保存在共享设置中，已暂停使用。留空验证可迁移到本机并清除共享设置中的旧令牌。另一端需单独连接，历史备份不变。";
  else if(stored)note="令牌仅保存在本机 "+who+"，另一端需单独连接。";
  else note="验证后仅在本机 "+who+" 保存令牌，另一端需单独连接。";
  return {legacy,stored,canVerify:!s||!!s.store,canRemove:stored||!!s?.legacy||!!plugin.settings?.bangumiSync?.accessToken,note};
}
function candidate(plugin,typed) {
  const s=local.get(plugin);
  return typed || plugin.settings.bangumiSync.accessToken || (status(plugin).legacy?s.legacy.accessToken:"");
}
async function erase(store,key) {
  if(!key)return true;
  try{return await store.remove(key)===true}catch{return false}
}
async function change(plugin,token,user,current) {
  const s=local.get(plugin),cfg=plugin.settings.bangumiSync;
  const stale={ok:false,status:0,error:"账号设置已变化，请重新验证。"};
  const failure={ok:false,status:0,error:"无法保存本机令牌，请检查密钥存储后重试。"};
  if(!s || s.busy || plugin.unloaded || !current())return stale;
  if((token || s.key)&&!s.store)return failure;
  const previous={key:s.key,legacy:s.legacy,auth:s.auth,failed:s.failed,profile:s.profile};
  const oldId=plugin.settings.bangumiUserId, oldVersion=cfg.tokenStorageVersion;
  let next="",committing=false;
  s.busy=true;
  try{
    if(token){
      next=reference(user.id);
      if(await s.store.put(next,token)!==true || await s.store.get(next)!==token)throw Error();
    }
    if(!current() || plugin.unloaded || s.cfg!==cfg || s.legacy!==previous.legacy ||
       (s.store && (s.store.load()?.key??"")!==(previous.profile?.key??""))){
      await erase(s.store,next);return stale;
    }
    if(s.legacy && !isStandaloneDesktop() &&
        (await plugin.loadData())?.bangumiSync?.accessToken!==s.legacy.accessToken) {
      await erase(s.store,next);return stale;
    }
    if(!current() || plugin.unloaded || s.cfg!==cfg || s.legacy!==previous.legacy){
      await erase(s.store,next);return stale;
    }
    committing=s.committing=true;
    s.key=next;s.legacy=null;s.failed=false;
    s.auth={accessToken:token,verifiedUser:user,
      autoPushOnEdit:!!user&&user.id===previous.auth.verifiedUser?.id&&previous.auth.autoPushOnEdit===true};
    if(s.store)setProfile(s,token?metadata(s):null);
    cfg.tokenStorageVersion=1;
    if(user&&!oldId)plugin.settings.bangumiUserId=String(user.id);
    await plugin.saveSettings();
  }catch{
    if(committing){
      Object.assign(s,previous);
      if(oldVersion===undefined)delete cfg.tokenStorageVersion;
      else cfg.tokenStorageVersion=oldVersion;
      if(plugin.settings.bangumiUserId===String(user?.id))plugin.settings.bangumiUserId=oldId;
      try{
        if(s.store && JSON.stringify(s.store.load()??null)!==JSON.stringify(previous.profile??null))
          setProfile(s,previous.profile??null);
      }catch{s.failed=true;s.auth=empty()}
    }
    await erase(s.store,next);
    return failure;
  }finally{s.busy=s.committing=false}
  const removed=await erase(s.store,previous.key);
  return {ok:true,warning:removed?"":"已断开旧令牌，但清理本机密钥失败。请到 Bangumi 撤销旧令牌。"};
}
function dispose(plugin) {
  const state=local.get(plugin);
  if(state){state.auth=empty();state.legacy=null;state.cfg=null}
  local.delete(plugin);
}
module.exports={initialize,attach,payload,savePayload,persistPreferences,status,candidate,change,dispose,
  active:p=>local.has(p),legacy:p=>!!local.get(p)?.legacy};