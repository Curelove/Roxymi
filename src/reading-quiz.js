"use strict";
const {localDeck,onlineDeck,getRecord,recordAnswer,EMPTY}=require("./reading-quiz-source.js");
const {rating}=require("./reading-score.js");
const css=require("./reading-quiz-style.js");

function mountQuiz({type,quiz,all,el,btn,read,write,stop,select,react}) {
 const coverGame=type==="cover";
 const title=coverGame?"封面猜番":"猜评分";
 const sessions=new Map();
 let field=!coverGame&&new Set(all.map(a=>rating(a,"publicScore")).filter(Boolean)).size<2?"score":"publicScore";
 let online=false,closed=false,generation=0,current=null,history=false,pending=null;
 const makeCode=()=>String(100000+Math.floor(Math.random()*900000));
 let code=makeCode();
 quiz.replaceChildren();
 quiz.classList.add("rq");
 quiz.classList.toggle("orr-scoring",!coverGame);
 quiz.setAttribute("aria-label",title);
 el(quiz,"style",null,css);
 const head=el(quiz,"div","orr-head");
 const heading=el(head,"strong",null,title);
 const actions=el(head,"div","rq-actions");
 const details=btn(actions,"stats","我的纪录",null,()=>{history=!history;render()});
 btn(actions,"quitQuiz","结束","exit",stop,true);
 const nav=el(quiz,"div","rq-nav");
 const source=el(nav,"div","rq-tabs");
 const left=btn(source,"source-local","本地收藏",null,()=>switchTo(false));
 const right=btn(source,"source-online","在线题库",null,()=>switchTo(true));
 right.title="读取 Bangumi 公开 TV 动画，不上传个人资料或成绩";
 const fields=el(nav,"div","rq-tabs");
 const popular=btn(fields,"use-publicScore","大众评分",null,()=>setField("publicScore"));
 const personal=btn(fields,"use-score","我的评分",null,()=>setField("score"));
 const codeBtn=btn(nav,"challenge","同题比拼",null,()=>{history=true;render()});
 const stats=el(quiz,"div","rq-summary");
 const body=el(quiz,"div","rq-body");
 const sourceNote=el(quiz,"small","rq-source-note","数据来自 Bangumi 公开 TV 动画，至少 500 人评分。");
 const credit=el(quiz,"small","orr-credit","玩法参考与致谢　");
 const a=el(credit,"a",null,"_LogiCry《目标是 Bangumi 大师》↗");
 a.href="https://bangumi-master.logicry.cc/";a.target="_blank";a.rel="noopener noreferrer";
 function active(id){return !closed&&id===generation}
 function paintStats(){
  const {record,round}=current;
  stats.replaceChildren();
  for(const [name,value] of [["本局答对",round.correct+" / "+round.played],["当前连对",round.streak],["最高连对",record.best]]){
   const box=el(stats,"span","",name+" ");el(box,"b",null,value)
  }
  if(current.unsaved)el(stats,"small",null,"浏览器存储不可用，本次纪录仅在当前页面保留。")
 }
 function getKey(){return "quiz-v2-"+type+"-"+(online?"online":coverGame?"local":field)}
 function begin(force=false) {
  const key=getKey();
  current=sessions.get(key);
  if(!current||force){
   const record=current?.record||getRecord(read(key));
   const deck=online?onlineDeck(type,code):localDeck(all,type,field);
   current={deck,record,key,round:{correct:0,played:0,streak:0,best:0},question:null,done:false,
    next:null,finished:false,signature:0,unsaved:false};
   sessions.set(key,current);
  }
  history=false;render()
 }
 function switchTo(flag){
  if(online===flag&&!history)return;
  online=flag;begin()
 }
 function setField(next){
  if(online||field===next&&!history)return;
  field=next;begin()
 }
 function footerMessage(message,klass=""){
  const node=el(body,"div","rq-message "+klass,message);node.setAttribute("role","status");return node
 }
 function completed(){
  current.finished=true;
  footerMessage(EMPTY);
  const row=el(body,"div","rq-end");
  if(current.deck.total)btn(row,"restart","重新洗题",null,()=>begin(true));
  btn(row,"to-online","在线继续","next",()=>switchTo(true))
 }
 function save(ok){
  const {question,record,round,key}=current;
  recordAnswer(record,round,ok);
  const text=JSON.stringify(record);
  try{write(key,text);current.unsaved=read(key)!==text}catch(_){current.unsaved=true}
  // A visible comparison hint, not an authenticated score. Don't share local titles.
  if(online){
   for(const item of question.choices)current.signature=(current.signature*31+item.id*101+Math.round(item.publicScore*10))%1000003;
  }
  paintStats();react(ok)
 }
 function answered(choice,id){
  if(!active(id)||current.done)return;
  current.done=true;
  current.won=choice===current.question.answer;
  current.choice=choice;
  save(current.won)
 }
 function next(){
  current.question=null;current.done=false;current.choice=null;
  render()
 }
 function recordView(){
  const {record,round}=current;
  const key=online?title+" · 在线题库":coverGame?"封面猜番 · 本地收藏":title+(field==="score"?" · 我的评分":" · 大众评分");
  el(body,"div","orr-question",key);
  const line=el(body,"div","rq-history");
  for(const [name,value] of [["累计答对",record.correct+" / "+record.played],["正确率",record.played?Math.round(record.correct/record.played*100)+"%":"—"],["本局最高连对",round.best]]){
   const cell=el(line,"div");el(cell,"small",null,name);el(cell,"b",null,value)
  }
  const legacy=coverGame?validOld(read("best")):validOld(read("scoreBest-"+field+"-5"));
  if(!online&&legacy)el(body,"p",null,"旧版五题制最佳成绩　"+legacy+" / 5");
  if(online){
   const challenge=el(body,"div","rq-challenge");
   el(challenge,"strong",null,"和朋友答同一套题");
   el(challenge,"p",null,"双方选择相同玩法和六位题号。答完相同题数，再比连对纪录。公开评分会更新，成绩中的校验号相同才算同一套题。");
   const row=el(challenge,"div","rq-run");
   const input=el(row,"input");
   input.type="text";input.inputMode="numeric";input.maxLength=6;input.value=code;input.setAttribute("aria-label","六位题号");
   const feedback=el(challenge,"small",null,"重新开始会清空本局连对，保留历史纪录。");
   btn(row,"applyCode","按题号重开",null,()=>{
    if(!/^\d{6}$/.test(input.value)){feedback.textContent="请输入六位数字。";return}
    code=input.value;begin(true)
   });
   btn(row,"newCode","换一套",null,()=>{code=makeCode();begin(true)})
  }
  el(body,"p",null,"纪录保存在本机的当前书库，不会上传或公开。");
  const row=el(body,"div","rq-end");
  const text="Bangumi Manager · "+key+(online?"　题号 "+code:"")+"　答对 "+round.correct+"/"+round.played+"　最高连对 "+round.best+(online?"　校验 "+current.signature:"");
  if(round.played)btn(row,"copyResult","复制成绩",null,async()=>{
   try{await navigator.clipboard.writeText(text);if(row.isConnected)feedback.textContent="成绩已复制。"}
   catch(_){if(row.isConnected){feedback.textContent="请选中下方文字复制。";const area=el(body,"textarea");area.readOnly=true;area.value=text;area.select()}}
  });
  btn(row,"returnGame","继续答题","next",()=>{history=false;render()});
  const feedback=el(body,"small","rq-muted");feedback.setAttribute("role","status")
 }
 function validOld(v){return Number.isInteger(Number(v))&&v>=1&&v<=5?Number(v):0}
 function endRow(){
  const {round,deck}=current;
  const last=!online&&round.played>=deck.total;
  if(last)footerMessage(EMPTY);
  const row=el(body,"div","rq-end");
  btn(row,coverGame?"again":"nextScore",last?"重新洗题":"下一题","next",last?()=>begin(true):next);
  if(online){
   const link=el(row,"a","rq-link","查看条目 ↗");
   link.href="https://bgm.tv/subject/"+current.question.answer.id;link.target="_blank";link.rel="noopener noreferrer"
  }else if(coverGame)btn(row,"visit","翻到这部番","detail",()=>select(current.question.answer));
  if(last)btn(row,"to-online","在线继续",null,()=>switchTo(true))
 }
 function loadFailure(id,reason){
  if(!active(id))return;
  body.replaceChildren();
  const text=reason==="429"?"Bangumi 请求过于频繁，稍后可以重试。":
   reason==="empty"?"这一批没有合适的题目。可以继续查找。":
   reason==="image"?"封面读取失败。这道题不计分。":"题库暂时无法读取，已保留本局进度。";
  footerMessage(text);
  const actions=el(body,"div","rq-end");
  btn(actions,"retryQuiz",reason==="empty"?"继续查找":"重试",null,render);
  if(reason==="image")btn(actions,"skipQuiz","跳过此题",null,()=>{
   if(!online)current.deck.total--;
   next()
  });
  if(online)btn(actions,"backLocal","回到本地",null,()=>switchTo(false))
 }
 function image(parent,alt){
  const img=el(parent,"img");img.alt=alt;img.draggable=false;
  img.referrerPolicy="no-referrer";
  return img
 }
 function coverView(id){
  const {answer,x,y,choices}=current.question;
  const question=el(body,"div","orr-question","这处细节来自哪部作品？");question.setAttribute("aria-live","polite");
  const crop=el(body,"div","orr-crop");
  const photo=image(crop,"局部封面");
  photo.style.transformOrigin=x+"% "+y+"%";
  const options=el(body,"div","orr-options");
  const reveal=()=>{
   crop.classList.add("revealed");
   question.textContent=(current.won?"答对了！":"答案是")+"《"+answer.title+"》";
   options.replaceChildren();endRow()
  };
  if(current.done)reveal();
  else for(const item of choices){
   const b=btn(options,"guess",item.title,null,()=>{
    if(!active(id)||current.done||b.disabled)return;
    answered(item,id);reveal()
   });
   b.disabled=true
  }
  const timeout=setTimeout(()=>{if(!current?.done&&active(id)&&!photo.naturalWidth)loadFailure(id,"image")},24000);
  pending=()=>{clearTimeout(timeout);photo.onload=photo.onerror=null};
  photo.onload=()=>{
   clearTimeout(timeout);
   if(active(id))for(const button of options.querySelectorAll("button"))button.disabled=false
  };
  photo.onerror=()=>{
   clearTimeout(timeout);
   if(active(id)&&!current.done)loadFailure(id,"image")
  };
  photo.src=answer.cover;
  if(photo.complete&&photo.naturalWidth)photo.onload()
 }
 function scoreView(id){
  const {choices,answer}=current.question;
  const scoreField=online?"publicScore":field;
  const msg=el(body,"div","orr-question",scoreField==="score"?"你给哪一部打的分更高？":"哪一部的 Bangumi 大众评分更高？");
  msg.setAttribute("aria-live","polite");
  const row=el(body,"div","orr-pair");
  function reveal(){
   for(const [i,b] of [...row.children].entries()){
    const item=choices[i],winner=answer===item;
    b.classList.toggle("is-correct",winner);
    el(b,"b",null,(winner?"✓ ":"")+rating(item,scoreField).toFixed(1));
    if(online)b.disabled=true;
    else b.setAttribute("aria-label","翻到"+item.title)
   }
   msg.textContent=(current.won?"答对了":"另一部更高")+(online?"":"　·　点封面翻到这部番");
   endRow()
  }
  for(const item of choices){
   const b=btn(row,"chooseScore",item.title,null,e=>{
    if(!active(id))return;
    if(current.done){if(!online&&!(e?.detail>1))select(item);return}
    answered(item,id);reveal()
   },true);
   const wrap=el(b,"div","orr-pair-cover");
   if(item.cover){
    const img=image(wrap,"");
    img.onerror=()=>img.remove();img.src=item.cover
   }
   el(b,"span",null,item.title)
  }
  if(current.done)reveal()
 }
 function showQuestion(id){
  if(!active(id))return;
  body.replaceChildren();
  if(!current.question){completed();return}
  if(coverGame)coverView(id);else scoreView(id)
 }
 function render(){
  if(closed)return;
  pending?.();pending=null;
  const id=++generation;
  quiz.scrollTop=0;
  details.hidden=history;
  details.title=details.textContent;details.setAttribute("aria-label",details.title);
  heading.textContent=history?"我的纪录":title+((current.finished||!online&&!current.deck.total)?"":"　第 "+(current.round.played+(current.done?0:1))+" 题");
  body.replaceChildren();
  left.setAttribute("aria-pressed",String(!online));right.setAttribute("aria-pressed",String(online));
  fields.hidden=online||coverGame;codeBtn.hidden=!online||history;sourceNote.hidden=!online||history;
  codeBtn.querySelector("span").textContent="题号 "+code;
  codeBtn.setAttribute("aria-label","输入同题比拼题号，当前 "+code);
  popular.setAttribute("aria-pressed",String(field==="publicScore"));personal.setAttribute("aria-pressed",String(field==="score"));
  quiz.dataset.source=online?"online":"local";
  paintStats();
  if(history){recordView();return}
  if(current.finished){completed();return}
  if(current.question){showQuestion(id);return}
  if(!online){current.question=current.deck.take();showQuestion(id);return}
  const message=footerMessage("正在读取 Bangumi 公开动画…");
  const waiting=setTimeout(()=>{if(active(id)&&message.isConnected)message.textContent="题库响应较慢，可以继续等待或切回本地收藏。"},4800);
  pending=()=>clearTimeout(waiting);
  const session=current;
  // A returning panel shares its unresolved page rather than dequeuing twice.
  const task=session.pending||(session.pending=session.deck.take(()=>!closed&&sessions.get(session.key)===session).then(item=>{
   session.question=item;return item
  }).finally(()=>{session.pending=null}));
  task.then(()=>{clearTimeout(waiting);showQuestion(id)},e=>{clearTimeout(waiting);loadFailure(id,e.message)})
 }
 begin();
 return ()=>{
  if(closed)return;
  closed=true;generation++;pending?.();sessions.clear();current=null;
  quiz.classList.remove("rq","orr-scoring");delete quiz.dataset.source;
  quiz.replaceChildren()
 };
}
module.exports={mountQuiz};
