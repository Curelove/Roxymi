"use strict";

const { createMobileReview } = require("./mobile-review");
const { prepareExport, transferScope, invalidateReceipt, MAX_BYTES } = require("./mobile-sync");
const { renderPhonePage } = require("./mobile-page");

function summarizeScope(scope) {
  return (scope.watchingOnly ? "只带在看" : "全部番剧") + " · " + (scope.includeScores ? "进度和评分" : "仅进度");
}

function agentInstructions(channel, batch, options) {
  const id = /^[0-9a-f]{32}$/.test(batch) ? batch.slice(0,8) : "";
  const route = channel === "auto" ?
    "请先帮我选传递方式。如果还没导出，且两端能在可信家庭网络互访，可先教我自己点「设置扫码直连」，电脑可用网线。已有文件则优先用已配对的互传工具。手机用流量、电脑在校园网或 VPN 隔离两端时，用已有的私人云盘或 USB 传文件。先告诉我建议，等我确认。不要替我开启服务、开放端口或创建公开链接。" :
    channel === "cloud" ?
    "我选择个人云盘。请用我已登录且明确指定的私人同步文件夹，只在我确认后复制本次文件。不要生成分享链接、公开文件或更改共享权限。" :
    "我选择同一网络。请用我已配对的设备互传工具，在我确认接收设备后点对点传送。没有配对时请告诉我两端分别点哪里，不要开服务器、开放端口或更改防火墙。";
  return [
    "请在本机协助我用洛琪米传递手机番单。手机无需安装 Obsidian，全程不依赖代理，不改网络设置。",
    route,
    "本轮范围为「" + summarizeScope(transferScope(options)) + "」，不扩大范围。",
    "确需登录时请提醒我在自己的设备上完成，不要索取密码、验证码或访问令牌。",
    id ? "本次只处理 Roxymi-" + id + ".html 和手机回传的 Roxymi-" + id + "-changes.json。" :
      "请引导我在电脑的洛琪米设置里打开「手机互通」。如果选传文件，点「导出手机清单」，只处理我选中的 Roxymi-编号.html 和同编号的回传 JSON。",
    "先问我本次是发到手机还是从手机取回。若手机已有改动，收回前不要换新编号。只用我指定的文件和设备，重名请保留两份。不要查看、复述或上传文件内容，不访问资料库、设置、手札、视频或凭据，不安装工具，不调用外部 AI。",
    "用文件方式发到手机后请提醒我下载原文件，从文件管理器用浏览器打开。回传时只将变更文件存到我选的电脑目录，提醒我在「手机互通」点「选择变更文件」，由我预览后决定是否写入。不要代我导入、改笔记或同步 Bangumi。"
  ].join("\n");
}

function renderMobileSync(root, plugin) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  root.replaceChildren();
  const add = (to, tag, text="", cls="") => {
    const el = doc.createElement(tag);
    if (cls) el.className = cls;
    el.textContent = text;
    to.append(el);
    return el;
  };
  add(root, "style", `
  .modal.bm7-root:has(.rx-ms){background:var(--background-primary,#fbfaf7)!important}
  .rx-ms{font-size:var(--font-ui-medium,14px);line-height:1.55;color:var(--text-normal);overflow-wrap:anywhere}
  .rx-ms[hidden],.rx-ms [hidden]{display:none!important}
  .rx-ms h2,.rx-ms h3,.rx-ms p{margin:0 0 8px}
  .rx-ms h2{font-size:21px}.rx-ms h3{font-size:16px}
  .rx-ms p{color:var(--text-muted)}
  .rx-ms section{border-top:1px solid var(--background-modifier-border,#aaa6);margin-top:16px;padding-top:14px}
  .rx-ms .rx-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:9px 0}
  .rx-ms button,.rx-ms select{height:auto;white-space:normal;min-height:35px;padding:6px 11px;font-size:inherit;max-width:100%}
  .rx-ms textarea{display:block;box-sizing:border-box;width:100%;height:80px;margin:8px 0;resize:vertical}
  .rx-ms select{color:var(--text-normal);background-color:var(--background-primary);border:1px solid var(--background-modifier-border,#8794a550);border-radius:7px}
  .rx-ms .rx-range label{display:flex;align-items:center;gap:7px;max-width:100%;color:var(--text-muted)}
  .rx-ms .rx-range select{color:var(--text-normal);min-width:0}
  .rx-ms .rx-batch p{margin:0}
  .rx-ms .rx-batch button{min-height:29px;padding:3px 7px;font-size:.92em}
  .rx-ms .rx-live:empty{display:none}
  .rx-ms .rx-live{padding:5px 0;color:var(--text-accent,var(--text-normal));font-weight:500}
  .rx-ms .rx-issue{color:var(--text-error,#b14225)}
  .rx-ms .rx-pre{font-size:.92em}
  `);
  const body = add(root,"div","","rx-ms");
  add(body,"h2","手机互通");
  add(body,"p","手机用浏览器打开即可。文件和扫码共用下面的范围。");
  const range=add(body,"div","","rx-actions rx-range");
  const library=add(add(range,"label","作品"),"select");
  library.setAttribute("aria-label","作品范围");
  add(library,"option","全部番剧").value="all";
  add(library,"option","只带在看").value="watching";
  const records=add(add(range,"label","记录"),"select");
  records.setAttribute("aria-label","记录范围");
  add(records,"option","进度和评分").value="full";
  add(records,"option","仅进度").value="progress";
  const current=plugin.settings.mobileSyncReceipt;
  const initial=transferScope(current ? current.scope : plugin.settings.mobileSyncScope);
  library.value=initial.watchingOnly ? "watching" : "all";
  records.value=initial.includeScores ? "full" : "progress";
  const scope=()=>({watchingOnly:library.value==="watching",includeScores:records.value==="full"});
  const privacy=add(body,"p","","rx-pre");
  const updateScope=()=>{
    privacy.textContent="含番名、年份、常见题材、观看状态、集数和公开观看入口。" +
      (scope().includeScores ? "含个人评分，请只传给自己。" : "不含个人评分，回传也只能改进度。") +
      "不带影片、手札、账号或本地路径，不会自动上传。";
  };
  updateScope();
  const batch=add(body,"div","","rx-actions rx-batch");
  const identity=add(batch,"p","","rx-pre");
  const revoke=add(batch,"button","作废编号");
  const warning=add(body,"div");
  warning.hidden=true;
  const explain=add(warning,"p");
  const confirm=add(warning,"div","","rx-actions");
  const undo=add(confirm,"button","保留编号");
  const invalidate=add(confirm,"button","确认作废","mod-warning");
  const receiptStatus=add(body,"div","","rx-live");
  receiptStatus.setAttribute("role","status");
  let pending, replacing;
  const refreshIdentity=()=>{
    const receipt=plugin.settings.mobileSyncReceipt;
    batch.hidden=!receipt;
    identity.textContent=receipt ? "当前 " + receipt.batch.slice(0,8) + " · " + receipt.rows.length +
      " 部 · " + summarizeScope(transferScope(receipt.scope)) : "";
  };
  refreshIdentity();
  const send = add(body,"section");
  add(send,"h3","文件方式 · 把番单带到手机");
  const actions = add(send,"div","","rx-actions");
  const download = add(actions,"button","导出手机清单","mod-cta");
  const channel = add(actions,"select");
  channel.setAttribute("aria-label","传递方式");
  add(channel,"option","推荐 · 由 Agent 帮我选").value="auto";
  add(channel,"option","同一网络互传").value="lan";
  add(channel,"option","个人云盘传文件").value="cloud";
  const copy = add(actions,"button","复制给本地 Agent");
  const help = add(send,"p");
  const routeHelp = () => {
    help.textContent = (channel.value==="auto" ?
      "能在家里互访可直接扫码。电脑接校园网、手机用流量时，推荐用个人云盘或 USB 传文件。" :
      channel.value==="cloud" ?
      "请手动将 HTML 存入自己的私人云盘，在手机上下载原文件。不要公开分享。" :
      "两端在同一网络且能互访时，用已配对的工具发送 HTML。电脑可以接网线。") +
      " 请下载原文件，用手机浏览器打开。";
  };
  routeHelp();
  add(send,"p","文件模式可离线记进度。代理拦截局域网时也可传文件。在线观看和外站数据受地区及网络影响。","rx-pre");
  add(send,"p","新编号会让旧清单失效，请先收回改动。","rx-pre");
  const sendStatus = add(send,"div","","rx-live");
  sendStatus.setAttribute("role","status");
  const manual = add(send,"textarea");
  manual.hidden=true;
  manual.readOnly=true;
  manual.setAttribute("aria-label","给本地 Agent 的指令");
  channel.onchange=()=>{routeHelp();manual.hidden=true;sendStatus.textContent="";};
  copy.onclick=async()=>{
    const receipt=plugin.settings.mobileSyncReceipt;
    const text=agentInstructions(channel.value,receipt?.batch,receipt ? receipt.scope : scope());
    try {
      await win.navigator.clipboard.writeText(text);
      sendStatus.textContent="已复制传递步骤。把它粘贴给你自己的本地 Agent 即可，指令里没有番名和评分。";
      manual.hidden=true;
    } catch {
      manual.hidden=false;manual.value=text;manual.select();
      sendStatus.textContent="请按 Ctrl+C 复制下方指令。";
    }
  };
  const replace = add(send,"div","","rx-actions");
  replace.hidden=true;
  const yes = add(replace,"button","确认换新编号并导出","mod-warning");
  const no = add(replace,"button","保留现有编号");
  no.onclick=()=>{ replace.hidden=true;sendStatus.textContent="已保留原编号。"; };

  const receive = add(body,"section");
  add(receive,"h3","收回进度和评分");
  add(receive,"p","手机上点「发回电脑」即可预览。用文件时点「导出变更」或「复制文字」。预览里可分别选择进度和评分，最后由你确认。");
  const picker = add(receive,"input");
  picker.type="file"; picker.accept=".json,application/json";picker.hidden=true;
  const controls=add(receive,"div","","rx-actions");
  const pick=add(controls,"button","选择变更文件");
  const paste=add(controls,"button","粘贴回传文字");
  const textBox=add(receive,"textarea");
  textBox.hidden=true;textBox.maxLength=MAX_BYTES;textBox.placeholder="在这里粘贴手机复制的整段文字";
  const inspect=add(receive,"button","预览文字变更");
  inspect.hidden=true;
  const feedback=add(receive,"div","","rx-live");
  feedback.setAttribute("role","status");
  let running=false;
  const run=async(status,callback)=>{
    if(running) return;
    running=true;
    // Do not reset disabled buttons or the selected radio on a redraw.
    const current=status.closest(".rx-ms");
    current.inert=true;
    status.classList.remove("rx-issue");
    try { await callback(); }
    catch (err) { status.textContent=err.message || "处理失败，请重试。";status.classList.add("rx-issue"); }
    finally { current.inert=false;running=false; }
  };
  const review = createMobileReview(root,{ body,add,plugin,run });
  const reset=()=>{
    review.reset();
    replace.hidden=warning.hidden=manual.hidden=true;
    receiptStatus.textContent=sendStatus.textContent="";
    pending=replacing=null;
    manual.value="";
    feedback.textContent="";
    inspect.hidden=textBox.hidden=true;
    textBox.value="";
  };
  const preview=async text=>{
    feedback.textContent="正在核对这份变更…";
    await review.preview(text);
    feedback.textContent="";
    replace.hidden=true;
  };
  library.onchange=records.onchange=()=>{
    updateScope();
    replace.hidden=manual.hidden=true;
    sendStatus.textContent="";
    receiptStatus.textContent=plugin.settings.mobileSyncReceipt ?
      "范围将在生成下一份清单时生效。现有清单保持不变。" : "";
  };
  revoke.onclick=()=>{
    pending=plugin.settings.mobileSyncReceipt;
    refreshIdentity();
    if(!pending)return;
    receiptStatus.textContent="";
    explain.textContent="作废 " + pending.batch.slice(0,8) + " 后，电脑不再接受它的回传。手机上的副本仍在，已写入的记录不变。";
    warning.hidden=false;
    replace.hidden=true;
  };
  undo.onclick=()=>{pending=null;warning.hidden=true;};
  invalidate.onclick=()=>run(receiptStatus,async()=>{
    warning.hidden=true;
    try {
      await invalidateReceipt(plugin,pending);
      reset();
      receiptStatus.textContent="编号已作废。若手机上仍有清单，请自行保管或删除。";
    } finally {refreshIdentity();}
  });
  const doExport=()=>run(sendStatus,async()=>{
    replace.hidden=true;manual.hidden=true;
    sendStatus.textContent="正在整理手机清单…";
    const {page,skipped}=await prepareExport(plugin,win.crypto,scope(),replacing).finally(refreshIdentity);
    reset();
    const link=add(send,"a");
    link.href=win.URL.createObjectURL(new win.Blob([renderPhonePage(page)],{type:"text/html;charset=utf-8"}));
    link.download="Roxymi-"+page.batch.slice(0,8)+".html";
    link.click();link.remove();
    win.setTimeout(()=>win.URL.revokeObjectURL(link.href),60000);
    sendStatus.textContent="请保存 "+link.download+"，只传这一份文件。"+
      (skipped ? "有 "+skipped+" 部存在重复路径、异常番名或数值，已跳过。" : "");
  });
  download.onclick=()=>{
    replacing=plugin.settings.mobileSyncReceipt;
    warning.hidden=true;
    if (!replacing) return doExport();
    replace.hidden=false;
    sendStatus.textContent="将导出「"+summarizeScope(scope())+"」。更换编号后，旧清单的变更将无法导入。";
  };
  yes.onclick=doExport;
  pick.onclick=()=>{picker.value="";picker.click();};
  picker.onchange=()=>{
    const file=picker.files?.[0];if (!file) return;
    inspect.hidden=textBox.hidden=true;textBox.value="";
    return run(feedback,async()=>{
      if(file.size>MAX_BYTES) throw Error("变更文件不能超过 2 MB。");
      await preview(await file.text());
    });
  };
  paste.onclick=()=>{
    feedback.textContent="";inspect.hidden=textBox.hidden=!textBox.hidden;
    if(!textBox.hidden)textBox.focus();
  };
  textBox.oninput=()=>{feedback.textContent="";};
  textBox.setAttribute("aria-label","手机回传文字");
  inspect.onclick=()=>run(feedback,()=>preview(textBox.value));
  const share = require("./mobile-episode-share");
  if (share.canShareEpisodes()) {
    require("./mobile-link").attachPhone(root,{body,add,plugin,send,receive,range,scope,warning,revoke,preview,reset,feedback,refreshIdentity,download,replace,run});
    const extra = add(body,"section");
    add(extra,"h3","仅在需要时传影片");
    add(extra,"p","另选一集临时传到手机。影片不会放进上面的番单。");
    const clip=add(extra,"button","临时传一集");
    clip.onclick=e=>share.openMobileEpisodeShare({plugin,anchor:e.currentTarget});
  }
}
module.exports = { renderMobileSync, agentInstructions };
