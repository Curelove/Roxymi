"use strict";
// Declarative only. A pack cannot request URLs, file access or script execution.
const slots=["guide","pout","lecture","alert","fluster","helpless","cheer","overpoke","plushie"];
const limit=3*1024*1024;
function parsePack(text){
 function check(ok,why="角色包格式不正确"){if(!ok)throw new Error(why)}
 const dict=(obj,keys)=>obj&&typeof obj==="object"&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k));
 check(typeof text==="string"&&text.length<=limit,"角色包不能超过 3 MB");
 const p=JSON.parse(text);
 check(dict(p,["format","name","portraits","dialogues"])&&p.format==="roxymi.mascot/1","请选择第一版洛琪米角色包");
 const plain=(v,n)=>typeof v==="string"&&v.trim()&&v.length<=n&&!/[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(v);
 check(plain(p.name,30),"名称须为 1 至 30 个普通字符");
 check(dict(p.portraits,slots)&&p.portraits.guide,"角色包缺少常态图，或含有不支持的槽位");
 const lines=p.dialogues===undefined?{}:p.dialogues;
 check(dict(lines,slots));
 for(const v of Object.values(lines))check(Array.isArray(v)&&v.length<=60&&v.every(t=>plain(t,200)),"每种表情最多 60 句，每句限 200 个普通字符");
 for(const src of Object.values(p.portraits)){
  check(typeof src==="string"&&src.startsWith("data:image/png;base64,")&&src.length%4===2&&!/[^a-zA-Z0-9+/=]/.test(src.slice(22)),"只接受角色包内嵌的 PNG 图片");
  const header=atob(src.slice(22,54));
  check(header.startsWith("\x89PNG\r\n\x1a\n\0\0\0\rIHDR"),"图片头不正确");
  const dv=new DataView(Uint8Array.from(header,c=>c.charCodeAt(0)).buffer);
  for(const offset of [16,20])check(dv.getUint32(offset)>0&&dv.getUint32(offset)<=2048,"图片宽高不能超过 2048 像素");
 }
 return {customMascotName:p.name.trim(),customMascotPortraits:p.portraits,customMascotDialogues:lines};
}
function addPackPicker(container,settings,save,redisplay){
 const panel=container.createDiv();panel.style.cssText="padding:14px;border:1px solid var(--background-modifier-border);border-radius:12px;margin:12px 0";
 const actions=panel.createDiv();actions.style.cssText="display:flex;gap:10px;flex-wrap:wrap;align-items:center";
 const input=actions.createEl("input",{type:"file"});input.accept=".json";input.hidden=true;
 const choose=actions.createEl("button",{text:"选择角色包",type:"button"});
 const preview=actions.createEl("img");preview.style.cssText="max-height:80px;max-width:120px;object-fit:contain";preview.hidden=true;
 const apply=actions.createEl("button",{text:"应用角色包",type:"button"});apply.hidden=true;
 const info=panel.createEl("p",{text:"选择包含名称、PNG 形象和台词的 JSON 文件（最多 3 MB）。预览后再决定是否替换。"});
 info.setAttribute("role","status");
 let data=null;
 choose.onclick=()=>{input.value="";input.click()};
 input.onchange=async()=>{
  data=null;apply.hidden=preview.hidden=true;const f=input.files?.[0];if(!f)return;
  choose.disabled=true;
  try{
   if(f.size>limit)throw Error("角色包不能超过 3 MB");
   const next=parsePack(await f.text());
   for(const src of Object.values(next.customMascotPortraits)){
    const img=new Image();img.src=src;await img.decode();
   }
   preview.src=next.customMascotPortraits.guide;preview.alt=next.customMascotName;
   data=next;preview.hidden=apply.hidden=false;
   info.textContent=next.customMascotName+" · "+Object.keys(next.customMascotPortraits).length+" 张图。应用后会替换当前名称、立绘和台词，可恢复上一次配置。";
  }catch(e){info.textContent=e instanceof SyntaxError?"无法读取 JSON 文件，请检查格式。":e.message||"无法解码角色包。"}
  finally{choose.disabled=false}
 };
 const revert=actions.createEl("button",{text:"恢复上一次配置",type:"button"});
 revert.hidden=!settings.mascotPackPrevious;
 const names=["customMascotName","customMascotPortraits","customMascotDialogues"];
 async function commit(next,restore){
  if(!next)return;
  const old=Object.fromEntries(names.map(k=>[k,settings[k]])),backup=settings.mascotPackPrevious;
  choose.disabled=apply.disabled=revert.disabled=true;
  for(const k of names)settings[k]=next[k];
  settings.mascotPackPrevious=restore?null:old;
  try{await save()}
  catch{Object.assign(settings,old);settings.mascotPackPrevious=backup;info.textContent="保存失败，已恢复原配置。";return}
  finally{choose.disabled=apply.disabled=revert.disabled=false}
  redisplay();
 }
 apply.onclick=()=>commit(data,false);revert.onclick=()=>commit(settings.mascotPackPrevious,true);
}
module.exports={parsePack,addPackPicker};
