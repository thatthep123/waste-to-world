import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectClip,inspectSyntheticClip,validateEvidence } from './openrouter.mjs';

const good={disposal_observed:true,waste_category:'food',bin_category:'food',decision:'verified_correct',reason_code:'match'};
const fixture=Buffer.from('000000186674797069736f6d', 'hex');
const video=Buffer.concat([fixture,Buffer.alloc(16)]);
const response=(value,status='completed')=>new Response(JSON.stringify({status,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]}));
test('synthetic OpenRouter adapter sends video and structured output under a restricted provider policy',async()=>{
 const result=await inspectSyntheticClip(video,{key:'test-value',provider:'sandbox-provider',fetchRequest:async(url,init)=>{
  assert.equal(url,'https://openrouter.ai/api/v1/responses');
  const body=JSON.parse(init.body);
  assert.equal(body.text.format.type,'json_schema');
  assert.equal(body.store,false);
  assert.equal(body.provider.zdr,true);
  assert.equal(body.provider.allow_fallbacks,false);
  assert.deepEqual(body.provider.only,['sandbox-provider']);
  assert.match(body.input[0].content[1].video_url,/^data:video\/mp4;base64,/);
  return response(good);
 }});
 assert.deepEqual(result,good);
});
test('contradictory, malformed, incomplete or failed model responses cannot become verified results',async()=>{
 assert.equal(validateEvidence({...good,bin_category:'general'}).decision,'inconclusive');
 assert.throws(()=>validateEvidence({...good,awarded_ep:20}),/INVALID_MODEL_SCHEMA/);
 const options={key:'test-value',provider:'sandbox-provider'};
 await assert.rejects(inspectSyntheticClip(video,{...options,fetchRequest:async()=>response(good,'incomplete')}), /INVALID_MODEL_RESPONSE/);
 await assert.rejects(inspectSyntheticClip(video,{...options,fetchRequest:async()=>new Response('',{status:429})}),/PROVIDER_HTTP_429/);
 await assert.rejects(inspectSyntheticClip(Buffer.alloc(40),options),/UNSUPPORTED_TEST_VIDEO/);
});

test('OpenRouter retries a short rate-limit rejection once and surfaces per-video usage',async()=>{
 let attempts=0;
 const result=await inspectClip(video,{key:'test-value',provider:'fixture',retryDelay:async()=>{},
  fetchRequest:async()=>{
   if(++attempts===1)return new Response(null,{status:429,headers:{'Retry-After':'1'}});
   const body=await response(good).json();
   return Response.json({...body,usage:{input_tokens:100,output_tokens:20,cost:0.001}});
  }});
 assert.equal(attempts,2);
 assert.equal(result.costUsd,0.001);
 assert.equal(result.inputTokens,100);
 assert.deepEqual(result.evidence,good);
});

test('network failures never automatically resubmit a paid inference',async()=>{
 let attempts=0;
 await assert.rejects(inspectClip(video,{key:'test-value',provider:'fixture',fetchRequest:async()=>{
  attempts++;throw new Error('connection reset');
 }}),/PROVIDER_NETWORK_ERROR/);
 assert.equal(attempts,1);
});
