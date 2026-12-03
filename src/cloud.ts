import { createClient } from '@supabase/supabase-js';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import type { GameState, ImpactSummary, Reward, WasteHistoryEntry } from './catalog';

type Route = 'bootstrap'|'state'|'world'|'preferences'|'spin';
type GameResult = {state:GameState;reward?:Reward};
type Data = Record<string,unknown>;

export function connectCloud(url:string,publishableKey:string) {
 const db=createClient(url,publishableKey,{auth:{storageKey:'w2w-cloud-sandbox-v1:'+new URL(url).host}});
 return {
  async game(path:string,input:Data={}):Promise<GameResult>{
   if (!['bootstrap','state','world','preferences','spin'].includes(path)) throw new Error('FEATURE_PENDING');
   if (path==='bootstrap') await ensureSession(db);
   let endpoint='w2w_'+path;
   let args:Data|undefined;
   switch(path as Route){
    case 'spin':
     args={idempotency:input.requestId};
     break;
    case 'world': {
     if(input.action==='expand')throw new Error('FEATURE_PENDING');
     if(input.action==='customize'){
      endpoint='w2w_customize';
      args={idempotency:input.requestId,expected_revision:input.revision,card:input.instanceId,heading:input.rotation,paint:input.paint};
      break;
     }
     args={idempotency:input.requestId,expected_revision:input.revision,action:input.action,
       card:input.instanceId,target_q:input.q??null,target_r:input.r??null};
     break;
    }
    case 'preferences': {
     args={new_language:input.language??null,new_tutorial_seen:input.tutorialSeen??null};
     break;
    }
   }
   const {data,error}=await db.rpc(endpoint,args);
   if(error)throw new Error(error.code==='P0001'?error.message:error.code==='PGRST202'?'FEATURE_PENDING':'CLOUD_UNAVAILABLE');
   if(!data)throw new Error('CLOUD_UNAVAILABLE');
   return path==='spin'?data as GameResult:{state:data as GameState};
  },
  async impact(){
   const {data,error}=await db.rpc('w2w_impact');
   if(error)throw new Error(error.code==='P0001'?error.message:error.code==='PGRST202'?'FEATURE_PENDING':'CLOUD_UNAVAILABLE');
   return data as ImpactSummary;
  },
  async wasteHistory(){
   const {data,error}=await db.rpc('w2w_waste_history');
   if(error)throw new Error(error.code==='P0001'?error.message:error.code==='PGRST202'?'FEATURE_PENDING':'CLOUD_UNAVAILABLE');
   return data as WasteHistoryEntry[];
  },
  async verifyClip(blob:Blob,requestId:string){
   const {data}=await db.auth.getSession();
   if(!data.session)throw new Error('AUTH_REQUIRED');
   const response=await fetch('/api/verification',{method:'POST',body:blob,headers:{
    Authorization:'Bearer '+data.session.access_token,'Idempotency-Key':requestId
   }});
   const result=await response.json();
   if(response.status!==200||typeof result.verdict!=='string'||!Number.isInteger(result.awardedEp))
    throw new Error(result.error??'VERIFICATION_UNAVAILABLE');
   return result as {verdict:string;awardedEp:number};
  },
  async account(){
   const {data,error}=await db.auth.getUser();
   if(error||!data.user)throw new Error('AUTH_REQUIRED');
   return {id:data.user.id,isGuest:data.user.is_anonymous!==false,verified:!!data.user.email_confirmed_at};
  },
  async hasSession(){
   const {data,error}=await db.auth.getSession();
   if(error)throw new Error('AUTH_UNAVAILABLE');
   return !!data.session;
  },
  async link(email:string){
   const {data,error}=await db.auth.getUser();
   if(error||!data.user?.is_anonymous)throw new Error('LINK_UNAVAILABLE');
   const result=await db.auth.updateUser({email},{emailRedirectTo:new URL('/',window.location.origin).href});
   if(result.error)throw new Error('LINK_UNAVAILABLE');
  },
  async sendLogin(email:string,register=false){
   const {error}=await db.auth.signInWithOtp({email,options:{shouldCreateUser:register,emailRedirectTo:new URL('/',window.location.origin).href}});
   if(error)throw new Error('LOGIN_UNAVAILABLE');
  },
  async confirm(email:string,token:string,mode:'link'|'login'){
   if (mode==='link') {
    const {data,error}=await db.auth.getUser();
    if(error||!data.user?.is_anonymous)throw new Error('LINK_UNAVAILABLE');
   }
   const {error}=await db.auth.verifyOtp({email,token,type:mode==='link'?'email_change':'email'});
   if(error)throw new Error('INVALID_OTP');
  },
  async signOut(){
   const {error}=await db.auth.signOut({scope:'local'});
   if(error)throw new Error('AUTH_REQUIRED');
  }
 };
}

async function ensureSession(db:SupabaseClient):Promise<Session>{
 const {data,error}=await db.auth.getSession();
 if (error) throw new Error('AUTH_REQUIRED');
 if(data.session)return data.session;
 const guest=await db.auth.signInAnonymously();
 if(guest.error?.code==='anonymous_provider_disabled')throw new Error('GUEST_SIGNUP_DISABLED');
 if(guest.error||!guest.data.session)throw new Error('CLOUD_UNAVAILABLE');
 return guest.data.session;
}

export type Cloud=ReturnType<typeof connectCloud>;
