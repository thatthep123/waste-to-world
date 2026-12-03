import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { inspectClip } from './openrouter.mjs';
import { inspectGeminiClip } from './gemini.mjs';
import { wasteItemCode } from '../shared/waste-items.mjs';
import { cleanExpiredVideos, maxVideoBytes, normalizeVideo } from './verification-media.mjs';

const authError={status:401,error:'VERIFIED_ACCOUNT_REQUIRED'};
const failure={status:503,error:'VERIFICATION_UNAVAILABLE'};
const pending={status:202,error:'VERIFICATION_PROCESSING'};
const intakeErrors=new Map([
 ['SCAN_LIMIT',429],['VERIFIED_ACCOUNT_REQUIRED',401],['VERIFICATION_REWARDS_PENDING',503]
]);
const invalidMedia=new Set(['INVALID_VIDEO_SIZE','UNSUPPORTED_VIDEO','INVALID_VIDEO','VIDEO_DURATION']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createVerificationHandler({getUser,rpc,inspect,normalize=normalizeVideo}){
 let running=0;
 return async req=>{
  const token=req.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
  const request=req.headers['idempotency-key'];
  if(!token)return authError;
  if(typeof request!=='string'||!uuid.test(request))return {status:400,error:'INVALID_REQUEST'};
  if(!/^video\/(mp4|webm)(?:\s*;|$)/i.test(req.headers['content-type']??''))
   return {status:415,error:'UNSUPPORTED_VIDEO'};
  if(Number(req.headers['content-length'])>maxVideoBytes)return {status:413,error:'INVALID_VIDEO_SIZE'};
  if(running>=2)return {status:429,error:'VERIFICATION_BUSY'};
  running++;
  let submission;
  let uploadDeadline;
  try{
   const user=await getUser(token);
   if(!user?.email_confirmed_at||user.is_anonymous!==false)return authError;
   uploadDeadline=setTimeout(()=>req.destroy(),15000);
   uploadDeadline.unref();
   const chunks=[];
   let size=0;
   for await(const chunk of req){
    size+=chunk.length;
    if(size>maxVideoBytes)return {status:413,error:'INVALID_VIDEO_SIZE'};
    chunks.push(chunk);
   }
   clearTimeout(uploadDeadline);
   const bytes=Buffer.concat(chunks,size);
   if(!bytes.length)return {status:400,error:'INVALID_VIDEO_SIZE'};
   const {data:job,error}=await rpc('w2w_begin_verification',{
    actor:user.id,request,clip_hash:createHash('sha256').update(bytes).digest('hex')
   });
   if(error)return intakeErrors.has(error.message)?{status:intakeErrors.get(error.message),error:error.message}:failure;
   if(job?.status==='processing')return pending;
   if(job?.status==='finalized')return {status:200,verdict:job.verdict,awardedEp:job.awardedEp};
   if(job?.status==='duplicate')return {status:200,verdict:'duplicate',awardedEp:0};
   if(job?.status==='failed')return {status:409,error:'VERIFICATION_FAILED'};
   if(job?.status!=='started'||!job.submissionId)return failure;
   submission=job.submissionId;
   const video=await normalize(bytes);
   const {evidence}=await inspect(video);
   const category=evidence.decision==='inconclusive'?null:evidence.waste_category;
   const args={submission,final_verdict:evidence.decision,final_category:category,
    final_bin:category?(evidence.bin_category??null):null,final_item:wasteItemCode(category,evidence.item_code)};
   const result=await rpc('w2w_finalize_verification_details',args);
   if(result.error){
    // The write may have committed even if its HTTP response was lost.
    // Reissuing the same finalize cannot pay twice or call the model again.
    const retry=await rpc('w2w_finalize_verification_details',args);
    if(retry.error)return pending;
    return {status:200,...retry.data};
   }
   return {status:200,...result.data};
  }catch(error){
   if(submission)await rpc('w2w_fail_verification',{submission}).catch(()=>undefined);
   if(invalidMedia.has(error.message))return {status:422,error:error.message};
   if(error.message==='PROVIDER_TIMEOUT')return {status:504,error:'VERIFICATION_TIMEOUT'};
   if(error.message==='GEMINI_HTTP_429')return {status:429,error:'GEMINI_QUOTA'};
   return failure;
  }finally{
   clearTimeout(uploadDeadline);
   running--;
  }
 };
}

export function connectVerification({url,publishableKey,serviceKey,key,provider,model,binary,engine='openrouter'}){
 const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(8000)})}};
 const auth=createClient(url,publishableKey,options);
 const worker=createClient(url,serviceKey,options);
 const rpc=async(name,args)=>worker.rpc(name,args);
 const handler=createVerificationHandler({
  getUser:async token=>{
   const {data,error}=await auth.auth.getUser(token);
   if(error&&(!error.status||error.status>=500))throw new Error('AUTH_UNAVAILABLE');
   return data?.user;
  },
  rpc,inspect:bytes=>engine==='gemini'?inspectGeminiClip(bytes,{key}):inspectClip(bytes,{key,provider,model}),
  normalize:bytes=>normalizeVideo(bytes,{binary})
 });
 const clean=async()=>{
  const results=await Promise.allSettled([cleanExpiredVideos(),rpc('w2w_expire_verification_replay')]);
  if(results.some(result=>result.status==='rejected'||result.value?.error))console.warn('VERIFICATION_CLEANUP_FAILED');
 };
 void clean();
 const timer=setInterval(()=>void clean(),300_000);
 timer.unref();
 return {handler,close:()=>clearInterval(timer)};
}
