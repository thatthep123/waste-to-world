import { randomBytes, randomUUID } from 'node:crypto';
import { addNotification } from './demo-progression.mjs';

const profileView=row=>({id:row.world_id,code:row.code,name:'Explorer '+row.code,avatar:row.avatar});
const now=()=>new Date().toISOString();

export function createDemoSocial(db,readSave) {
 const profile=db.prepare('SELECT * FROM demo_profiles WHERE owner=?');
 const targetProfile=db.prepare('SELECT * FROM demo_profiles WHERE world_id=?');
 const blocked=db.prepare('SELECT owner FROM demo_blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?)');
 const friendship=db.prepare('SELECT * FROM demo_friendships WHERE low=? AND high=?');
 const friends=db.prepare('SELECT * FROM demo_friendships WHERE low=? OR high=?');
 const like=db.prepare('SELECT 1 FROM demo_likes WHERE owner=? AND target=?');
 const likes=db.prepare('SELECT count(*) AS count FROM demo_likes WHERE target=?');
 const pair=(me,you)=>[me,you].sort();
 const hasBlock=(me,you)=>!!blocked.get(me,you,you,me);
 const relation=(me,you)=>friendship.get(...pair(me,you));
 const canView=(me,owner)=>me===owner.owner||(!hasBlock(me,owner.owner)&&
  (owner.visibility==='public'||(owner.visibility==='friends'&&relation(me,owner.owner)?.accepted===1)));
 const friendCount=id=>friends.all(id,id).filter(row=>row.accepted).length;

 function notify(owner,kind,from) {
  const state=JSON.parse(readSave.get(owner).state);
  addNotification(state,'social',{event:kind,name:profileView(from).name});
  db.prepare('UPDATE guest_saves SET state=? WHERE id=?').run(JSON.stringify(state),owner);
 }

 function summary(owner) {
  const state=JSON.parse(readSave.get(owner.owner).state);
  const unique=new Set(state.cards.filter(card=>card.q!==null).map(card=>card.cardId)).size;
  return {...profileView(owner),score:state.score,level:state.level,unique,
   restored:state.tiles.filter(tile=>tile.restored).length,likes:likes.get(owner.owner).count,scoreAt:state.scoreAt??owner.created_at,
   travel:!!state.travelStamps?.['chiang-mai'],createdAt:owner.created_at};
 }

 function read(me,url) {
  const own=profile.get(me);
  if(!own)return {profile:null};
  const world=url.searchParams.get('world');
  if(world!==null){
   const owner=targetProfile.get(world);
   if(!owner||!canView(me,owner))return {error:'WORLD_UNAVAILABLE'};
   const state=JSON.parse(readSave.get(owner.owner).state);
   const cards=state.cards.filter(card=>card.q!==null).map(({cardId,level,q,r,rotation,paint})=>({cardId,level,q,r,rotation,paint}));
   return {world:summary(owner),own:me===owner.owner,liked:!!like.get(me,owner.owner),scene:{cards,tiles:state.tiles,radius:state.radius}};
  }
  const search=url.searchParams.get('search')?.trim().replace(/^Explorer /i,'').toUpperCase();
  const candidate=search&&/^[0-9A-F]{8}$/.test(search)?db.prepare('SELECT * FROM demo_profiles WHERE code=?').get(search):null;
  const found=candidate&&candidate.owner!==me&&!hasBlock(me,candidate.owner)?profileView(candidate):null;
  const rows=db.prepare('SELECT * FROM demo_profiles').all();
  const visible=rows.filter(row=>canView(me,row));
  const rankings=visible.map(row=>({row,world:summary(row)})).sort((a,b)=>
   b.world.score-a.world.score||b.world.unique-a.world.unique||b.world.restored-a.world.restored||
   a.world.scoreAt.localeCompare(b.world.scoreAt)||a.world.id.localeCompare(b.world.id));
  const leaders={
   global:rankings.filter(({row})=>row.ranked&&row.visibility==='public'),
   provincial:rankings.filter(({row,world})=>row.ranked&&row.visibility==='public'&&world.travel),
   friends:rankings.filter(({row})=>row.ranked&&(row.owner===me||relation(me,row.owner)?.accepted===1))
  };
  const boards=Object.fromEntries(Object.entries(leaders).map(([key,items])=>[key,items.slice(0,100).map(({world})=>world)]));
  const publicWorlds=rankings.filter(({row})=>row.visibility==='public'&&row.owner!==me).map(({world})=>world);
  const discovery={
   top:rankings.filter(({row})=>row.visibility==='public'&&row.owner!==me&&row.ranked).slice(0,20).map(({world})=>world),
   liked:[...publicWorlds].sort((a,b)=>b.likes-a.likes).slice(0,20),
   newest:[...publicWorlds].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,20),
   travel:publicWorlds.filter(world=>world.travel).slice(0,20)
  };
  const links=friends.all(me,me).map(row=>{
   const other=profile.get(row.low===me?row.high:row.low);
   return {...profileView(other),status:row.accepted?'friend':row.sender===me?'sent':'received',canVisit:canView(me,other)};
  });
  const blocks=db.prepare('SELECT target FROM demo_blocks WHERE owner=?').all(me).map(({target})=>profileView(profile.get(target)));
  return {profile:{...profileView(own),visibility:own.visibility,ranked:!!own.ranked},found,links,blocks,boards,discovery};
 }

 function act(me,data) {
  const {action,target,avatar,visibility,ranked,reason}=data;
  const own=profile.get(me);
  if(action==='profile'){
   if(!Number.isInteger(avatar)||avatar<0||avatar>5||!['friends','public','private'].includes(visibility)||typeof ranked!=='boolean')return 'INVALID_REQUEST';
   if(own)db.prepare('UPDATE demo_profiles SET avatar=?,visibility=?,ranked=? WHERE owner=?').run(avatar,visibility,+ranked,me);
   else{
    const code=randomBytes(4).toString('hex').toUpperCase();
    db.prepare('INSERT INTO demo_profiles VALUES (?,?,?,?,?,?,?)').run(me,randomUUID(),code,avatar,visibility,+ranked,now());
   }
   return;
  }
  if(!own)return 'SOCIAL_PROFILE_REQUIRED';
  const other=typeof target==='string'?targetProfile.get(target):null;
  if(!other||other.owner===me)return 'WORLD_UNAVAILABLE';
  const you=other.owner,[low,high]=pair(me,you);
  if(action==='unblock'){
   db.prepare('DELETE FROM demo_blocks WHERE owner=? AND target=?').run(me,you);
   return;
  }
  if(action==='block'){
   db.prepare('INSERT OR IGNORE INTO demo_blocks VALUES (?,?)').run(me,you);
   db.prepare('DELETE FROM demo_friendships WHERE low=? AND high=?').run(low,high);
   db.prepare('DELETE FROM demo_likes WHERE (owner=? AND target=?) OR (owner=? AND target=?)').run(me,you,you,me);
   return;
  }
  if(hasBlock(me,you))return 'WORLD_UNAVAILABLE';
  const link=relation(me,you);
  switch(action){
   case 'request':
    if(link)return 'FRIEND_REQUEST_EXISTS';
    if(friendCount(me)>=100||friendCount(you)>=100)return 'FRIEND_LIMIT';
    db.prepare('INSERT INTO demo_friendships (low,high,sender) VALUES (?,?,?)').run(low,high,me);
    notify(you,'request',own);
    break;
   case 'accept':
    if(!link||link.sender===me||link.accepted)return 'FRIEND_REQUEST_MISSING';
    if(friendCount(me)>=100||friendCount(you)>=100)return 'FRIEND_LIMIT';
    db.prepare('UPDATE demo_friendships SET accepted=1 WHERE low=? AND high=?').run(low,high);
    notify(you,'accepted',own);
    break;
   case 'remove':
    db.prepare('DELETE FROM demo_friendships WHERE low=? AND high=?').run(low,high);
    break;
   case 'like':
    if(!canView(me,other))return 'WORLD_UNAVAILABLE';
    if(db.prepare('INSERT OR IGNORE INTO demo_likes VALUES (?,?)').run(me,you).changes)notify(you,'like',own);
    break;
   case 'unlike':
    db.prepare('DELETE FROM demo_likes WHERE owner=? AND target=?').run(me,you);
    break;
   case 'report':
    if(!['inappropriate','spam'].includes(reason))return 'INVALID_REQUEST';
    if(!canView(me,other)&&!link)return 'WORLD_UNAVAILABLE';
    db.prepare('INSERT OR IGNORE INTO demo_reports VALUES (?,?,?,?)').run(me,you,reason,now());
    break;
   default:return 'INVALID_REQUEST';
  }
 }
 return {read,act};
}
