import { useId, useRef } from 'react';
import { BookOpen, Check, Lightbulb, X } from 'lucide-react';
import type { Language } from './catalog';
import { WasteBinIcon, wasteBins } from './WasteBin';
import type { BinCategory } from './WasteBin';
import { playSound } from './soundManager';

type GuideEntry={title:string;examples:string[];disposal:string};
const guide:Record<BinCategory,Record<Language,GuideEntry>>={
 food:{
  th:{title:'ขยะอาหารและขยะอินทรีย์',examples:['เศษข้าว','เปลือกผลไม้','กระดูก','เศษผัก'],disposal:'ทิ้งเศษอาหารลงถังสีเขียว หากทำได้ให้สะเด็ดน้ำออกก่อนทิ้ง'},
  en:{title:'Food and organic waste',examples:['Leftover rice','Fruit peels','Bones','Vegetable scraps'],disposal:'Put food scraps in the green bin. Drain excess liquid first when possible.'}
 },
 recyclable:{
  th:{title:'ขยะรีไซเคิล',examples:['ขวดพลาสติก','กระป๋อง','กระดาษ','ขวดแก้ว'],disposal:'เทของเหลวออก ล้างภาชนะและผึ่งให้แห้งก่อนทิ้งลงถังสีเหลือง'},
  en:{title:'Recyclable waste',examples:['Plastic bottles','Cans','Paper','Glass bottles'],disposal:'Empty, rinse, and dry containers before putting them in the yellow bin.'}
 },
 general:{
  th:{title:'ขยะทั่วไป',examples:['ซองขนม','กล่องโฟมเปื้อนอาหาร','กระดาษทิชชูใช้แล้ว'],disposal:'ทิ้งขยะที่รีไซเคิลหรือทำปุ๋ยไม่ได้ลงถังสีน้ำเงิน'},
  en:{title:'General waste',examples:['Snack wrappers','Food-stained foam boxes','Used tissues'],disposal:'Put waste that cannot be recycled or composted in the blue bin.'}
 },
 hazardous:{
  th:{title:'ขยะอันตราย',examples:['ถ่านไฟฉาย','แบตเตอรี่','หลอดไฟ','กระป๋องสเปรย์'],disposal:'เก็บแยกจากขยะอื่น ห้ามแกะหรือทำให้แตก แล้วนำไปยังจุดรับขยะอันตราย'},
  en:{title:'Hazardous waste',examples:['Dry-cell batteries','Rechargeable batteries','Light bulbs','Aerosol cans'],disposal:'Keep it separate. Do not dismantle or break it. Take it to a designated hazardous waste collection point.'}
 }
};
const categories=Object.keys(guide) as BinCategory[];
const tips={
 th:['เทของเหลวออกก่อนทิ้ง','ล้างภาชนะและผึ่งให้แห้งก่อนรีไซเคิล','ดูป้ายบนถังเพื่อยืนยันประเภทขยะ'],
 en:['Empty liquids before disposal','Rinse and dry containers before recycling','Check the bin label for the accepted waste type']
};

export default function SortingGuide({language}:{language:Language}){
 const dialog=useRef<HTMLDialogElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const content=useRef<HTMLDivElement>(null);
 const titleId=useId();
 const th=language==='th';
 const title=th?'คู่มือแยกขยะ':'Waste sorting guide';
 const closeLabel=th?'ปิดคู่มือ':'Close guide';
 function openGuide(){
  playSound('ui_modal_open');
  dialog.current?.showModal();
  if(content.current)content.current.scrollTop=0;
 }
 return <>
  <button ref={trigger} type="button" className="outline sorting-guide-trigger" aria-haspopup="dialog" onClick={openGuide}>
   <BookOpen size={17} aria-hidden="true"/>{title}
  </button>
  <dialog ref={dialog} className="sorting-guide-dialog" aria-labelledby={titleId} onClose={()=>{playSound('ui_modal_close');trigger.current?.focus();}}>
   <header className="sorting-guide-header">
    <span className="sorting-guide-badge" aria-hidden="true"><BookOpen size={21}/></span>
    <h2 id={titleId}>{title}</h2>
    <button type="button" className="outline dialog-close-x" data-testid="sorting-guide-close" aria-label={closeLabel} title={closeLabel} autoFocus onClick={()=>dialog.current?.close()}>
     <X size={21} aria-hidden="true"/>
    </button>
   </header>
   <div className="sorting-guide-content" ref={content} tabIndex={0} role="region" aria-label={th?'ข้อมูลประเภทขยะ':'Waste categories'}>
    <div className="sorting-guide-cards">
     {categories.map(category=>{
      const entry=guide[category][language];
      const color=wasteBins[category].color[th?1:0];
      return <section className="sorting-guide-card" data-category={category} key={category}>
       <div className="sorting-guide-card-heading">
        <WasteBinIcon category={category}/>
        <div><h3>{entry.title}</h3><span>{th?'ถัง'+color:color+' bin'}</span></div>
       </div>
       <div>
        <h4>{th?'ตัวอย่างขยะ':'Examples'}</h4>
        <ul className="sorting-guide-examples" role="list">{entry.examples.map(item=><li key={item}>{item}</li>)}</ul>
       </div>
       <div className="sorting-guide-disposal">
        <h4>{th?'วิธีทิ้ง':'How to dispose'}</h4>
        <p>{entry.disposal}</p>
       </div>
      </section>;
     })}
    </div>
    <section className="sorting-guide-tips">
     <h3><Lightbulb size={17} aria-hidden="true"/>{th?'ก่อนทิ้งขยะ':'Before you throw it away'}</h3>
     <ul role="list">{tips[language].map(tip=><li key={tip}><Check size={15} aria-hidden="true"/>{tip}</li>)}</ul>
    </section>
   </div>
  </dialog>
 </>;
}
