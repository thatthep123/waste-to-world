import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { createGameServer } from './index.mjs';
import { createVerificationHandler } from './verification.mjs';

function request(id,token='fixture'){
 return Object.assign(Readable.from([Buffer.from('fixture')]),{headers:{
  authorization:'Bearer '+token,'content-type':'video/webm','idempotency-key':id
 }});
}

test('verification reserves once, retries a failed database response, and returns the saved EP on replay',async()=>{
 const submission=randomUUID(),id=randomUUID();
 let scans=0,commits=0,finished=false;
 const handler=createVerificationHandler({
  getUser:async()=>({id:'fixture-user',email_confirmed_at:'fixture-time',is_anonymous:false}),
  normalize:async bytes=>bytes,
  inspect:async()=>{scans++;return {evidence:{decision:'verified_correct',waste_category:'food'}}},
  rpc:async(fn,args)=>{
   if(fn==='w2w_begin_verification')return {data:finished
    ?{status:'finalized',verdict:'verified_correct',awardedEp:20}
    :{status:'started',submissionId:submission}};
   assert.equal(args.submission,submission);
   if(++commits===1)return {error:{message:'lost response'}};
   finished=true;
   return {data:{verdict:'verified_correct',awardedEp:20}};
  }
 });
 const result=await handler(request(id));
 assert.deepEqual(result,{status:200,verdict:'verified_correct',awardedEp:20});
 assert.deepEqual(await handler(request(id)),result);
 assert.equal(scans,1);
 assert.equal(commits,2);
});

test('timeout fails a submission without awarding EP and anonymous users never reach the provider',async()=>{
 const calls=[];
 const handler=createVerificationHandler({
  getUser:async token=>({id:'fixture',email_confirmed_at:'fixture',is_anonymous:token==='guest'}),
  normalize:async bytes=>bytes,
  inspect:async()=>{throw new Error('PROVIDER_TIMEOUT')},
  rpc:async fn=>{calls.push(fn);return {data:{status:'started',submissionId:'test'}}}
 });
 assert.equal((await handler(request(randomUUID(),'guest'))).status,401);
 assert.deepEqual(calls,[]);
 assert.deepEqual(await handler(request(randomUUID())),{status:504,error:'VERIFICATION_TIMEOUT'});
 assert.deepEqual(calls,['w2w_begin_verification','w2w_fail_verification']);
});

test('real clip endpoint mounts on enabled cloud only',async t=>{
 const config={mode:'cloud-sandbox',verificationEnabled:true};
 const verification={handler:async()=>({status:200,verdict:'inconclusive',awardedEp:0}),close(){}};
 for(const [cloudConfig,status] of [[null,401],[config,200]]){
  const server=createGameServer({cloudConfig,verification});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/verification',{method:'POST'});
  assert.equal(response.status,status);
 }
});

test('Gemini demo awards by category once per clip and honors the shared daily cap',async t=>{
 let calls=0;
 const server=createGameServer({geminiDemo:async bytes=>{
  calls++;
  const [kind,,index]=bytes.toString().split(':');
  return {elapsedMs:5,evidence:{decision:index==='wrong'?'verified_incorrect':'verified_correct',
   waste_category:kind,bin_category:index==='wrong'?'general':kind,
   item_code:kind==='recyclable'?'plastic_bottle':kind==='food'?'battery':undefined}};
 }});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 const bootstrap=await fetch(base+'/api/bootstrap',{method:'POST'});
 const guestCookie=bootstrap.headers.get('set-cookie').split(';')[0];
 const credentials={username:'sorting_tester',password:'test-only-passphrase'};
 const account=async(action,cookie,input={})=>fetch(base+'/api/account/'+action,{method:'POST',
  headers:{...(cookie?{cookie}:{}),origin:base,'content-type':'application/json'},body:JSON.stringify(input)});
 const upload=(cookie,clip)=>fetch(base+'/api/demo/gemini',{method:'POST',headers:{
  cookie,origin:base,'content-type':'video/mp4'
 },body:clip});
 assert.equal((await upload(guestCookie,'recyclable::1')).status,401);
 assert.equal(calls,0);
 const registered=await account('register',guestCookie,credentials);
 assert.equal(registered.status,200);
 const cookie=registered.headers.get('set-cookie').split(';')[0];
 const registeredState=(await registered.json()).state;
 assert.deepEqual(registeredState.account,{username:credentials.username});
 assert.equal(registeredState.cards.length,4);
 assert.equal((await fetch(base+'/api/state',{headers:{cookie:guestCookie}})).status,401);
 assert.match(cookie,/^w2w_gemini_demo=/);
 const scan=async clip=>{
  const response=await upload(cookie,clip);
  assert.equal(response.status,200);
  return response.json();
 };
 const cases=[['recyclable::1',15],['recyclable::1',0],['general::1',10],['hazardous::1',0],
  ['food::wrong',0],['food::1',20],['food::2',20],['food::3',20],['food::4',15],['food::5',0]];
 for(const [clip,points] of cases){
  const {verification}=await scan(clip);
  assert.equal(verification.awardedEp,points);
  if(clip==='food::wrong')assert.deepEqual([verification.verdict,verification.category,verification.binCategory],
   ['verified_incorrect','food','general']);
  if(clip==='food::4')assert.equal(verification.capped,true);
 }
 assert.equal(calls,cases.length-1);
 const {state}=await (await fetch(base+'/api/state',{headers:{cookie}})).json();
 assert.equal(state.ep,190);
 assert.equal(state.dailyEp,100);
 assert.deepEqual(state.demoImpact,{verifiedActions:8,decided:9,byCategory:{recyclable:1,general:1,hazardous:1,food:5}});
 assert.equal(state.wasteHistory.length,calls);
 assert.deepEqual(state.wasteHistory.filter(item=>item.itemCode).map(item=>[item.itemCode,item.awardedEp]),[['plastic_bottle',15]]);
 assert.equal(state.wasteHistory.find(item=>item.verdict==='verified_incorrect').binCategory,'general');
 assert.ok(state.wasteHistory.every(item=>Number.isFinite(Date.parse(item.at))&&!Object.hasOwn(item,'clip')));
 const other=await fetch(base+'/api/bootstrap',{method:'POST'});
 assert.equal((await other.json()).state.wasteHistory,undefined);
 assert.equal(state.dailyQuests.entries.find(quest=>quest.id==='scan').progress,1);
 assert.equal(state.notifications.filter(item=>item.kind==='quest-ready').length,1);
 assert.equal(state.notifications.filter(item=>item.kind==='scan').length,calls);
 const loggedOut=await account('logout',cookie);
 assert.equal(loggedOut.status,200);
 assert.equal((await loggedOut.json()).state.wasteHistory,undefined);
 assert.equal((await fetch(base+'/api/state',{headers:{cookie}})).status,401);
 assert.equal((await account('login',null,{...credentials,password:'wrong-test-password'})).status,401);
 const back=await account('login',null,credentials);
 assert.equal(back.status,200);
 assert.deepEqual((await back.json()).state.wasteHistory,state.wasteHistory);
});
