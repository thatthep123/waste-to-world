import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Language } from './catalog';
import { runtime } from './runtime';

export default function CloudAccount({language,onChanged,loginOnly=false}:{language:Language;onChanged:()=>Promise<unknown>;loginOnly?:boolean}){
 const th=language==='th';
 const [account,setAccount]=useState<{isGuest:boolean;verified:boolean}>();
 const [unavailable,setUnavailable]=useState(false);
 const [mode,setMode]=useState<'link'|'login'|'register'>(loginOnly?'login':'link'),[email,setEmail]=useState(''),[token,setToken]=useState('');
 const [pending,setPending]=useState(false),[busy,setBusy]=useState(false),[replaceGuest,setReplaceGuest]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{
  if(loginOnly)return;
  let active=true;
  void runtime().then(r=>r.cloud?.account()).then(result=>{if(active)setAccount(result)}).catch(()=>{if(active)setUnavailable(true)});
  return ()=>{active=false};
 },[loginOnly]);
 const requireGuestConfirmation=mode==='login'&&account?.isGuest===true;
 async function action(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  setBusy(true);setMessage('');
  try{
   const {cloud}=await runtime();
   if(!cloud)throw new Error('CLOUD_UNAVAILABLE');
   if(!pending){
    if(requireGuestConfirmation&&!replaceGuest)return;
    await (mode==='link'?cloud.link(email.trim()):cloud.sendLogin(email.trim(),mode==='register'));
    setPending(true);
    setMessage(th?'ตรวจอีเมลและกรอกรหัส หรือเปิดลิงก์ในเบราว์เซอร์นี้':'Check your email. Enter the code or open the link in this browser.');
   }else{
    await cloud.confirm(email.trim(),token.trim(),mode==='link'?'link':'login');
    setAccount(await cloud.account());setPending(false);setToken('');setReplaceGuest(false);
    await onChanged();
    setMessage(th?'ยืนยันบัญชีแล้ว':'Account verified.');
   }
  }catch(error){
   const invalid=error instanceof Error&&error.message==='INVALID_OTP';
   setMessage(invalid?(th?'รหัสไม่ถูกต้องหรือหมดอายุ':'The code is invalid or expired.'):(th?'ดำเนินการกับบัญชีไม่สำเร็จ ตรวจอีเมลหรือการตั้งค่า sandbox':'Account action failed. Check the email and sandbox settings.'));
  }finally{setBusy(false)}
 }
 function choose(next:'link'|'login'|'register'){setMode(next);setToken('');setPending(false);setReplaceGuest(false);setMessage('');}
 if(unavailable)return <p role="alert">{th?"ตรวจบัญชีไม่สำเร็จ รีโหลดแล้วลองใหม่":"Could not check your account. Reload and try again."}</p>;
 if(!loginOnly&&!account)return <p className="muted">{th?'กำลังตรวจบัญชี…':'Checking account…'}</p>;
 return <section className="account-panel">
  <h2>{loginOnly?(mode==='register'?(th?'สมัครสมาชิก':'Create your account'):(th?'เข้าบัญชีเดิม':'Sign into existing account')):account?.isGuest?(th?'บัญชี Guest':'Guest account'):(th?'บัญชีออนไลน์':'Online account')}</h2>
  {(loginOnly||account?.isGuest)?<>
  {loginOnly&&<div className="segmented">
   <button type="button" disabled={busy} aria-pressed={mode==='login'} onClick={()=>choose('login')}>{th?'เข้าสู่ระบบ':'Sign in'}</button>
   <button type="button" disabled={busy} aria-pressed={mode==='register'} onClick={()=>choose('register')}>{th?'สมัครสมาชิก':'Register'}</button>
  </div>}
  {!loginOnly&&<><div className="segmented">
   <button aria-pressed={mode==='link'} onClick={()=>choose('link')}>{th?'ผูกอีเมลกับเซฟนี้':'Link email to this save'}</button>
   <button aria-pressed={mode==='login'} onClick={()=>choose('login')}>{th?'เข้าบัญชีเดิม':'Sign into existing account'}</button>
  </div>
  {mode==='login'?<label className="confirmation"><input type="checkbox" checked={replaceGuest} onChange={e=>setReplaceGuest(e.target.checked)} disabled={pending}/>{th?'เปิดบัญชีเดิมโดยไม่รวมเซฟ Guest นี้':'Open the existing account without merging this guest save.'}</label>
   :<p className="muted">{th?'การผูกอีเมลกับ Guest นี้จะรักษาโลกและคลังเดิม':'Link the current guest to keep its world and inventory.'}</p>}</>}
  <form onSubmit={event=>void action(event)}>
   <label className="form-field">{th?'อีเมล':'Email'}<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} disabled={pending}/></label>
   {pending&&<label className="form-field">{th?'รหัสยืนยัน':'Confirmation code'}<input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,10}" required value={token} onChange={e=>setToken(e.target.value)}/></label>}
   <button className="primary" disabled={busy||(requireGuestConfirmation&&!replaceGuest)}>{pending?(th?'ยืนยันรหัส':'Verify code'):(th?'ส่งอีเมลยืนยัน':'Send verification email')}</button>
  </form></>:<button className="outline" disabled={busy} onClick={async()=>{
   setBusy(true);
   try{await (await runtime()).cloud?.signOut();window.location.reload()}catch{setMessage(th?'ออกจากระบบไม่สำเร็จ':'Could not sign out.');setBusy(false)}
  }}>{th?'ออกจากระบบ':'Sign out'}</button>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
