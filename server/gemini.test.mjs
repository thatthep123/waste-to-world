import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectGeminiClip } from './gemini.mjs';

const clip=Buffer.from('000000186674797069736f6d00000000','hex');
const evidence={disposal_observed:true,waste_category:'recyclable',bin_category:'recyclable',
 decision:'verified_correct',reason_code:'match'};

test('direct Gemini submits inline video and validates JSON evidence',async()=>{
 const result=await inspectGeminiClip(clip,{key:'fixture',fetchRequest:async (url,request)=>{
  assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  assert.equal(request.headers['x-goog-api-key'],'fixture');
  const body=JSON.parse(request.body);
  assert.deepEqual(body.contents[0].parts[1].inlineData,{mimeType:'video/mp4',data:clip.toString('base64')});
  assert.equal(body.generationConfig.responseMimeType,'application/json');
  assert.equal(body.generationConfig.responseJsonSchema.additionalProperties,false);
  return Response.json({candidates:[{finishReason:'STOP',content:{parts:[
   {thought:true,text:'internal reasoning'},{text:JSON.stringify({...evidence,item_code:'plastic_bottle'})}
  ]}}],usageMetadata:{promptTokenCount:300,candidatesTokenCount:40}});
 }});
 assert.deepEqual(result.evidence,{...evidence,item_code:'plastic_bottle'});
 assert.equal(result.inputTokens,300);
});

test('direct Gemini rejects quota errors and unfinished responses',async()=>{
 await assert.rejects(inspectGeminiClip(clip,{key:'fixture',fetchRequest:async()=>new Response(null,{status:429})}),/GEMINI_HTTP_429/);
 await assert.rejects(inspectGeminiClip(clip,{key:'fixture',fetchRequest:async()=>Response.json({
  candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:JSON.stringify(evidence)}]}}]
 })}),/INVALID_MODEL_RESPONSE/);
});
