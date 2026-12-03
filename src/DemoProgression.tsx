import { useEffect, useState } from 'react';
import { Bell, Check, ClipboardList, Coins } from 'lucide-react';
import type { GameState, Language, QuestId } from './catalog';
import { useGame } from './store';
import { DemoMilestones } from './DemoFeatures';
import { landmarks } from '../shared/demo-features.mjs';
import { playSound } from './soundManager';
import { runtime } from './runtime';

const questLabels:Record<QuestId,[string,string]>={
 spin:['Spin the Eco Wheel once','หมุนวงล้อรักษ์โลก 1 ครั้ง'],
 place:['Place one card','วางการ์ด 1 ใบ'],
 restore:['Restore two new tiles','ฟื้นฟูช่องใหม่ 2 ช่อง'],
 scan:['Sort waste correctly once','คัดแยกขยะถูก 1 ครั้ง']
};
const label=(id:QuestId,language:Language)=>questLabels[id][language==='th'?1:0];

export function DailyQuests({game,cloud=false}:{game:GameState;cloud?:boolean}){
 const {busy,submit}=useGame();
 const [scanQuestEnabled,setScanQuestEnabled]=useState(false);
 const daily=game.dailyQuests;
 const th=game.language==='th';
 useEffect(()=>{
  if(!cloud)return;
  let active=true;
  void runtime().then(async current=>{
   if(!current.cloud||!current.verificationEnabled)return;
   const account=await current.cloud.account();
   if(active)setScanQuestEnabled(!account.isGuest&&account.verified);
  }).catch(()=>undefined);
  return()=>{active=false};
 },[cloud]);
 if(!daily)return null;
 const entries=daily.entries.filter(quest=>!cloud||quest.id!==(scanQuestEnabled?'restore':'scan'));
 return <section className="room narrow">
  <div className="room-heading"><div className="section-caption"><ClipboardList size={16}/>{cloud?'Cloud Sandbox':th?'โหมดทดสอบ':'Demo mode'}</div>
   <h1>{th?'เควสต์รายวัน':'Daily quests'}</h1></div>
  <ul className="progression-list">{entries.map(quest=>{
   const title=label(quest.id,game.language);
   return <li className="progression-row" key={quest.id}>
    <div><strong>{title}</strong>
     <div className="quest-progress">
      <progress aria-label={title} value={quest.progress} max={quest.target}/>
      <span>{quest.progress} / {quest.target}</span>
     </div>
    </div>
    <button className="outline" disabled={busy||quest.claimed||quest.progress<quest.target}
     aria-label={(quest.claimed?(th?'รับแล้ว ':'Claimed '):(th?'รับรางวัล ':'Claim reward '))+title}
     onClick={async()=>{const res=await submit('demo/quests/claim',{quest:quest.id,date:daily.date});if(res)playSound('quest_claim')}}>
     {quest.claimed?<><Check size={15}/>{th?'รับแล้ว':'Claimed'}</>:<><Coins size={15}/>+{quest.coins}</>}
    </button>
   </li>;
  })}</ul>
  <p className="muted quest-reset">{th?'เควสต์รีเซ็ตตอนเที่ยงคืนเวลาไทย':'Quests reset at midnight Thailand time.'}</p>
  <DemoMilestones game={game} cloud={cloud}/>
 </section>;
}

export function NotificationCenter({game}:{game:GameState}){
 const {submit,navigate,busy}=useGame();
 const notifications=game.notifications??[];
 const th=game.language==='th';
 const date=new Intl.DateTimeFormat(game.language,{dateStyle:'short',timeStyle:'short'});
 const hasUnread=notifications.some(item=>!item.read);
 useEffect(()=>{
  if(hasUnread)playSound('notif_ping');
 },[hasUnread]);
 return <section className="room narrow">
  <div className="room-heading"><h1>{th?'การแจ้งเตือน':'Notifications'}</h1>
   {hasUnread&&<button className="text-button" disabled={busy}
    onClick={async()=>{const res=await submit('demo/notifications/read',{});if(res)playSound('ui_confirm')}}>{th?'อ่านทั้งหมดแล้ว':'Mark all read'}</button>}
  </div>
  {notifications.length===0?<p className="muted">{th?'ยังไม่มีการแจ้งเตือน':'No notifications yet.'}</p>
  :<ul className="progression-list">{notifications.map(item=>{
   const place=item.kind==='travel-stamp'?landmarks.find(value=>value.id===item.place):undefined;
   const socialText=item.kind==='social'&&({request:['Friend request','คำขอเป็นเพื่อน'],accepted:['Friend request accepted','ตอบรับเป็นเพื่อนแล้ว'],like:['Someone liked your world','มีคนถูกใจโลกของคุณ']}[item.event]);
   const title=item.kind==='quest-ready'?(th?'เควสต์พร้อมรับรางวัล':'Quest reward ready')
    :item.kind==='travel-stamp'?(th?'ได้รับตราประทับ':'Passport stamp earned')
    :item.kind==='social'?(socialText&&socialText[th?1:0])
    :item.verdict==='verified_correct'?(th?'สแกนแล้ว แยกถูก':'Scan complete. Sorted correctly.')
    :item.verdict==='verified_incorrect'?(th?'สแกนแล้ว ทิ้งผิดถัง':'Scan complete. Wrong bin.')
    :(th?'สแกนแล้ว หลักฐานไม่พอ':'Scan complete. Evidence unclear.');
   return <li key={item.id} className="progression-row notification-row" data-unread={!item.read}>
    <Bell size={18} aria-hidden="true"/>
    <div>
     <strong>{title}</strong>
     <p>{item.kind==='quest-ready'?label(item.quest,game.language):item.kind==='travel-stamp'?(th?place?.th:place?.en):item.kind==='social'?item.name:'+'+item.awardedEp+' EP'}</p>
     <small><time dateTime={item.at}>{date.format(new Date(item.at))}</time>{!item.read&&(th?' · ยังไม่อ่าน':' · Unread')}</small>
    </div>
    {item.kind==='quest-ready'&&<button className="text-button" onClick={()=>navigate('quests')}>{th?'ดูเควสต์':'View quests'}</button>}
    {item.kind==='travel-stamp'&&<button className="text-button" onClick={()=>navigate('travel')}>{th?'ดูสมุดเดินทาง':'View passport'}</button>}
    {item.kind==='social'&&<button className="text-button" onClick={()=>navigate('social')}>{th?'ดูชุมชน':'View community'}</button>}
    {!item.read&&<button className="outline" disabled={busy} aria-label={th?'ทำเครื่องหมายว่าอ่านแล้ว':'Mark as read'}
     onClick={async()=>{const res=await submit('demo/notifications/read',{id:item.id});if(res)playSound('ui_confirm')}}><Check size={16}/></button>}
   </li>;
  })}</ul>}
 </section>;
}
