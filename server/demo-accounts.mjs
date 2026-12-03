import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive=promisify(scrypt);
const sessionAge=30*86400;
const dummySalt=randomBytes(16).toString('hex');

export function createDemoAccounts(db,credentialClock=Date.now){
 const byName=db.prepare('SELECT * FROM demo_accounts WHERE username=?');
 const bySave=db.prepare('SELECT username FROM demo_accounts WHERE save_id=?');
 const session=db.prepare('SELECT save_id FROM demo_account_sessions WHERE token_hash=? AND expires_at>?');
 const insert=db.prepare('INSERT INTO demo_accounts VALUES (?,?,?,?)');
 const addSession=db.prepare('INSERT INTO demo_account_sessions VALUES (?,?,?)');
 const remove=db.prepare('DELETE FROM demo_account_sessions WHERE token_hash=?');
 const clean=db.prepare('DELETE FROM demo_account_sessions WHERE expires_at<=?');
 let windowStart=0,attempts=0,pending=0;

 async function credentials(action,input,fail){
  const username=typeof input.username==='string'?input.username.trim().toLowerCase():'';
  const {password}=input;
  if(!/^[a-z0-9_]{3,24}$/.test(username)||typeof password!=='string'||password.length<8||password.length>128)
   fail('INVALID_CREDENTIAL_FIELDS');
  const now=credentialClock();
  if(now-windowStart>=60000){windowStart=now;attempts=0;}
  if(pending>=4||attempts>=24)fail('ACCOUNT_RATE_LIMIT',429);
  attempts++;pending++;
  try{
   const account=byName.get(username);
   const salt=action==='register'?randomBytes(16).toString('hex'):(account?.salt??dummySalt);
   const hash=await derive(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
   if(action==='register')return {username,salt,hash:hash.toString('hex')};
   const expected=account?Buffer.from(account.password_hash,'hex'):Buffer.alloc(64);
   if(!timingSafeEqual(hash,expected)||!account)fail('INVALID_LOGIN',401);
   return {id:account.save_id};
  }finally{pending--}
 }

 return {
  credentials,
  owner:id=>bySave.get(id)?.username,
  resolve:hash=>session.get(hash,Date.now())?.save_id,
  register(id,{username,salt,hash},fail){
   if(bySave.get(id))fail('ACCOUNT_ALREADY_LINKED',409);
   if(byName.get(username))fail('USERNAME_TAKEN',409);
   insert.run(id,username,salt,hash);
  },
  revoke:hash=>remove.run(hash),
  start(hash,id){
   const now=Date.now();
   clean.run(now);
   addSession.run(hash,id,now+sessionAge*1000);
  }
 };
}
