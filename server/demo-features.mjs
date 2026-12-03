import { demoLoginRewards, demoShop, demoUpgrades, landmarks, milestones } from '../shared/demo-features.mjs';
import { addNotification, demoDay } from './demo-progression.mjs';
import { updateScore } from './rules.mjs';

export function demoFeaturesView(state) {
 const stamps=state.travelStamps??{};
 const restored=state.tiles.filter(tile=>tile.restored).length;
 const found=landmarks.filter(place=>stamps[place.id]).length;
 const progress={restored,level:state.level,passport:found,'first-tree':restored,explorer:found};
 const login=state.login??{day:'',count:0};
 const claimed=login.day===demoDay();
 const slot=claimed?login.count:login.count%7+1;
 return {stamps,login:{slot,claimed},milestones:milestones.map(item=>({
  id:item.id,progress:Math.min(progress[item.id],item.target),claimed:!!state.milestoneClaims?.[item.id]
 }))};
}

export function buyDemoCard(state,id,newCard) {
 const offer=demoShop.find(item=>item.id===id);
 if(!offer)return 'INVALID_REQUEST';
 if(state.coins<offer.coins)return 'INSUFFICIENT_COINS';
 state.coins-=offer.coins;
 state.cards.push(newCard(id));
}

export function upgradeDemoCard(state,{instanceId,hammer}) {
 if(typeof hammer!=='boolean')return 'INVALID_REQUEST';
 const card=state.cards.find(item=>item.instanceId===instanceId);
 if(!card)return 'CARD_NOT_FOUND';
 if(state.level<2)return 'LEVEL_LOCKED';
 const cost=demoUpgrades[card.level-1];
 if(!cost)return 'MAX_CARD_LEVEL';
 const copies=state.cards.filter(item=>item.instanceId!==card.instanceId&&item.cardId===card.cardId&&item.q===null&&item.level===1);
 if(!hammer&&copies.length<cost.copies)return 'INSUFFICIENT_COPIES';
 if(hammer&&state.specialItems.hammer<1)return 'ITEM_REQUIRED';
 if(state.coins<cost.coins)return 'INSUFFICIENT_COINS';
 if(hammer)state.specialItems.hammer--;
 else {
  const spent=new Set(copies.slice(0,cost.copies).map(item=>item.instanceId));
  state.cards=state.cards.filter(item=>!spent.has(item.instanceId));
 }
 state.coins-=cost.coins;
 card.level++;
 state.revision++;
 updateScore(state);
}

export function claimDemoLogin(state) {
 const today=demoDay();
 if(state.login?.day===today)return 'DAILY_LOGIN_CLAIMED';
 const count=(state.login?.count??0)%7+1;
 state.login={day:today,count};
 state.coins+=demoLoginRewards[count-1];
}

export function claimMilestone(state,id) {
 const item=milestones.find(item=>item.id===id);
 if(!item)return 'INVALID_REQUEST';
 const progress=demoFeaturesView(state).milestones.find(entry=>entry.id===id);
 if(progress.claimed)return 'QUEST_ALREADY_CLAIMED';
 if(progress.progress<item.target)return 'QUEST_INCOMPLETE';
 state.milestoneClaims??={};
 state.milestoneClaims[id]=true;
 state.coins+=item.coins;
}

export function stageTravelVisit(state,id) {
 if(!landmarks.some(place=>place.id===id))return 'INVALID_REQUEST';
 const stamps=state.travelStamps??={};
 if(Object.hasOwn(stamps,id))return 'TRAVEL_STAMPED';
 const at=new Date().toISOString();
 stamps['chiang-mai']??=at;
 stamps[id]=at;
 addNotification(state,'travel-stamp',{place:id});
}
