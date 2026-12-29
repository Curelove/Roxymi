"use strict";
// The plugin and Electron main process must make the same channel choice,
// including when GitHub limits anonymous API calls.
const slug="Curelove/Roxymi";
const releases="https://github.com/"+slug+"/releases";
const api="https://api.github.com/repos/"+slug+"/releases";
const norm=v=>String(v||"").trim().replace(/^v/i,"");
const version=/^\d+\.\d+\.\d+(?:-beta\.\d+)?$/;
function compareSemver(a,b){
 const [x,y]=[a,b].map(v=>norm(v).split("-"));
 for(let i=0;i<3;i++){
  const d=Number(x[0].split(".")[i]||0)-Number(y[0].split(".")[i]||0);
  if(d)return Math.sign(d)
 }
 if(!x[1]||!y[1])return Number(!x[1])-Number(!y[1]);
 return Math.sign(x[1].localeCompare(y[1],"en",{numeric:true}))
}
function eligible(tag,beta){
 const v=norm(tag);
 return version.test(v)&&(beta||!v.includes("-"))
}
function validAsset(release,item){
 if(!item||!eligible(release.tagName,true)||!/^v?\d/.test(release.tagName))return false;
 if(!/^[\w.-]+$/.test(item.name))return false;
 return item.browser_download_url===releases+"/download/"+release.tagName+"/"+item.name
}
async function latest(current,request,parseEntry,parseAssets){
 const beta=/-beta\.\d+$/.test(norm(current));
 const rank=(a,b)=>compareSemver(b.tagName,a.tagName);
 let result;
 try{
  const res=await request(beta?api+"?per_page=30":api+"/latest",{allowApi:true,accept:"application/vnd.github+json",timeoutMs:15000});
  if(res.status===200){
   const data=JSON.parse(res.text);
   result=[].concat(data).filter(d=>d&&!d.draft&&(beta||!d.prerelease)&&eligible(d.tag_name,beta))
    .map(d=>({tagName:d.tag_name,version:norm(d.tag_name),title:String(d.name||d.tag_name),
     body:String(d.body||""),publishedAt:d.published_at,assets:Array.isArray(d.assets)?d.assets:[],source:"api"}))
    .sort(rank)[0]
  }
 }catch(_){/* Public feed below also works without an API token. */}
 if(!result){
  const feed=await request(releases+".atom",{accept:"application/atom+xml",timeoutMs:15000});
  if(feed.status!==200)throw Error("无法读取 GitHub 发布记录，请稍后重试。");
  result=(feed.text.match(/<entry>[\s\S]*?<\/entry>/gi)||[]).map(parseEntry)
   .filter(d=>d&&eligible(d.tagName,beta)&&d.htmlUrl===releases+"/tag/"+d.tagName).sort(rank)[0];
  if(!result)throw Error("没有找到适合当前更新渠道的版本。");
  const assets=await request(releases+"/expanded_assets/"+result.tagName,{accept:"text/html",timeoutMs:15000});
  if(assets.status!==200)throw Error("无法读取 GitHub 附件列表。");
  result.assets=parseAssets(assets.text,result.tagName)
 }
 result.htmlUrl=releases+"/tag/"+result.tagName;
 result.assets=result.assets.filter(a=>validAsset(result,a)).map(a=>({name:a.name,browser_download_url:a.browser_download_url,size:Number(a.size)||0}));
 const order=compareSemver(result.version,current);
 return {...result,currentVersion:norm(current),hasUpdate:order>0,isAhead:order<0}
}
module.exports={latest,compareSemver,validAsset,eligible};
