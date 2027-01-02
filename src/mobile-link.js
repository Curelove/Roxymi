"use strict";
const { parseChanges, prepareExport, MAX_BYTES } = require("./mobile-sync");
const { renderPhonePage } = require("./mobile-page");
const { drawCode, interfaces, startLanService } = require("./mobile-episode-share");

const active = new WeakMap();

// The LAN listener can offer one snapshot and accept one well-formed draft.
// A browser cannot invoke note writes or dispatch arbitrary plugin actions.
async function openSession(adapter, snapshot, {confirmed,localOnly=false,ttl=900000,accept,isCurrent,onStop}) {
  if (!snapshot?.receipt || !snapshot.page || snapshot.page.batch!==snapshot.receipt.batch ||
      typeof accept!=="function" || typeof isCurrent!=="function") throw Error("没有有效的手机清单。");
  let accepted=false, receiving=false;
  const crypto=require("./platform-env").tryRequireNode("crypto");
  const nonce=crypto.randomBytes(16).toString("hex");
  const html=renderPhonePage(snapshot.page,nonce);
  const handle=(req,res)=>{
    const end=(code,body="")=>{res.statusCode=code;res.end(body);};
    if(accepted || !isCurrent())return end(410);
    if(req.method==="GET" || req.method==="HEAD"){
      res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
      res.setHeader("Content-Type","text/html; charset=utf-8");
      return end(200,req.method==="GET" ? html : "");
    }
    if(req.method!=="POST" || receiving) return end(409);
    const size=Number(req.headers["content-length"]);
    if(!Number.isSafeInteger(size)||size<1||size>MAX_BYTES||req.headers["content-encoding"])return end(413);
    let text="";
    receiving=true;
    req.setEncoding("utf8");
    req.once("close",()=>{receiving=false;});
    req.on("data",s=>{text+=s;});
    req.once("end",()=>{
      if (res.destroyed || !req.complete || accepted || !isCurrent())return end(410);
      try {
        const changes=parseChanges(text,snapshot.receipt);
        if(!changes.length) return end(400);
        // Dispatch a preview only. Freeze this session before yielding to the UI.
        accepted=true;
        const preview=accept(text);
        Promise.resolve(preview).catch(()=>{});
      } catch { accepted=false;return end(400); }
      res.setHeader("Content-Type","application/json");
      res.once("finish",()=>setTimeout(()=>session.stop(),500));
      end(202,JSON.stringify({received:true}));
    });
  };
  const session=await startLanService(adapter,{confirmed,localOnly,ttl,allowPost:true,handle,onStop});
  return session;
}

function attachPhone(root, {body,add,plugin,send,receive,range,scope,warning,revoke,preview,reset,feedback,refreshIdentity,download,replace,run}) {
  let rows;
  try {rows=interfaces(require("./platform-env").tryRequireNode("os"));} catch {return;}
  if(!rows.length)return;
  const win=root.ownerDocument.defaultView;
  const wrap=add(body,"section");body.insertBefore(wrap,send);
  add(wrap,"h3","在家推荐 · 手机扫码");
  add(wrap,"p","两端在可信家庭网络里能互访即可，电脑可以接网线。扫码后在手机点「发回电脑」，在这里核对后写入。");
  const launch=add(wrap,"button","设置扫码直连","mod-cta");
  const panel=add(wrap,"div");panel.hidden=true;
  const note=add(panel,"p","","rx-pre");
  const actions=add(panel,"div","","rx-actions");
  const pick=add(actions,"select");
  pick.setAttribute("aria-label","直连网络");
  rows.forEach((a,i)=>{add(pick,"option",a.name+" · "+a.address).value=String(i);});
  const go=add(actions,"button","确认开启 15 分钟","mod-cta");
  const stop=add(actions,"button","取消");
  const code=add(panel,"canvas");code.hidden=true;
  code.style.cssText="display:block;max-width:100%;height:auto;margin:auto;image-rendering:pixelated";
  code.setAttribute("aria-label","番单直连二维码");
  const msg=add(wrap,"div","","rx-live");msg.setAttribute("role","status");
  let expected;
  let server=null, timer=null, observer=null, busy=false, disposed=false, arrived=false;
  const cleanup=()=>{
    const s=server;server=null;
    if (active.get(plugin)===cancel) active.delete(plugin);
    win.clearInterval(timer);observer?.disconnect();
    win.removeEventListener("pagehide",cancel);
    code.width=1;code.hidden=true;panel.hidden=true;
    go.hidden=pick.hidden=launch.hidden=false;
    receive.inert=range.inert=false;
    revoke.disabled=false;
    s?.stop();
  };
  function cancel(){
    disposed=true;
    cleanup();
    msg.textContent=arrived ? "已收到手机改动，直连已停止。" : "直连已关闭。仍可导出变更文件回传。";
  }
  launch.onclick=()=>{
    expected=plugin.settings.mobileSyncReceipt;
    warning.hidden=true;
    note.textContent="仅供家庭网络使用。连接使用明文 HTTP，同网中拿到二维码的设备可先读番单。扫码后锁定首台设备，回传一次或关闭窗口后停止。"+
      (plugin.settings.mobileSyncReceipt ? "开启会替换已有编号，请先收回旧页面的改动。" : "");
    launch.hidden=true;panel.hidden=false;msg.textContent="";stop.textContent="取消";
  };
  stop.onclick=cancel;
  go.onclick=async e=>{
    if(!e.isTrusted||busy||server)return;
    if(active.has(plugin)){msg.textContent="另一个窗口正在直连，请先停止该连接。";return;}
    disposed=false;arrived=false;busy=true;
    active.set(plugin,cancel);
    observer=new win.MutationObserver(()=>{if(!root.isConnected||!wrap.isConnected)cancel();});
    observer.observe(root.ownerDocument.body,{childList:true,subtree:true});
    win.addEventListener("pagehide",cancel,{once:true});
    const previous=plugin.settings.mobileSyncReceipt;
    const priorScope=plugin.settings.mobileSyncScope;
    if(previous!==expected) {
      cleanup();busy=false;
      refreshIdentity();
      msg.textContent="编号已变化，请重新核对后开启。";
      return;
    }
    let issued=null;
    await run(msg,async()=>{
      replace.hidden=true;
      const snapshot=await prepareExport(plugin,win.crypto,scope(),expected);
      issued=snapshot.receipt;
      refreshIdentity();
      const current=()=>!disposed && root.isConnected && wrap.isConnected && !plugin.unloaded &&
        plugin.settings.mobileSyncReceipt===snapshot.receipt;
      if(!current())return cancel();
      const session=await openSession(rows[Number(pick.value)],snapshot,{
        confirmed:true,isCurrent:current,
        accept:text=>{
          arrived=true;
          return run(feedback,()=>preview(text));
        },
        onStop:()=>{if(server)cancel();}
      });
      if(!current()){session.stop();cancel();return;}
      try { drawCode(code,session.url); } catch (error) { session.stop();throw error; }
      server=session;
      reset();
      receive.inert=range.inert=true;
      revoke.disabled=true;
      code.hidden=false;
      go.hidden=pick.hidden=true;stop.textContent="停止直连";
      note.textContent="用手机相机扫码并在浏览器打开。请保持本窗口打开，连接失败可改用下方文件方式。";
      const tick=()=>{
        if(!current()||!server||server.closed)return cancel();
        const remain=Math.ceil((server.expiresAt-Date.now())/1000);
        msg.textContent=(server.connected?"手机已连接":"等待扫码")+" · "+Math.max(0,Math.floor(remain/60))+" 分 "+Math.max(0,remain%60)+" 秒";
      };
      timer=win.setInterval(tick,1000);tick();
    });
    busy=false;
    // The modal may close between preparing the new receipt and rendering
    // the code. Restore the previous batch if the new one was never offered.
    if(!server && (active.get(plugin)===cancel || issued && plugin.settings.mobileSyncReceipt===issued)){
      cleanup();
      if(issued && plugin.settings.mobileSyncReceipt===issued){
        if(previous)plugin.settings.mobileSyncReceipt=previous;
        else plugin.settings.mobileSyncReceipt=null;
        plugin.settings.mobileSyncScope=priorScope;
        refreshIdentity();
        try {await plugin.saveSettings();} catch {
          msg.textContent="未能恢复旧编号。请先保留手机文件，在电脑上核对批次。";return;
        }
      }
      if(!disposed && (issued || !msg.textContent))msg.textContent="无法建立直连。请检查电脑网络或使用下方文件方式。";
    }
  };
  const exportOffline=download.onclick;
  download.onclick=e=>{
    if(server) {msg.textContent="请先停止直连，再导出新清单。";return;}
    return exportOffline(e);
  };
}
module.exports={attachPhone,openSession};
