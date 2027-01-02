"use strict";

// One read-only video descriptor per share. No URL, path or grant is persisted.
const formats = {
  mp4:"video/mp4", m4v:"video/mp4", mov:"video/quicktime", mkv:"video/x-matroska",
  webm:"video/webm", avi:"video/x-msvideo", flv:"video/x-flv", wmv:"video/x-ms-wmv", ts:"video/mp2t"
};
const TTL = 15 * 60 * 1000;
const platform = () => require("./platform-env.js");
function modules() {
  const {tryRequireNode} = platform();
  return Object.fromEntries(["fs","path","crypto","os","http","buffer","stream"].map(k=>[k,tryRequireNode(k)]));
}
function canShareEpisodes() {
  try { return Object.values(modules()).every(Boolean); } catch { return false; }
}
function ipv4(text) {
  const parts = String(text).split(".");
  if (parts.length !== 4 || parts.some(p=>!/^(0|[1-9]\d{0,2})$/.test(p) || Number(p)>255)) return -1;
  return parts.reduce((n,p)=>n*256+Number(p),0);
}
function privateAddress(address) {
  return ipv4(address)>=0 && /^(10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address);
}
function interfaces(os) {
  const rows = [];
  for (const [name,list] of Object.entries(os.networkInterfaces())) {
    if (/loopback|virtual|vmware|vethernet|vbox|docker|wsl|vpn|tun|tap|tailscale|zerotier|wireguard|clash|mihomo|虚拟|隧道/i.test(name)) continue;
    for (const row of list || []) {
      if (row.internal || !privateAddress(row.address)) continue;
      const mask = ipv4(row.netmask);
      if (mask<0 || !/^1{8,30}0+$/.test(mask.toString(2))) continue;
      rows.push({name, address:row.address, netmask:row.netmask});
    }
  }
  return rows;
}
function sameLan(adapter, peer) {
  const {address,netmask} = adapter, mask = ipv4(netmask);
  if (!privateAddress(address) || !privateAddress(peer) || mask<0 || !/^1{8,30}0+$/.test(mask.toString(2))) return false;
  const n = ipv4(peer);
  return peer!==address && (n & mask)===(ipv4(address)&mask) && (n & ~mask)!==0 && (n & ~mask)!==~mask;
}
function rangeOf(input,size) {
  if (input==null) return [0,size-1];
  const m=/^bytes=(\d*)-(\d*)$/i.exec(input);
  if (!m || !(m[1]||m[2])) return null;
  let start=Number(m[1]), end=m[2]?Number(m[2]):size-1;
  if (![start,end].every(Number.isSafeInteger)) return null;
  if (!m[1]) {start=Math.max(0,size-end);end=size-1;}
  return start>=size || end<start ? null : [start,Math.min(end,size-1)];
}
function matchesContainer(ext,b) {
  if (["mp4","mov","m4v"].includes(ext)) return /^(ftyp|moov|mdat|wide)$/.test(b.toString("latin1",4,8));
  if (["webm","mkv"].includes(ext)) return b.readUInt32BE(0)===0x1a45dfa3;
  if (ext==="avi") return b.toString("latin1",0,4)==="RIFF" && b.toString("latin1",8,12)==="AVI ";
  if (ext==="wmv") return b.readUInt32BE(0)===0x3026b275;
  if (ext==="flv") return b.toString("latin1",0,3)==="FLV";
  return ext==="ts" && b[0]===71 && b[188]===71 && b[376]===71;
}
async function selectEpisode(raw,{path,fs,buffer}) {
  const ext=typeof raw==="string" ? path.extname(raw).slice(1).toLowerCase() : "";
  if (!Object.hasOwn(formats,ext) || !path.isAbsolute(raw) || /^[\\/]{2}/.test(raw) ||
      /[:\x00-\x1f\x7f]/.test(raw.replace(/^[a-z]:[\\/]/i,"")) || /[\\/]([.]{1,2})[\\/]/.test(raw))
    throw Error("请从电脑中选择一个本地视频文件。");
  // Refuse network paths, symlink jumps and directories before opening a handle.
  const stat=await fs.promises.lstat(raw);
  if (!stat.isFile() || !Number.isSafeInteger(stat.size) || stat.size<12 ||
      path.relative(path.normalize(raw),await fs.promises.realpath(raw))!=="")
    throw Error("请选择完整的本地视频原件。");
  const handle=await fs.promises.open(raw,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const meta=await handle.stat();
    const bytes=buffer.Buffer.alloc(377);
    const {bytesRead}=await handle.read(bytes,0,bytes.length,0);
    if (!meta.isFile() || meta.ino!==stat.ino || meta.dev!==stat.dev || meta.size!==stat.size ||
        bytesRead<12 || !matchesContainer(ext,bytes))
      throw Error("无法识别视频格式。");
    return {handle,meta,ext,name:path.basename(raw)};
  } catch (e) { await handle.close();throw e; }
}
// The plugin and the single-episode dialog share only the transport. Each
// instance has its own token, lifetime and first-client lock. A phone page may
// opt into same-origin JSON POSTs, but there is never a directory or wildcard.
async function startLanService(adapter,{confirmed=false,localOnly=false,ttl=TTL,allowPost=false,handle,onStop}={}) {
  if (confirmed!==true || !Number.isFinite(ttl) || ttl<=0 || ttl>TTL || typeof handle!=="function")
    throw Error("请先确认本次连接与有效时间。");
  const {http,os,crypto}=modules();
  const lan=localOnly ? {address:"127.0.0.1"} : interfaces(os).find(a=>
    a.address===adapter?.address && a.name===adapter.name && a.netmask===adapter.netmask);
  if (!lan) throw Error("电脑的网络已变更，请重新选择。");
  const route="/"+crypto.randomBytes(32).toString("base64url");
  let expiresAt=0,authority="",peer="",closed=false,timer,active=0;
  const sockets=new Set();
  const server=http.createServer({maxHeaderSize:8192},(req,res)=>{
    const remote=req.socket.remoteAddress,headers=req.headers,origin="http://"+authority;
    res.setHeader("Cache-Control","private, no-store");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'");
    res.setHeader("Connection","close");
    const reject=status=>{res.statusCode=status;res.end();};
    if (closed || Date.now()>=expiresAt || headers.host!==authority || req.url!==route ||
        (peer && remote!==peer) || !(localOnly ? remote==="127.0.0.1" : sameLan(lan,remote)) ||
        Object.keys(headers).some(h=>/^(?:forwarded|via|x-forwarded-.*|x-real-ip)$/.test(h)) ||
        (headers.origin && headers.origin!==origin) ||
        (headers.referer && headers.referer!==origin+route) ||
        headers["sec-fetch-site"]==="cross-site") return reject(404);
    if (req.method==="POST" && allowPost===true) {
      if (!peer || headers.origin!==origin || !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(headers["content-type"]||""))
        return reject(403);
      if (!/^\d+$/.test(headers["content-length"]||"") || Number(headers["content-length"])>2*1024*1024 ||
          headers["content-encoding"] || headers["transfer-encoding"]) return reject(413);
    } else if (req.method!=="GET" && req.method!=="HEAD") return reject(405);
    if (active>=4) return reject(429);
    if (req.method==="GET") peer=remote;
    active++;
    res.once("close",()=>{active--;});
    try {
      Promise.resolve(handle(req,res,{stop,reject,expiresAt})).catch(()=>res.destroy());
    } catch {res.destroy();}
  });
  server.maxConnections=10;
  server.headersTimeout=8000;
  server.requestTimeout=15000;
  server.setTimeout(30000,socket=>socket.destroy());
  server.on("connection",socket=>{
    if (closed) {socket.destroy();return;}
    sockets.add(socket);socket.once("close",()=>sockets.delete(socket));
  });
  function stop() {
    if (closed) return;
    closed=true;clearTimeout(timer);
    server.close();
    for (const s of sockets) s.destroy();
    try { Promise.resolve(onStop?.()).catch(()=>{}); } catch {}
  }
  await new Promise((resolve,reject)=>{
    server.once("error",reject);
    server.listen({host:lan.address,port:0,exclusive:true},()=>{
      server.removeListener("error",reject);
      server.on("error",stop);
      authority=lan.address+":"+server.address().port;
      expiresAt=Date.now()+ttl;
      timer=setTimeout(stop,ttl);timer.unref?.();
      resolve();
    });
  });
  return {url:"http://"+authority+route,expiresAt,stop,get closed(){return closed},get connected(){return Boolean(peer)}};
}
async function startEpisodeShare(file,adapter,{confirmed=false,localOnly=false,ttl=TTL}={}) {
  const {buffer,stream}=modules(),{handle,meta,ext}=file;
  const {size}=meta;
  let closed=false;
  async function* chunks(start,end) {
    // Independent offsets support simultaneous ranges without reopening a path.
    while (!closed && start<=end) {
      const b=buffer.Buffer.allocUnsafe(Math.min(128*1024,end-start+1));
      const {bytesRead}=await handle.read(b,0,b.length,start);
      if (!bytesRead) throw Error("视频已变更");
      start+=bytesRead;
      yield b.subarray(0,bytesRead);
    }
  }
  return startLanService(adapter,{
    confirmed,localOnly,ttl,
    onStop(){closed=true;return handle.close();},
    async handle(req,res,{stop,reject}){
      const range=rangeOf(req.headers.range,size);
      res.setHeader("Accept-Ranges","bytes");
      if (!range) {res.setHeader("Content-Range","bytes */"+size);return reject(416);}
      const [start,end]=range,now=await handle.stat();
      if (closed || res.destroyed) return;
      if (meta.size!==now.size || meta.mtimeMs!==now.mtimeMs) {reject(409);stop();return;}
      res.setHeader("Content-Type",formats[ext]);
      res.setHeader("Content-Disposition",'attachment; filename="episode.'+ext+'"');
      res.setHeader("Content-Length",end-start+1);
      if (req.headers.range!=null) {
        res.statusCode=206;
        res.setHeader("Content-Range","bytes "+start+"-"+end+"/"+size);
      }
      if (req.method==="HEAD") {res.end();return;}
      stream.pipeline(stream.Readable.from(chunks(start,end),{objectMode:false}),res,()=>{});
    }
  });
}
// QR Model 2, byte mode, mask 0. Both versions use one error-correction block.
// Keep the existing 4-L limit for private LAN links. A public plan URL needs 5-L.
function qrCells(url, version=4) {
  if (version !== 4 && version !== 5) throw Error("二维码尺寸不可用");
  const [n, capacity, parityCount] = version === 5 ? [37,108,26] : [33,80,20];
  if (url.length>capacity-2 || /[^\x20-\x7e]/.test(url)) throw Error("链接过长");
  const code=[0x40|(url.length>>4), (url.length&15)<<4];
  for (let i=0;i<url.length;i++) {
    const v=url.charCodeAt(i);
    code[code.length-1]|=v>>4;
    code.push((v&15)<<4);
  }
  for (let i=0;code.length<capacity;i++) code.push(i%2?17:236);
  function mul(x,y) {
    let value=0;
    while(y){if(y&1)value^=x;x=(x<<1)^((x&128)?285:0);y>>=1;}
    return value;
  }
  const poly=[1];
  for (let root=1;poly.length<=parityCount;root=mul(root,2)) {
    poly.push(0);
    for (let i=poly.length-1;i>0;i--) poly[i]^=mul(poly[i-1],root);
  }
  const parity=Array(parityCount).fill(0);
  for (const byte of code) {
    const lead=parity.shift()^byte;
    parity.push(0);
    for (let i=0;i<parityCount;i++) parity[i]^=mul(poly[i+1],lead);
  }
  code.push(...parity);
  const cells=Array.from({length:n},()=>Array(n).fill(null));
  for(let i=0;i<n;i++)cells[6][i]=cells[i][6]=!(i%2);
  for (const [cx,cy,r] of [[3,3,4],[n-4,3,4],[3,n-4,4],[n-7,n-7,2]]) {
    for (let y=-r;y<=r;y++) for(let x=-r;x<=r;x++){
      if (cx+x<0||cy+y<0||cx+x>=n||cy+y>=n) continue;
      const d=Math.max(Math.abs(x),Math.abs(y));
      cells[cy+y][cx+x]=r===2?d!==1:d!==4&&d!==2;
    }
  }
  for (let i=0;i<15;i++) {
    const bit=Boolean((0x77c4>>i)&1);
    if (i<8) cells[i<6?i:i+1][8]=cells[8][n-1-i]=bit;
    else cells[8][i===8?7:14-i]=cells[n-15+i][8]=bit;
  }
  cells[n-8][8]=true;
  let k=0,up=true;
  for (let right=n-1;right>0;right-=2) {
    if (right===6)right--;
    for(let i=0;i<n;i++) {
      const y=up?n-1-i:i;
      for(let x=right;x>=right-1;x--){
        if(cells[y][x]!==null)continue;
        cells[y][x]=Boolean(((code[k>>3]>>(7-k%8))&1)^((x+y)%2===0));
        k++;
      }
    }
    up=!up;
  }
  return cells;
}
function drawCode(canvas,url) {
  const cells=qrCells(url,url.length>78?5:4);
  const side=(cells.length+8)*6;
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="white";ctx.fillRect(0,0,side,side);
  ctx.fillStyle="#141822";
  cells.forEach((row,y)=>row.forEach((on,x)=>{if(on)ctx.fillRect((x+4)*6,(y+4)*6,6,6);}));
}

const registered=new WeakSet();
let opened=null;
function openMobileEpisodeShare({plugin,filePath="",anchor,title=""}) {
  if (!canShareEpisodes()) return false;
  const {Modal}=require("obsidian");
  const env=platform(), deps=modules();
  if (opened) {opened.modalEl.focus?.();return opened;}
  const modal=new Modal(plugin.app);
  if (plugin.register && !registered.has(plugin)) {
    plugin.register(()=>{if(opened?.app===plugin.app)opened.close();registered.delete(plugin);});
    registered.add(plugin);
  }
  opened=modal;
  const doc=anchor?.ownerDocument || modal.contentEl.ownerDocument;
  const win=doc.defaultView;
  let file=null,session=null,ticker,busy=false,disposed=false;
  const add=(parent,tag,text)=>{
    const el=parent.ownerDocument.createElement(tag);
    if(text!=null)el.textContent=text;
    parent.appendChild(el);
    return el;
  };
  const stop=()=>{
    clearInterval(ticker);
    if(session)session.stop();else file?.handle.close().catch(()=>{});
    file=session=null;
  };
  modal.onClose=()=>{
    disposed=true;stop();opened=null;
    win.removeEventListener("pagehide",close);
    modal.contentEl.replaceChildren();
    if(anchor?.isConnected)anchor.focus?.({preventScroll:true});
  };
  function close(){modal.close();}
  modal.onOpen=()=>{
    if(modal.containerEl.ownerDocument!==doc)doc.body.appendChild(modal.containerEl);
    modal.setTitle("临时传一集");
    modal.modalEl.style.width="min(440px, calc(100vw - 32px))";
    const content=modal.contentEl;
    content.classList.add("rx-episode-share");
    add(content,"style",[
      ".rx-episode-share{display:grid;gap:12px;overflow-wrap:anywhere;line-height:1.6;font-size:14px}",
      ".rx-episode-share .rx-file{font-weight:600}",
      ".rx-episode-share .rx-note{font-size:13px;color:var(--text-muted,inherit)}",
      ".rx-episode-share [hidden]{display:none!important}",
      ".rx-episode-share select{box-sizing:border-box;width:100%;max-width:100%;min-width:0}",
      ".rx-episode-share .rx-actions{display:flex;flex-wrap:wrap;gap:8px}",
      ".rx-episode-share button{height:auto!important;min-height:34px;padding:7px 12px;white-space:normal}",
      ".rx-episode-share canvas{display:block;max-width:100%;height:auto;margin:auto;image-rendering:pixelated}"
    ].join("\n"));
    const fileLabel=add(content,"div",title||"选择一集电脑里的视频");
    fileLabel.className="rx-file";
    const note=add(content,"div","手机和电脑需连同一可信网络。下载使用未加密的 HTTP，拿到二维码的同网段设备可能抢先下载。请避开公共网络，不要转发二维码。");
    note.className="rx-note";
    const line=add(content,"label","电脑连接的网络");
    const select=add(line,"select");
    const canvas=add(content,"canvas");
    canvas.hidden=true;canvas.setAttribute("aria-label","单集下载二维码");
    const msg=add(content,"div");
    msg.setAttribute("role","status");
    const hint=add(content,"div");
    hint.className="rx-note";
    const actions=add(content,"div");
    actions.className="rx-actions";
    const button=(label,fn)=>{
      const btn=add(actions,"button",label);
      btn.type="button";btn.addEventListener("click",fn);return btn;
    };
    const start=button("确认开启 15 分钟",async event=>{
      if (!event.isTrusted) return;
      if (!file || busy || session || disposed || !select.value)return;
      const a=adapters[Number(select.value)];
      busy=true;controls();msg.textContent="正在建立临时连接…";
      try {
        const active=await startEpisodeShare(file,a,{confirmed:true});
        if(disposed){active.stop();return;}
        session=active;
        drawCode(canvas,session.url);
        canvas.hidden=false;
        let seen=false;
        const tick=()=>{
          if (!session)return;
          const left=Math.ceil((session.expiresAt-Date.now())/1000);
          if (session.closed || left<=0) {finish("临时连接已结束。");return;}
          if(!seen && session.connected) {
            seen=true;
            msg.textContent="已锁定首台下载设备。请等手机完成下载后再关闭。";
          }
          hint.textContent="还剩 "+Math.floor(left/60)+" 分 "+left%60+" 秒。关闭此窗口或到期会中断下载。";
        };
        msg.textContent="用手机相机扫码，在浏览器中下载。请让手机代理绕过局域网。";
        ticker=setInterval(tick,1000);tick();
      } catch {
        if (!disposed)finish("无法开启下载。请检查网络或改用文件管理器传送。");
      } finally {busy=false;controls();}
    });
    start.className="mod-cta";
    const end=button("停止传输",()=>finish("已停止传输。"));
    const pick=button("选择视频",()=>choose(""));
    const show=button("在文件夹中显示",()=>{
      if(filePath && !env.revealItemInFolderCrossPlatform(filePath))msg.textContent="未能定位文件，请重新选择视频。";
    });
    let adapters=[];
    function controls(){
      start.hidden=Boolean(session)||!file||!adapters.length;
      start.disabled=busy||!select.value;
      line.hidden=Boolean(session)||!file||!adapters.length;
      end.hidden=!session;
      pick.hidden=Boolean(session);pick.disabled=select.disabled=busy;
      show.hidden=!file||Boolean(session);
      pick.textContent=file?"换一集":"选择视频";
    }
    function finish(text){
      stop();canvas.hidden=true;canvas.width=1;
      msg.textContent=text;
      hint.textContent="可重新选择一集开启下载。";
      controls();
    }
    async function choose(path){
      if(busy||session||disposed)return;
      busy=true;controls();msg.textContent="正在选择视频…";hint.textContent="";
      try{
        if(!path){
          const files=await env.pickNativeFilesOnDesktop({title:"选择传到手机的一集",multi:false,extensions:Object.keys(formats)});
          if(disposed)return;
          if(files.length!==1){msg.textContent=file?"未更换视频。":"尚未选择视频。";return;}
          path=files[0];
        }
        stop();
        const next=await selectEpisode(path,deps);
        if(disposed){await next.handle.close();return;}
        file=next;filePath=path;
        fileLabel.textContent=file.name+" · "+(file.meta.size/1048576).toFixed(1)+" MB";
        adapters=interfaces(deps.os);
        select.replaceChildren();
        add(select,"option","请选择家庭网络").value="";
        adapters.forEach((a,i)=>{add(select,"option",a.name+" · "+a.address).value=String(i);});
        if(adapters.length===1)select.value="0";
        msg.textContent=adapters.length?"确认后仅提供这一集，限首台下载设备。":"未找到可用的私网连接。";
        hint.textContent="无法扫码时，可在文件夹中选中视频，用系统分享功能或 USB 传到手机。";
      }catch{
        stop();
        fileLabel.textContent="请选择电脑里的单个视频";
        msg.textContent="无法读取该视频。请检查文件是否完整并重新选择。";
      }finally{busy=false;controls();}
    }
    select.addEventListener("change",controls);
    win.addEventListener("pagehide",close,{once:true});
    controls();choose(filePath);
  };
  modal.open();
  return modal;
}
module.exports={canShareEpisodes,openMobileEpisodeShare,selectEpisode,startEpisodeShare,interfaces,sameLan,rangeOf,qrCells,drawCode,startLanService};
