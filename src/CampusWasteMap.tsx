import { useState } from 'react';
import { ArrowLeft, ArrowUpRight, Building2, Camera, MapPin, Navigation } from 'lucide-react';
import type { Language } from './catalog';
import { WasteBinIcon, wasteBins } from './WasteBin';
import type { BinCategory } from './WasteBin';
import { playSound } from './soundManager';

const source='https://storymaps.arcgis.com/stories/36a94af84b79456ba91d95401994203d';
const categories=Object.keys(wasteBins) as BinCategory[];
const categoryNames:Record<BinCategory,[string,string]>={
 food:['Food waste','เศษอาหาร'],recyclable:['Recycling','รีไซเคิล'],general:['General waste','ขยะทั่วไป'],hazardous:['Hazardous waste','ขยะอันตราย']
};
type Stop={id:string;floor?:number;confirmed:BinCategory[];unverified:BinCategory[]};
type Building={id:string;name:[string,string];pin:[string,string];directions:string;stops:Stop[]};
const buildings:Building[]=[
 {id:'ilc',name:['Innovation Learning Center (ILC)','อาคารศูนย์นวัตกรรมการเรียนรู้ (ILC)'],pin:['31%','46%'],
  directions:'https://maps.app.goo.gl/9UmwrVmWWsbxa8N49',stops:[{id:'ilc',confirmed:['recyclable'],unverified:['general']}]},
 {id:'canteen',name:['CMU Food Center','ศูนย์อาหาร มช.'],pin:['69%','55%'],
  directions:'https://maps.app.goo.gl/ToeAUU76rmFWvNRv8',stops:[
   {id:'canteen-1',floor:1,confirmed:['general'],unverified:['recyclable']},
   {id:'canteen-2',floor:2,confirmed:['general','recyclable'],unverified:[]}
  ]}
];
const hasBin=(stop:Stop,category:BinCategory)=>stop.confirmed.includes(category)||stop.unverified.includes(category);

export default function CampusWasteMap({language,initialCategory,onBack}:{language:Language;initialCategory:BinCategory|null;onBack:()=>void}){
 const th=language==='th',index=th?1:0;
 const t=(en:string,thai:string)=>th?thai:en;
 const [category,setCategory]=useState(initialCategory);
 const [selection,setSelection]=useState<{building:string;stop?:string}>();
 const matches=buildings.filter(building=>!category||building.stops.some(stop=>hasBin(stop,category)));
 const building=matches.find(item=>item.id===selection?.building)??
  (category?matches.find(item=>item.stops.some(stop=>stop.confirmed.includes(category))):undefined)??matches[0];
 const stops=building?.stops.filter(stop=>!category||hasBin(stop,category))??[];
 const stop=stops.find(item=>item.id===selection?.stop)??
  (category?stops.find(item=>item.confirmed.includes(category)):undefined)??stops[0];
 function chooseCategory(next:BinCategory|null){
  playSound('map_pin_tap');
  setCategory(next);
  setSelection(undefined);
 }
 return <section className="room campus-waste" aria-labelledby="campus-waste-title">
  <button className="text-button" onClick={()=>{playSound('ui_tap');onBack()}}><ArrowLeft size={17} aria-hidden="true"/>{t('Back to Scan','กลับไปหน้าสแกน')}</button>
  <h1 id="campus-waste-title">{t('Find a waste bin','หาถังขยะ')}</h1>
  <p className="muted">{t('Chiang Mai University · ILC and Food Center','มหาวิทยาลัยเชียงใหม่ · อาคาร ILC และศูนย์อาหาร')}</p>
  <div className="campus-bin-filters" role="group" aria-label={t('Filter by waste category','กรองตามประเภทขยะ')}>
   <button className="outline" aria-pressed={category===null} onClick={()=>chooseCategory(null)}>{t('All','ทั้งหมด')}</button>
   {categories.map(id=>{
    const Icon=wasteBins[id].symbol;
    return <button className="outline campus-bin-accent" data-category={id} key={id} aria-pressed={category===id} onClick={()=>chooseCategory(id)}>
     <Icon size={17} aria-hidden="true"/>{categoryNames[id][index]}
    </button>;
   })}
  </div>
  <div className="campus-map-stage" role="group" aria-label={t('Campus diagram','แผนผังมหาวิทยาลัย')}>
   <span className="campus-map-caption">{t('Campus diagram · open directions for navigation','แผนผังโดยสังเขป · ใช้ปุ่มเปิดเส้นทางเพื่อนำทาง')}</span>
   {matches.map(item=><button key={item.id} className="campus-map-pin" style={{left:item.pin[0],top:item.pin[1]}}
    aria-pressed={building?.id===item.id} aria-label={item.name[index]} onClick={()=>{playSound('map_pin_tap');setSelection({building:item.id})}}>
    <MapPin size={26} aria-hidden="true"/><span>{item.id==='ilc'?'ILC':item.name[index]}</span>
   </button>)}
  </div>
  {building&&stop?<div className="campus-map-detail" key={stop.id}>
   <h2><Building2 size={20} aria-hidden="true"/>{building.name[index]}</h2>
   {building.stops.length>1&&<div className="segmented" role="group" aria-label={t('Select floor','เลือกชั้น')}>
    {building.stops.map(item=><button key={item.id} aria-pressed={stop.id===item.id}
     onClick={()=>{playSound('map_pin_tap');setSelection({building:building.id,stop:item.id})}} disabled={!!category&&!hasBin(item,category)}>
     {t('Floor','ชั้น')} {item.floor}
    </button>)}
   </div>}
   <ul className="campus-bin-list" role="list">
    {categories.filter(id=>hasBin(stop,id)).map(id=><li key={id} data-category={id} className="campus-bin-accent">
     <WasteBinIcon category={id}/>
     <div><strong>{categoryNames[id][index]}</strong><small>{stop.confirmed.includes(id)?
      t('Label visible in survey photo','เห็นป้ายในภาพสำรวจ'):t('Bin color seen · check the label on site','เห็นสีถัง · โปรดตรวจป้ายที่จุดจริง')}</small></div>
    </li>)}
   </ul>
   <div className="campus-map-actions">
    <a className="primary" href={building.directions} target="_blank" rel="noopener noreferrer" onClick={()=>playSound('map_pin_tap')}><Navigation size={18} aria-hidden="true"/>{t('Open directions','เปิดเส้นทาง')}</a>
    <a className="outline" href={source} target="_blank" rel="noopener noreferrer" onClick={()=>playSound('ui_tap')}><Camera size={17} aria-hidden="true"/>{t('Survey photos','ภาพจากการสำรวจ')}<ArrowUpRight size={14} aria-hidden="true"/></a>
   </div>
   {stop.floor&&<p className="muted">{t('Directions lead to the building. Use the floor shown above once you arrive.','แผนที่นำทางถึงอาคาร เมื่อถึงแล้วให้ไปชั้นที่เลือกไว้ด้านบน')}</p>}
  </div>:<p className="campus-map-detail" role="status">{t('The survey has no recorded bin for this category in these buildings.','ข้อมูลสำรวจยังไม่พบถังประเภทนี้ในสองอาคาร')}</p>}
  <p className="campus-map-credit muted">{t('Survey by Camt six seven','สำรวจโดยทีม Camt six seven')} · <a href={source} target="_blank" rel="noopener noreferrer">ArcGIS StoryMap</a></p>
 </section>;
}
