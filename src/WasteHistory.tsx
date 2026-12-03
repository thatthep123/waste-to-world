import { useState } from 'react';
import { Check, CircleHelp, ClipboardList, TriangleAlert } from 'lucide-react';
import type { Language, WasteCategory, WasteHistoryEntry } from './catalog';
import { wasteItemCode, wasteItems } from '../shared/waste-items.mjs';

export const wasteCategoryLabels:Record<WasteCategory,[string,string]>={
 food:['Food waste','เศษอาหาร'],recyclable:['Recyclable waste','ขยะรีไซเคิล'],general:['General waste','ขยะทั่วไป'],
 hazardous:['Hazardous waste','ขยะอันตราย'],unknown:['Unidentified waste','ไม่ทราบประเภทขยะ']
};
const categories=Object.keys(wasteCategoryLabels) as WasteCategory[];
const status={
 verified_correct:{icon:Check,labels:['Sorted correctly','แยกถูก']},
 verified_incorrect:{icon:TriangleAlert,labels:['Wrong bin','ผิดถัง']},
 inconclusive:{icon:CircleHelp,labels:['Unclear','หลักฐานไม่พอ']}
};

export default function WasteHistory({entries,language}:{entries:WasteHistoryEntry[];language:Language}){
 const [filter,setFilter]=useState<WasteCategory|'all'>('all');
 const th=language==='th',index=th?1:0;
 const date=new Intl.DateTimeFormat(th?'th-TH':'en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'});
 const visible=filter==='all'?entries:entries.filter(entry=>entry.category===filter);
 return <section className="waste-history" aria-labelledby="waste-history-title">
  <h2 id="waste-history-title"><ClipboardList size={20} aria-hidden="true"/>{th?'ประวัติการทิ้งขยะ':'Waste disposal history'}</h2>
  <p className="muted">{th?'ประวัติส่วนตัวแสดงได้สูงสุด 100 ผลสแกนล่าสุด เริ่มบันทึกตั้งแต่อัปเดตนี้':'Your private history shows up to 100 recent scans recorded since this update.'}</p>
  {entries.length===0?<p className="waste-history-empty">{th?'ยังไม่มีประวัติ ลองสแกนคลิปการคัดแยกขยะจากหน้า Scan':'No history yet. Record and verify a sorting video from Scan.'}</p>:<>
   <label className="form-field">{th?'กรองตามประเภทขยะ':'Filter by waste category'}
    <select value={filter} onChange={event=>setFilter(event.target.value as typeof filter)}>
     <option value="all">{th?'ทุกประเภท':'All categories'}</option>
     {categories.map(id=><option key={id} value={id}>{wasteCategoryLabels[id][index]}</option>)}
    </select>
   </label>
   {visible.length===0?<p className="waste-history-empty">{th?'ไม่มีประวัติสำหรับประเภทนี้':'No scans in this category.'}</p>:
    <ul className="progression-list" role="list">{visible.map(entry=>{
     const code=wasteItemCode(entry.category,entry.itemCode);
     const names=code?wasteItems[entry.category as keyof typeof wasteItems] as Record<string,string[]>:undefined;
     const item=code?names?.[code]?.[index]:undefined;
     const {icon:Icon,labels}=status[entry.verdict];
     return <li className="progression-row waste-history-row" key={entry.id} data-verdict={entry.verdict}>
      <div>
       <strong>{item??wasteCategoryLabels[entry.category][index]}</strong>
       {item&&<small>{wasteCategoryLabels[entry.category][index]}</small>}
       <time dateTime={entry.at}>{date.format(new Date(entry.at))}</time>
       {entry.verdict==='verified_incorrect'&&entry.binCategory&&entry.binCategory!=='unknown'&&<small>{th?'ถังที่ใช้':'Bin used'} · {wasteCategoryLabels[entry.binCategory][index]}</small>}
      </div>
      <span className="waste-history-verdict"><span><Icon size={15} aria-hidden="true"/>{labels[index]}</span><strong>+{entry.awardedEp} EP</strong></span>
     </li>;
    })}</ul>}
  </>}
 </section>;
}
