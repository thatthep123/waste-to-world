import type { Cloud } from './cloud';

type Runtime = {mode:'demo';cloud?:never;geminiDemo?:boolean}|{mode:'cloud-sandbox';cloud:Cloud;usernameAuthEnabled:boolean;verificationEnabled:boolean;verificationProvider:'gemini'|'openrouter'};
let active:Promise<Runtime>|undefined;
export async function runtime():Promise<Runtime>{
 if(!active) active=(async():Promise<Runtime>=>{
  const response=await fetch('/api/runtime',{cache:'no-store'});
  if(!response.ok)throw new Error('OFFLINE');
  const config=await response.json();
  if(config.mode==='demo')return {mode:'demo',geminiDemo:config.geminiDemo===true};
  if(config.mode!=='cloud-sandbox'||!config.url||!config.publishableKey)throw new Error('CLOUD_UNAVAILABLE');
  const {connectCloud}=await import('./cloud');
  return {mode:'cloud-sandbox',cloud:connectCloud(config.url,config.publishableKey),verificationEnabled:config.verificationEnabled===true,
   usernameAuthEnabled:config.usernameAuthEnabled===true,
   verificationProvider:config.verificationProvider==='gemini'?'gemini':'openrouter'};
 })().catch(error=>{active=undefined;throw error});
 return active;
}
