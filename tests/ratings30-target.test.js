"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const {requestTarget, requestSubjects, compareOutside, rankRows, periodOf} = require("../src/online-ratings-data.js");

const film = {
  id:148037, type:2, nsfw:false, locked:false, name_cn:"测试电影", date:"2017-07-12", platform:"剧场版",
  rating:{total:800,score:8.2}, infobox:[{key:"上映年度",value:"2017年1月6日"},{key:"发售日期",value:"2017年7月12日"}]
};
const reply = row => ({status:200,json:row});

test("an explicit subject jump checks just a numeric ID, retaining premiere and catalogue dates separately", async()=>{
  let calls=0;
  const request = input=>{
    calls++;
    assert.deepEqual(Object.keys(input).sort(),["headers","method","throw","url"]);
    assert.equal(input.url,"https://api.bgm.tv/v0/subjects/148037");
    assert.deepEqual(Object.keys(input.headers).sort(),["Accept","User-Agent"]);
    assert.equal(input.method,"GET");
    return reply({...film,summary:"private fields",images:{large:"not copied"}});
  };
  const [a,b] = await Promise.all([requestTarget(148037,request),requestTarget(148037,request)]);
  assert.equal(calls,1);
  assert.equal(a.release,true);
  assert.equal(periodOf(a.premiere),"2017-01");
  assert.equal(periodOf(a.row.date),"2017-07");
  assert.deepEqual({...b,row:{...b.row,at:a.row.at}},a);
  assert.doesNotMatch(JSON.stringify(a),/private|copied/);
  const partial = await requestTarget(148037,()=>reply({...film,infobox:[{key:"上映年度",value:"2017年2月29日"}]}));
  assert.equal(partial.premiere,"");
  assert.equal(partial.release,false);
});

test("subject checks reject crossed identities and unknown or hidden works, and share the API cooldown", async()=>{
  let calls=0;
  const limited=()=>{calls++; return {status:429,headers:{"retry-after":"60"}};};
  for (const input of [0, -1, "148037", "1?token", Number.MAX_SAFE_INTEGER, NaN]) {
    await assert.rejects(requestTarget(input,limited),{code:"query"});
  }
  assert.equal(calls,0);
  for (const changes of [{id:1},{type:1},{nsfw:true},{nsfw:undefined},{locked:true},{date:"2017-02-30"}]) {
    await assert.rejects(requestTarget(148037,()=>reply({...film,...changes})),{code:"format"});
  }
  await assert.rejects(requestTarget(148037,limited),{code:"limited"});
  await assert.rejects(requestSubjects({year:2017,month:7},limited),{code:"limited"});
  assert.equal(calls,1);
});

test("an absent work is only compared against eligible rows, never inserted or assigned a fictitious place", ()=>{
  const candidate = {id:99,score:8.2,votes:50};
  const model = rankRows([8.3,8.2,8.2,8.1,7.9,9.0,4.0].map((score,i)=>({id:i+1,score,votes:i<5?80:10})));
  const original = JSON.stringify(model);
  assert.deepEqual(compareOutside(candidate,model,50),{lower:2,tied:2,total:5});
  assert.deepEqual(compareOutside({...candidate,score:9},model,50),{lower:5,tied:0,total:5});
  assert.equal(compareOutside(candidate,model,51),null);
  assert.equal(compareOutside({...candidate,score:null},model,50),null);
  assert.equal(compareOutside({...candidate,votes:null},model,50),null);
  assert.equal(compareOutside({...candidate,id:2},model,50),null);
  assert.equal(compareOutside(candidate,rankRows([]),50),null);
  assert.equal(JSON.stringify(model),original);
});
