import { OpenRouter } from '@openrouter/sdk';
import { pathToFileURL } from 'node:url';
import { verificationModel } from './openrouter.mjs';

export async function checkOpenRouter({apiKey,model=verificationModel,httpClient}){
 const client=new OpenRouter({
  apiKey,httpClient,serverURL:'https://openrouter.ai/api/v1',
  timeoutMs:20000,retryConfig:{strategy:'none'}
 });
 const started=performance.now();
 const response=await client.responses.send({responsesRequest:{
  model,input:'Reply with exactly OK.',maxOutputTokens:128,store:false,
  provider:{allowFallbacks:false,zdr:true,dataCollection:'deny'}
 }});
 const fragments=response.output.flatMap(item=>item.type==='message'
  ?item.content.filter(part=>part.type==='output_text').map(part=>part.text)
  :[]);
 const output=(response.outputText??fragments.join('')).trim();
 if(response.status!=='completed'||!output)throw new Error('INCOMPLETE_RESPONSE');
 if(output!=='OK')throw new Error('UNEXPECTED_OUTPUT');
 return {model:response.model,output,elapsedMs:Math.round(performance.now()-started),
  costUsd:response.usage?.cost??null};
}

function errorMessage(error){
 switch(error?.statusCode){
  case 401: return 'OpenRouter rejected the API key. Check the key or create one at https://openrouter.ai/keys.';
  case 402: return 'The OpenRouter balance or key spending limit is insufficient.';
  case 403: return 'The key or workspace is not allowed to make this request.';
  case 404: return 'The selected model or privacy-compatible route is unavailable.';
  case 429: return 'The selected route is rate-limited. Try again later.';
 }
 if(error?.name==='RequestTimeoutError')return 'OpenRouter timed out.';
 if(error?.message==='INCOMPLETE_RESPONSE')return 'OpenRouter did not return a completed text response.';
 if(error?.message==='UNEXPECTED_OUTPUT')return 'The model responded, but the expected output was OK.';
 return Number.isInteger(error?.statusCode)
  ?'OpenRouter request failed (HTTP '+error.statusCode+').'
  :'OpenRouter request failed. Check the network and the model configuration.';
}

async function main(){
 const apiKey=process.env.OPENROUTER_API_KEY?.trim();
 if(!apiKey){
  console.error('Set OPENROUTER_API_KEY in the backend environment. Create a key at https://openrouter.ai/keys.');
  process.exitCode=2;
  return;
 }
 const model=process.argv[2]??(process.env.W2W_OPENROUTER_MODEL?.trim()||verificationModel);
 try{console.log(JSON.stringify(await checkOpenRouter({apiKey,model}),null,2))}
 catch(error){console.error(errorMessage(error));process.exitCode=1}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
