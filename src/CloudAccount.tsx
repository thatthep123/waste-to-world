import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Eye, EyeOff, Leaf, LogIn, UserRoundPlus } from 'lucide-react';
import type { Language } from './catalog';
import { runtime } from './runtime';

type CloudAccountInfo={id:string;username?:string;isGuest:boolean;verified:boolean};

export default function CloudAccount({language,onChanged,loginOnly=false,onGuest}:{language:Language;onChanged:()=>Promise<unknown>;loginOnly?:boolean;onGuest?:()=>void}){
 const th=language==='th';
 const [account,setAccount]=useState<CloudAccountInfo>();
 const [accountChecked,setAccountChecked]=useState(false);
 const [authEnabled,setAuthEnabled]=useState(false);
 const [unavailable,setUnavailable]=useState(false);
 const [mode,setMode]=useState<'login'|'register'>(loginOnly?'login':'register');
 const [username,setUsername]=useState(''),[password,setPassword]=useState('');
 const [showPassword,setShowPassword]=useState(false),[busy,setBusy]=useState(false);
 const [replaceGuest,setReplaceGuest]=useState(false),[message,setMessage]=useState('');

 useEffect(()=>{
  let active=true;
  void runtime().then(async current=>{
   if(!current.cloud)throw new Error('CLOUD_UNAVAILABLE');
   if(!active)return;
   setAuthEnabled(current.usernameAuthEnabled);
   if(await current.cloud.hasSession()){
    const value=await current.cloud.account();
    if(active)setAccount(value);
   }
   if(active)setAccountChecked(true);
  }).catch(()=>{if(active){setUnavailable(true);setAccountChecked(true)}});
  return ()=>{active=false};
 },[]);

 const requireGuestConfirmation=mode==='login'&&account?.isGuest===true;
 async function action(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(requireGuestConfirmation&&!replaceGuest)return;
  setBusy(true);setMessage('');
  try{
   const current=await runtime();
   if(!current.cloud||!current.usernameAuthEnabled)throw new Error('USERNAME_AUTH_UNAVAILABLE');
   const result=await current.cloud.usernameAuth(mode,username.trim(),password);
   await current.cloud.setSession(result.session);
   setPassword('');
   await onChanged();
   setAccount(await current.cloud.account());
   setMessage(th?'เข้าสู่ระบบสำเร็จ':'Signed in successfully.');
  }catch(error){
   const code=error instanceof Error?error.message:'AUTH_UNAVAILABLE';
   const messages:Record<string,[string,string]>={
    INVALID_CREDENTIAL_FIELDS:['ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้องตามรูปแบบ','Check the username and password format.'],
    INVALID_LOGIN:['ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง','The username or password is incorrect.'],
    USERNAME_TAKEN:['ชื่อนี้ถูกใช้แล้ว กรุณาเลือกชื่ออื่น','That username is taken. Choose another.'],
    GUEST_UPGRADE_FAILED:['อัปเกรดบัญชี Guest ไม่สำเร็จ กรุณาลองใหม่','Could not upgrade this Guest account. Try again.'],
    AUTH_RATE_LIMITED:['ลองหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่','Too many attempts. Wait a moment and try again.'],
    USERNAME_AUTH_UNAVAILABLE:['ระบบบัญชียังตั้งค่าไม่ครบ กรุณาลองใหม่ภายหลัง','Username sign-in is not configured yet. Try again later.'],
   };
   setMessage(messages[code]?.[th?0:1]??(th?'ทำรายการไม่สำเร็จ กรุณาลองใหม่':'Could not complete the account action. Try again.'));
  }finally{setBusy(false)}
 }

 function choose(next:'login'|'register'){
  setMode(next);setPassword('');setReplaceGuest(false);setMessage('');
 }

 if(unavailable)return <p role="alert">{th?'เชื่อมต่อระบบบัญชีไม่ได้ กรุณารีโหลดแล้วลองใหม่':'Could not connect to account services. Reload and try again.'}</p>;
 return <section className={loginOnly?'account-panel cloud-account-panel':'account-panel'}>
  <h2>{mode==='register'?(th?'สร้างบัญชี Eco':'Create your Eco account'):(th?'ยินดีต้อนรับกลับ!':'Welcome back!')}</h2>
  <p className="muted cloud-auth-intro">{mode==='register'
   ?(th?'ตั้งชื่อผู้ใช้และรหัสผ่านเพื่อบันทึกโลกกับความคืบหน้าของคุณ':'Choose a username and password to save your world and progress.')
   :(th?'เข้าสู่ระบบเพื่อกลับไปยังโลก 3 มิติและความคืบหน้าของคุณ':'Sign in to return to your 3D Eco World and saved progress.')}</p>
  {!authEnabled&&<div className="cozy-alert info" role="status">{th?'ระบบบัญชีชื่อผู้ใช้ยังรอการตั้งค่าฝั่งเซิร์ฟเวอร์':'Username sign-in is waiting for server configuration.'}</div>}

  <div className="segmented auth-mode-tabs cloud-auth-tabs" role="tablist" aria-label={th?'ตัวเลือกบัญชี':'Account options'}>
   <button type="button" role="tab" disabled={busy} aria-selected={mode==='login'} className={mode==='login'?'active':''} onClick={()=>choose('login')}>
    <LogIn size={16} aria-hidden="true"/>{th?'เข้าสู่ระบบ':'Sign in'}
   </button>
   <button type="button" role="tab" disabled={busy} aria-selected={mode==='register'} className={mode==='register'?'active':''} onClick={()=>choose('register')}>
    <UserRoundPlus size={16} aria-hidden="true"/>{th?'สมัครสมาชิก':'Register'}
   </button>
  </div>

  {mode==='register'&&account?.isGuest&&<div className="cozy-alert info" role="status">
   {th?'การสมัครจากบัญชี Guest นี้จะเปลี่ยนบัญชีเดิมเป็นสมาชิกและเก็บโลกเดิมไว้':'Registering from this Guest will upgrade the current account and keep its world.'}
  </div>}
  {requireGuestConfirmation&&<label className="confirmation">
   <input type="checkbox" checked={replaceGuest} onChange={e=>setReplaceGuest(e.target.checked)} disabled={busy}/>
   {th?'เปิดบัญชีสมาชิกที่เลือกและออกจาก Guest นี้':'Open the selected member account and leave this Guest save.'}
  </label>}

  <form className="auth-form cloud-auth-form" onSubmit={event=>void action(event)}>
   <label className="form-field">{th?'ชื่อผู้ใช้':'Username'}
    <input type="text" name="username" autoComplete="username" required minLength={3} maxLength={24}
     pattern="[A-Za-z0-9_]{3,24}" placeholder={th?'3–24 ตัว: a–z, 0–9 หรือ _':'3–24 characters: a–z, 0–9, or _'}
     value={username} onChange={e=>setUsername(e.target.value)} disabled={busy}/>
   </label>
   <label className="form-field">{th?'รหัสผ่าน (อย่างน้อย 8 ตัวอักษร)':'Password (at least 8 characters)'}
    <div className="password-input-wrap">
     <input type={showPassword?'text':'password'} name="password" autoComplete={mode==='register'?'new-password':'current-password'}
      required minLength={mode==='register'?8:1} maxLength={128} value={password}
      onChange={e=>setPassword(e.target.value)} disabled={busy}/>
     <button type="button" className="icon-toggle-btn" aria-label={showPassword?(th?'ซ่อนรหัสผ่าน':'Hide password'):(th?'แสดงรหัสผ่าน':'Show password')}
      onClick={()=>setShowPassword(value=>!value)}><>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</></button>
    </div>
   </label>
   <button className="primary full-width" disabled={!authEnabled||!accountChecked||busy||(requireGuestConfirmation&&!replaceGuest)}>
    {mode==='login'?(th?'เข้าสู่ระบบและไปยังโลก':'Sign in & Enter World'):(th?'สร้างบัญชี':'Create account')}
   </button>
  </form>
  <button className="outline full-width" disabled={busy} onClick={()=>{
   if(onGuest){onGuest();return;}
   setBusy(true);void runtime().then(current=>current.cloud?.signOut()).then(()=>window.location.reload())
    .catch(()=>{setMessage(th?'ออกจากระบบไม่สำเร็จ':'Could not sign out.');setBusy(false)});
  }}>
   <Leaf size={17} aria-hidden="true"/>{onGuest?(th?'เข้าเล่นแบบ Guest':'Play as Guest'):(th?'ออกจากระบบ':'Sign out')}
  </button>
  <p className="muted cloud-auth-note">{th?'ไม่ต้องใช้อีเมล ระบบไม่มีการส่งอีเมลหรือกู้รหัสผ่านทางอีเมล โปรดจำรหัสผ่านไว้':'No email is used or sent. Password recovery by email is unavailable, so keep your password safe.'}</p>
  {message&&<p role="status">{message}</p>}
 </section>;
}
