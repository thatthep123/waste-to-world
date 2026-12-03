import { useEffect, useState } from 'react';
import { Leaf } from 'lucide-react';
import type { ImpactSummary, Language, WasteCategory, WasteHistoryEntry } from './catalog';
import { runtime } from './runtime';
import WasteHistory, { wasteCategoryLabels } from './WasteHistory';

const categories=Object.keys(wasteCategoryLabels) as WasteCategory[];

export default function Impact({language, demo, signedIn, demoImpact, wasteHistory, openSettings}: {
 language: Language; demo: boolean; signedIn:boolean; demoImpact?:ImpactSummary; wasteHistory?:WasteHistoryEntry[]; openSettings: () => void;
}) {
 const [cloudResult,setResult]=useState<ImpactSummary|string>();
 const [cloudHistory,setCloudHistory]=useState<WasteHistoryEntry[]|null>();
 const result=demo?(signedIn?(demoImpact??{verifiedActions:0,decided:0,byCategory:{}}):'SIGN_IN_REQUIRED'):cloudResult;
 const [attempt,setAttempt]=useState(0);
 const th=language==='th';
 const format=new Intl.NumberFormat(language);
 const percentage=new Intl.NumberFormat(language,{style:'percent',maximumFractionDigits:1});
 useEffect(()=>{
  if(demo)return;
  let active=true;
  void runtime().then(async ({cloud})=>{
   if(!cloud)throw new Error('FEATURE_PENDING');
   const impact=await cloud.impact();
   if(active)setResult(impact);
   return cloud.wasteHistory();
  }).then(data=>{if(active)setCloudHistory(data)}).catch(error=>{
   if(active)setCloudHistory(null);
   if(active)setResult(error instanceof Error?error.message:'CLOUD_UNAVAILABLE');
  });
  return ()=>{active=false};
 },[demo,attempt]);

 return <section className="room narrow" aria-labelledby="impact-title">
  <div className="room-heading">
   <div className="section-caption"><Leaf size={16}/>{demo?'Demo':th?'ส่วนตัว':'Private'}</div>
   <h1 id="impact-title">{th?'ผลกระทบจากการคัดแยก':'Environmental impact'}</h1>
  </div>
  {demo&&signedIn&&<p className="muted">{th?'สถิตินับผลที่ Gemini ตัดสินได้ตั้งแต่เริ่มใช้บัญชีนี้':'Statistics count scans Gemini could decide since you started using this account.'}</p>}
  {result===undefined?<p role="status">{th?'กำลังโหลดสถิติ…':'Loading impact…'}</p>
  :result==='SIGN_IN_REQUIRED'?<>
   <p className="muted">{th?'เข้าสู่ระบบเพื่อดูสถิติการคัดแยกและประวัติส่วนตัว':'Sign in to view your private sorting statistics and history.'}</p>
   <button className="primary waste-history-link" onClick={openSettings}>{th?'เข้าสู่ระบบหรือสมัครสมาชิก':'Sign in or register'}</button>
  </>
  :result==='IMPACT_ACCOUNT_REQUIRED'?<>
   <p className="muted">{th?'ยืนยันอีเมลเพื่อดูสถิติส่วนตัว':'Verify your email to view your private impact.'}</p>
   <button className="primary" onClick={openSettings}>{th?'ไปที่การตั้งค่า':'Open settings'}</button>
  </>:typeof result==='string'?<>
   <p role="status" className="muted">{result==='FEATURE_PENDING'
    ?(th?'ฐานข้อมูลนี้ยังไม่เปิดสถิติ':'Impact is unavailable on this database.')
    :(th?'โหลดสถิติไม่ได้':'Could not load impact.')}</p>
   <button className="text-button" onClick={()=>{setResult(undefined);setAttempt(n=>n+1)}}>{th?'ลองอีกครั้ง':'Try again'}</button>
  </>:<>
   <dl className="impact-stats">
    <div className="stat-line"><dt>{th?'จำนวนผลที่ตัดสินได้':'Decided scans'}</dt><dd>{format.format(result.decided)}</dd></div>
    <div className="stat-line"><dt>{th?'กิจกรรมคัดแยกถูกที่ยืนยันแล้ว':'Verified eco actions'}</dt><dd>{format.format(result.verifiedActions)}</dd></div>
    <div className="stat-line"><dt>{th?'ทิ้งผิดถัง':'Wrong bin'}</dt><dd>{format.format(result.decided-result.verifiedActions)}</dd></div>
    <div className="stat-line"><dt>{th?'อัตราการคัดแยกถูก':'Correct sorting rate'}</dt><dd>{result.decided
     ?percentage.format(result.verifiedActions/result.decided)
     :(th?'ยังไม่มีข้อมูล':'No data yet')}</dd></div>
   </dl>
   <h2>{th?'แยกถูกตามประเภทขยะ':'Correctly sorted by category'}</h2>
   <dl className="impact-stats">{categories.map(id=><div className="stat-line" key={id}>
    <dt>{wasteCategoryLabels[id][th?1:0]}</dt><dd>{format.format(result.byCategory[id]??0)}</dd>
   </div>)}</dl>
   {(demo||cloudHistory)&&<WasteHistory entries={(demo?wasteHistory:cloudHistory)??[]} language={language}/>}
  </>}
 </section>;
}
