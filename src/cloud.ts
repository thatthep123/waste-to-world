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
   const featureRoutes:Record<string,{rpc:string;args:Data}>={
    'demo/shop':{rpc:'w2w_shop',args:{idempotency:input.requestId,card_id:input.cardId}},
    'demo/upgrade':{rpc:'w2w_upgrade',args:{idempotency:input.requestId,instance_id:input.instanceId,use_hammer:input.hammer}},
    'demo/login/claim':{rpc:'w2w_login_claim',args:{idempotency:input.requestId}},
    'demo/milestones/claim':{rpc:'w2w_milestone_claim',args:{idempotency:input.requestId,milestone_id:input.id}},
    'demo/quests/claim':{rpc:'w2w_quest_claim',args:{idempotency:input.requestId,quest_id:input.quest,quest_date:input.date}},
    'demo/travel/visit':{rpc:'w2w_travel_visit',args:{idempotency:input.requestId,place:input.place}},
    'demo/notifications/read':{rpc:'w2w_notifications_read',args:{notification_id:input.id??null}}
   };
   const feature=featureRoutes[path];
   if(feature){
    const {data,error}=await db.rpc(feature.rpc,feature.args);
    if(error)throw new Error(error.code==='P0001'?error.message:error.code==='PGRST202'?'FEATURE_PENDING':'CLOUD_UNAVAILABLE');
    if(!data)throw new Error('CLOUD_UNAVAILABLE');
    return {state:data as GameState};
   }
   if (!['bootstrap','state','world','preferences','spin'].includes(path)) throw new Error('FEATURE_PENDING');
   if (path==='bootstrap') await ensureSession(db);
   let endpoint='w2w_'+path;
   let args:Data|undefined;
   switch(path as Route){
    case 'spin':
     args={idempotency:input.requestId};
     break;
    case 'world': {
     if(input.action==='expand'){
      endpoint='w2w_expand';
      args={idempotency:input.requestId,expected_revision:input.revision};
      break;
     }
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
   if(path==='bootstrap'){
    const {data:userData,error:userError}=await db.auth.getUser();
    const username=userData.user?.app_metadata?.username;
    if(!userError&&userData.user&&!userData.user.is_anonymous&&typeof username==='string'){
     const {error:profileError}=await db.rpc('w2w_set_username',{requested_username:username});
     if(profileError&&profileError.code!=='PGRST202')throw new Error(profileError.code==='P0001'?profileError.message:'CLOUD_UNAVAILABLE');
    }
   }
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
   return {id:data.user.id,username:typeof data.user.app_metadata?.username==='string'?data.user.app_metadata.username:undefined,
    isGuest:data.user.is_anonymous!==false,verified:!!data.user.email_confirmed_at};
  },
  async usernameAuth(action:'login'|'register',username:string,password:string){
   const {data:sessionData}=await db.auth.getSession();
   const response=await fetch('/api/auth/username',{method:'POST',headers:{'Content-Type':'application/json',
    ...(sessionData.session?.access_token?{Authorization:'Bearer '+sessionData.session.access_token}:{})},
    body:JSON.stringify({action,username,password})});
   const result=await response.json().catch(()=>null);
   if(!response.ok||typeof result?.session?.access_token!=='string'||typeof result?.session?.refresh_token!=='string')
    throw new Error(result?.error??'AUTH_UNAVAILABLE');
   return {session:{access_token:result.session.access_token,refresh_token:result.session.refresh_token},username:String(result.username??username)};
  },
  async setSession(session:{access_token:string;refresh_token:string}){
   const {error}=await db.auth.setSession(session);
   if(error)throw new Error('AUTH_UNAVAILABLE');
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
