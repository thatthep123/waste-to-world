import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HTTPClient } from '@openrouter/sdk';
import { checkOpenRouter } from './check-openrouter.mjs';

test('SDK sends one authenticated Responses API request and reports the result',async()=>{
 let calls=0;
 const httpClient=new HTTPClient({fetcher:async request=>{
  calls++;
  assert.equal(request.url,'https://openrouter.ai/api/v1/responses');
  assert.equal(request.headers.get('authorization'),'Bearer fixture');
  const body=await request.json();
  assert.equal(body.model,'google/gemini-3.7-flash');
  assert.equal(body.input,'Reply with exactly OK.');
  assert.equal(body.store,false);
  assert.equal(body.provider.zdr,true);
  return Response.json({
   id:'fixture',object:'response',created_at:0,completed_at:1,status:'completed',
   error:null,frequency_penalty:null,incomplete_details:null,instructions:null,
   metadata:null,model:body.model,parallel_tool_calls:false,presence_penalty:null,
   temperature:null,tool_choice:'none',tools:[],top_p:null,truncation:'disabled',
   output:[],output_text:'OK'
  });
 }});
 const result=await checkOpenRouter({apiKey:'fixture',httpClient});
 assert.equal(result.output,'OK');
 assert.equal(result.model,'google/gemini-3.7-flash');
 assert.equal(result.costUsd,null);
 assert.equal(calls,1);
});

test('SDK surfaces an HTTP failure without retrying inference',async()=>{
 let calls=0;
 const httpClient=new HTTPClient({fetcher:async()=>{
  calls++;
  return Response.json({error:{code:429,message:'Rate limited'}},{status:429});
 }});
 await assert.rejects(checkOpenRouter({apiKey:'fixture',httpClient}),{statusCode:429});
 assert.equal(calls,1);
});
