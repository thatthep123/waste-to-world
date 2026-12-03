const questDefinitions={
 spin:{target:1,coins:25},
 place:{target:1,coins:25},
 restore:{target:2,coins:40},
 scan:{target:1,coins:40}
};
const dateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'});
export const demoDay=()=>dateFormatter.format();
const questIds=gemini=>['spin','place',gemini?'scan':'restore'];

export function progressionView(state,gemini){
 const date=demoDay();
 const saved=state.dailyQuests?.date===date?state.dailyQuests.entries:{};
 return {
  dailyQuests:{date,entries:questIds(gemini).map(id=>({
   id,...questDefinitions[id],progress:saved[id]?.progress??0,claimed:saved[id]?.claimed??false
  }))},
  notifications:state.notifications??[]
 };
}

export function addNotification(state,kind,details){
 const notification={id:randomUUID(),kind,...details,at:new Date().toISOString(),read:false};
 state.notifications=[notification,...(state.notifications??[])].slice(0,30);
}

export function advanceQuest(state,gemini,id,count){
 if(!questIds(gemini).includes(id)||count<=0)return;
 const date=demoDay();
 if(state.dailyQuests?.date!==date)state.dailyQuests={date,entries:{}};
 const entry=state.dailyQuests.entries[id]??={progress:0,claimed:false};
 const {target}=questDefinitions[id];
 if(entry.progress>=target)return;
 entry.progress=Math.min(target,entry.progress+count);
 if(entry.progress===target)addNotification(state,'quest-ready',{quest:id});
}

export function claimQuest(state,gemini,id,date){
 if(!questIds(gemini).includes(id))return 'INVALID_REQUEST';
 if(date!==demoDay())return 'QUEST_DAY_CHANGED';
 const entry=state.dailyQuests?.date===date?state.dailyQuests.entries[id]:null;
 if(!entry||entry.progress<questDefinitions[id].target)return 'QUEST_INCOMPLETE';
 if(entry.claimed)return 'QUEST_ALREADY_CLAIMED';
 entry.claimed=true;
 state.coins+=questDefinitions[id].coins;
}

export function readNotification(state,id){
 if(id!==undefined&&!(state.notifications??[]).some(item=>item.id===id))return 'NOTIFICATION_NOT_FOUND';
 for(const item of state.notifications??[])if(id===undefined||item.id===id)item.read=true;
}
import { randomUUID } from 'node:crypto';
