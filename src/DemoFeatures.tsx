import { useState } from 'react';
import { Award, CalendarCheck, Check, Coins, Hammer, Landmark, MapPin, ShoppingBag, Sprout, Ticket } from 'lucide-react';
import { demoLoginRewards, demoShop, demoUpgrades, landmarks, milestones } from '../shared/demo-features.mjs';
import { cardName } from './catalog';
import type { CardId, GameState } from './catalog';
import { useGame } from './store';
import { ModelPreviewButton } from './CardPreview';
import type { OpenPreview } from './CardPreview';
import { playSound } from './soundManager';

export function DemoCardActions({game,onPreview,cloud=false}:{game:GameState;onPreview:OpenPreview;cloud?:boolean}){
 const {busy,submit}=useGame();
 const [selected,setSelected]=useState('');
 const th=game.language==='th';
 const card=game.cards.find(item=>item.instanceId===selected);
 const cost=card&&demoUpgrades[card.level-1];
 const copies=card?game.cards.filter(item=>item.instanceId!==card.instanceId&&item.cardId===card.cardId&&item.q===null&&item.level===1).length:0;
 return <div className="feature-grid">
  <section className="feature-panel">
   <h2><ShoppingBag size={20}/>{th?'ร้านการ์ด':'Card shop'}</h2>
   <p className="muted">{th?(cloud?'ราคาใน Cloud Sandbox':'ราคาในโหมด Demo'):(cloud?'Cloud Sandbox prices':'Demo prices')}</p>
   <ul className="progression-list">{demoShop.map(item=><li key={item.id} className="progression-row">
    <div><strong>{cardName(item.id as CardId,game.language)}</strong></div>
    <ModelPreviewButton id={item.id as CardId} language={game.language} onOpen={trigger=>onPreview({cardId:item.id as CardId,level:1,rotation:0},trigger)}/>
    <button className="outline" disabled={busy||game.coins<item.coins} aria-label={(th?'ซื้อ ':'Buy ')+cardName(item.id as CardId,game.language)}
      onClick={async()=>{const res=await submit('demo/shop',{cardId:item.id});if(res)playSound('card_buy')}}><Coins size={15}/>{item.coins}</button>
   </li>)}</ul>
  </section>
  <section className="feature-panel">
   <h2><Hammer size={20}/>{th?'อัปเกรดการ์ด':'Upgrade cards'}</h2>
   <p className="muted">{th?'ปลดล็อกเมื่อโลกถึงเลเวล 2 ค้อนใช้แทนการ์ดซ้ำได้':'Unlocked at world level 2. A hammer replaces duplicate cards.'}</p>
   <label className="form-field">{th?'เลือกการ์ด':'Choose a card'}
    <select value={card?.instanceId??''} onChange={event=>setSelected(event.target.value)}>
     <option value="">{th?'เลือกการ์ด':'Choose a card'}</option>
     {game.cards.map((item,index)=><option key={item.instanceId} value={item.instanceId}>{cardName(item.cardId,game.language)} · Lv. {item.level} · #{index+1}</option>)}
    </select>
   </label>
   {card&&<ModelPreviewButton id={card.cardId} language={game.language} onOpen={trigger=>onPreview(card,trigger)}/>}
   {card&&(cost?<>
    <p>{th?'เลเวล':'Level'} {card.level} → {card.level+1} · {cost.coins} Coins · {th?'การ์ดซ้ำในคลัง':'Duplicates in bag'} {copies}/{cost.copies}</p>
    <div className="feature-actions">
     <button className="primary" disabled={busy||game.level<2||game.coins<cost.coins||copies<cost.copies} onClick={async()=>{const res=await submit('demo/upgrade',{instanceId:card.instanceId,hammer:false});if(res)playSound('card_upgrade')}}>{th?'อัปเกรด':'Upgrade'}</button>
     <button className="outline" disabled={busy||game.level<2||game.coins<cost.coins||game.specialItems.hammer<1} onClick={async()=>{const res=await submit('demo/upgrade',{instanceId:card.instanceId,hammer:true});if(res)playSound('card_upgrade')}}><Hammer size={16}/>{th?'ใช้ค้อน':'Use hammer'}</button>
    </div>
   </>:<p>{th?'การ์ดถึงเลเวลสูงสุดแล้ว':'Card is at maximum level.'}</p>)}
  </section>
 </div>;
}

export function DemoMilestones({game,cloud=false}:{game:GameState;cloud?:boolean}){
 const {busy,submit,navigate}=useGame();
 const th=game.language==='th';
 const features=game.features;
 if(!features)return null;
 return <div className="feature-grid">
  <section className="feature-panel">
   <h2><CalendarCheck size={20}/>{th?'เช็กอินสะสม 7 วัน':'7-day check-in'}</h2>
   <ol className="login-days">{demoLoginRewards.map((coins,index)=><li key={coins} data-active={features.login.slot===index+1} data-claimed={index+1<features.login.slot||(features.login.claimed&&index+1===features.login.slot)}>
    <small>{th?'วัน':'Day'} {index+1}</small><strong>{coins}</strong>
   </li>)}</ol>
   <button className="primary" disabled={busy||features.login.claimed} onClick={async()=>{const res=await submit('demo/login/claim',{});if(res)playSound('quest_claim')}}>{features.login.claimed?(th?'เช็กอินวันนี้แล้ว':'Checked in today'):(th?'เช็กอินรับเหรียญ':'Claim check-in Coins')}</button>
  </section>
  {(['world','travel','badge'] as const).map(group=><section key={group} className="feature-panel">
   <h2>{group==='badge'?<Award size={20}/>:group==='world'?<Sprout size={20}/>:<Landmark size={20}/>}
    {group==='badge'?(th?'ความสำเร็จ':'Achievements'):group==='world'?(th?'เควสต์โลก':'World quests'):(th?'เควสต์ท่องเที่ยว':'Travel quests')}</h2>
   <ul className="progression-list">{milestones.filter(quest=>quest.group===group&&(!cloud||quest.id!=='explorer')).map(quest=>{
    const progress=features.milestones.find(item=>item.id===quest.id);
    if(!progress)return null;
    return <li key={quest.id} className="progression-row">
     <div><strong>{th?quest.th:quest.en}</strong><p>{progress.progress} / {quest.target}</p></div>
     <button className="outline" disabled={busy||progress.claimed||progress.progress<quest.target} onClick={async()=>{const res=await submit('demo/milestones/claim',{id:quest.id});if(res)playSound('quest_claim')}}>
      {progress.claimed?<><Check size={16}/>{th?'รับแล้ว':'Claimed'}</>:quest.coins?<>+{quest.coins} Coins</>:<><Award size={16}/>{th?'รับตรา':'Claim badge'}</>}
     </button>
    </li>;
   })}</ul>
   {group==='travel'&&<button className="text-button" onClick={()=>navigate('travel')}><MapPin size={16}/>{th?'เปิดสมุดเดินทาง':'Open travel passport'}</button>}
  </section>)}
 </div>;
}

export function DemoTravel({game,cloud=false}:{game:GameState;cloud?:boolean}){
 const {busy,submit,navigate}=useGame();
 const th=game.language==='th';
 const stamps=game.features?.stamps??{};
 const format=new Intl.DateTimeFormat(th?'th-TH':'en-GB',{dateStyle:'medium',timeZone:'Asia/Bangkok'});
 return <section className="room">
  <div className="room-heading"><h1>{th?'สมุดเดินทางเชียงใหม่':'Chiang Mai passport'}</h1></div>
  <p className="muted">{cloud?(th?'การเยือนใน Sandbox เป็นการจำลองตาม Demo ไม่ตรวจ GPS และไม่กระทบ EP':'Sandbox visits are staged Demo actions. GPS is not checked and scan EP is unaffected.'):(th?'Demo ใช้สถานการณ์จัดฉากสำหรับปลดตรา ระบบจะไม่ขอตำแหน่งหรือเพิ่มแต้มจากการสแกน':'Demo uses staged visits to unlock stamps. Your location and scan EP are unaffected.')}</p>
  <div className="feature-grid">{landmarks.map(place=><article className="feature-panel destination" data-stamped={!!stamps[place.id]} key={place.id}>
   <span className="location-stamp"><Landmark size={26}/></span>
   <h2>{th?place.th:place.en}</h2>
   <p>{stamps[place.id]?format.format(new Date(stamps[place.id])):`${place.radius.toLocaleString()} m`}</p>
   <button className="outline" disabled={busy||!!stamps[place.id]} onClick={async()=>{const res=await submit('demo/travel/visit',{place:place.id});if(res){playSound('passport_stamp');playSound('mascot_elephant_cheer')}}}>
    {stamps[place.id]?<><Check size={16}/>{th?'ได้รับตราแล้ว':'Stamped'}</>:<><MapPin size={16}/>{th?'ทดลองเยือน':'Try staged visit'}</>}
   </button>
  </article>)}</div>
  {stamps['chiang-mai']&&<button className="primary" onClick={()=>navigate('spin')}><Ticket size={18}/>{th?'ไปเลือกวงล้อ':'Choose a wheel'}</button>}
 </section>;
}
