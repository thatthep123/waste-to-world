import { evidencePrompt, evidenceSchema, validateEvidence, videoType } from './openrouter.mjs';
import { wasteItemCode, wasteItems } from '../shared/waste-items.mjs';

const itemChoices=Object.entries(wasteItems).map(([category,items])=>category+': '+Object.keys(items).join(', ')).join('; ');
const itemSchema={...evidenceSchema,properties:{...evidenceSchema.properties,
 item_code:{type:'string',enum:['unspecified',...Object.values(wasteItems).flatMap(Object.keys)]}}};
const itemPrompt=evidencePrompt+' If one item is visually recognizable, return its item_code from the matching waste_category. '+
 'Otherwise return unspecified. Never write a custom name or brand. Codes by category: '+itemChoices+'.';

function validateGeminiEvidence(output){
 const {item_code,...fields}=output??{};
 const evidence=validateEvidence(fields);
 const item=evidence.decision==='inconclusive'?null:wasteItemCode(evidence.waste_category,item_code);
 return item?{...evidence,item_code:item}:evidence;
}

const model='gemini-3.5-flash-lite';
const endpoint='https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent';

export async function inspectGeminiClip(bytes,{key,fetchRequest=fetch,timeoutMs=35000}={}){
 if(!key?.trim())throw new Error('GEMINI_KEY_MISSING');
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>20_000_000)throw new Error('TEST_VIDEO_SIZE');
 const mime=videoType(bytes);
 const signal=AbortSignal.timeout(timeoutMs);
 const start=performance.now();
 let response;
 try{
  response=await fetchRequest(endpoint,{
   method:'POST',signal,redirect:'error',
   headers:{'Content-Type':'application/json','x-goog-api-key':key.trim()},
   body:JSON.stringify({
    contents:[{role:'user',parts:[{text:itemPrompt},{inlineData:{mimeType:mime,data:bytes.toString('base64')}}]}],
    generationConfig:{responseMimeType:'application/json',responseJsonSchema:itemSchema,maxOutputTokens:512}
   })
  });
 }catch{throw new Error(signal.aborted?'PROVIDER_TIMEOUT':'PROVIDER_NETWORK_ERROR')}
 if(!response.ok){
  await response.body?.cancel().catch(()=>undefined);
  throw new Error('GEMINI_HTTP_'+response.status);
 }
 let body, output;
 try{
  body=await response.json();
  const candidate=body.candidates?.[0];
  if(candidate?.finishReason!=='STOP')throw new Error();
  output=JSON.parse(candidate.content.parts.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join(''));
 }catch{throw new Error(signal.aborted?'PROVIDER_TIMEOUT':'INVALID_MODEL_RESPONSE')}
 const usage=body.usageMetadata;
 return {model,provider:'Google Gemini API',evidence:validateGeminiEvidence(output),
  elapsedMs:Math.round(performance.now()-start),inputTokens:usage?.promptTokenCount??null,
  outputTokens:usage?.candidatesTokenCount??null};
}
