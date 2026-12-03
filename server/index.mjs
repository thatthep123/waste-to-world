import { createServer } from 'node:http';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { expansions, rewardFor, starter, tilesFor, updateScore } from './rules.mjs';
import { connectVerification } from './verification.mjs';
import { inspectGeminiClip } from './gemini.mjs';
import { maxVideoBytes, normalizeVideo } from './verification-media.mjs';
import { addNotification, advanceQuest, claimQuest, progressionView, readNotification } from './demo-progression.mjs';
import { buyDemoCard, claimDemoLogin, claimMilestone, demoFeaturesView, stageTravelVisit, upgradeDemoCard } from './demo-features.mjs';
import { createDemoSocial } from './demo-social.mjs';
import { isAppearance } from '../shared/appearance.mjs';
import { wasteItemCode } from '../shared/waste-items.mjs';
import { createDemoAccounts } from './demo-accounts.mjs';
import { createClient } from '@supabase/supabase-js';
import { createCloudUsernameAuth } from './cloud-username-auth.mjs';

const baseDir = fileURLToPath(new URL('../',import.meta.url));
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg'};
const newCard = cardId => ({instanceId:randomUUID(),cardId,q:null,r:null,rotation:0,level:1});
const startState = () => ({
  ep:90,coins:500,revision:0,level:1,score:0,radius:1,tiles:tilesFor(1),cards:starter.map(newCard),
  specialItems:{ticket:0,hammer:0},language:'en',tutorialSeen:false,
  daily:{date:'',ep:0},history:[],
});
const dateFormatter = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'});
class ApiError extends Error { constructor(code,status=400) { super(code); this.status=status; } }
const fail = (code,status) => { throw new ApiError(code,status); };

function tokenId(token) {
  return createHash('sha256').update(token).digest('hex');
}
function savedToken(req,geminiDemo) {
  const pattern=geminiDemo?/(?:^|;\s*)w2w_gemini_demo=([a-f0-9]{64})(?:;|$)/:/(?:^|;\s*)w2w_demo=([a-f0-9]{64})(?:;|$)/;
  return (req.headers.cookie ?? '').match(pattern)?.[1];
}
function send(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(data));
}
async function requestBody(req) {
  if (!(req.headers['content-type'] ?? '').startsWith('application/json')) fail('INVALID_REQUEST');
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 8192) fail('INVALID_REQUEST',413);
    chunks.push(chunk);
  }
  let data;
  try { data=JSON.parse(Buffer.concat(chunks).toString()); } catch { fail('INVALID_REQUEST'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail('INVALID_REQUEST');
  return data;
}
function guestView(state,gemini) {
  return {...state,dailyEp:state.daily.date===dateFormatter.format() ? state.daily.ep : 0,
    restoredCount:state.tiles.filter(tile=>tile.restored).length,...progressionView(state,gemini),features:demoFeaturesView(state)};
}
function worldAction(state,data) {
  if (!Number.isSafeInteger(data.revision)) fail('INVALID_REQUEST');
  if (state.revision !== data.revision) fail('STALE_REVISION',409);
  const {action,instanceId,q,r} = data;
  if (action === 'expand') {
    const expansion = expansions[state.radius-1];
    if (!expansion) fail('EXPANSION_COMPLETE',409);
    if (state.level < expansion.level) fail('LEVEL_LOCKED',409);
    if (state.coins < expansion.coins) fail('INSUFFICIENT_COINS',409);
    state.coins -= expansion.coins;
    const old = new Map(state.tiles.map(tile=>[tile.q+':'+tile.r,tile]));
    state.radius++;
    state.tiles=tilesFor(state.radius).map(tile=>old.get(tile.q+':'+tile.r)??tile);
  } else {
    if (!['place','move','rotate','store','customize'].includes(action)) fail('INVALID_REQUEST');
    const card=state.cards.find(c=>c.instanceId===instanceId);
    if (!card) fail('CARD_NOT_FOUND',404);
    if (action === 'place' && card.q !== null) fail('CARD_ALREADY_PLACED',409);
    if (action !== 'place' && card.q === null) fail('CARD_NOT_PLACED',409);
    if (action === 'place' || action === 'move') {
      const tile=state.tiles.find(t=>t.q===q && t.r===r);
      if (!tile) fail('TILE_NOT_FOUND',404);
      if (state.cards.some(c=>c !== card && c.q===q && c.r===r)) fail('TILE_OCCUPIED',409);
      card.q=q; card.r=r; tile.restored=true;
    } else if (action === 'rotate') {
      card.rotation=(card.rotation+1)%6;
    } else if (action === 'customize') {
      if(!isAppearance(data.rotation,data.paint))fail('INVALID_APPEARANCE');
      card.rotation=data.rotation;
      card.paint=data.paint;
    } else {
      card.q=null; card.r=null;
    }
  }
  state.revision++;
  updateScore(state);
}

const correctPoints={food:20,recyclable:15,general:10,hazardous:0,unknown:0};

function awardScan(state,points) {
  const date = dateFormatter.format();
  if (state.daily.date !== date) state.daily={date,ep:0};
  const awardedEp=Math.min(points,100-state.daily.ep);
  state.daily.ep+=awardedEp;
  state.ep+=awardedEp;
  return awardedEp;
}

export function createGameServer({dbPath=':memory:',staticDir,allowedOrigins=[],cloudConfig=null,verification=null,usernameAuth=null,geminiDemo=null,randomInt:draw=randomInt,credentialClock} = {}) {
  if (dbPath !== ':memory:') mkdirSync(dirname(resolve(dbPath)),{recursive:true});
  const db=new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL;');
  db.exec(readFileSync(new URL('./migrations/001_local_demo.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('./migrations/002_demo_social.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('./migrations/003_demo_accounts.sql',import.meta.url),'utf8'));
  const accounts=createDemoAccounts(db,credentialClock);
  const get=db.prepare('SELECT state FROM guest_saves WHERE id=?');
  const social=createDemoSocial(db,get);
  const create=db.prepare('INSERT INTO guest_saves VALUES (?,?)');
  const save=db.prepare('UPDATE guest_saves SET state=? WHERE id=?');
  const getReceipt=db.prepare('SELECT fingerprint,result FROM command_receipts WHERE guest_id=? AND request_id=?');
  let geminiBusy=false;
  const saveReceipt=db.prepare('INSERT INTO command_receipts VALUES (?,?,?,?)');
  const root=staticDir ? resolve(staticDir) : null;
  const view=(state,id)=>{
    const username=id?accounts.owner(id):undefined;
    const {legacyWaste, demoImpact, wasteHistory, ...game}=state;
    if(!username)game.notifications=game.notifications?.filter(item=>item.kind!=='scan');
    return {...guestView(game,!!geminiDemo),...(username?{account:{username},demoImpact,wasteHistory}:{})};
  };
  const duplicateScan=(state,id)=>({state:view(state,id),verification:{verdict:'duplicate',awardedEp:0}});
  const issueCookie=(res,token)=>{
    const cookie=geminiDemo?'w2w_gemini_demo':'w2w_demo';
    res.setHeader('Set-Cookie',cookie+'='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000');
  };
  const newGuest=(res,language)=>{
    const token=randomBytes(32).toString('hex');
    const state=startState();
    if(language==='th')state.language=language;
    create.run(tokenId(token),JSON.stringify(state));
    issueCookie(res,token);
    return state;
  };

  function command(id,path,data) {
    const {requestId}=data;
    const geminiScan=path==='/api/demo/gemini';
    const hasReceipt=path !== '/api/preferences';
    if (hasReceipt && (typeof requestId !== 'string' || !/^[a-zA-Z0-9-]{8,80}$/.test(requestId))) fail('INVALID_REQUEST');
    if(hasReceipt&&!geminiScan&&requestId.startsWith('gemini-'))fail('INVALID_REQUEST');
    const fingerprint=JSON.stringify([path,Object.keys(data).sort().map(key=>[key,data[key]])]);
    db.exec('BEGIN IMMEDIATE');
    try {
      const current=get.get(id);
      if (!current) fail('UNAUTHENTICATED',401);
      const state=JSON.parse(current.state);
      const prior=hasReceipt ? getReceipt.get(id,requestId) : null;
      if (prior) {
        if(geminiScan){
          db.exec('COMMIT');
          return duplicateScan(state,id);
        }
        if (prior.fingerprint !== fingerprint) fail('IDEMPOTENCY_CONFLICT',409);
        db.exec('COMMIT');
        return {state:view(state,id),...JSON.parse(prior.result)};
      }
      const result={};
      if (path === '/api/spin') {
        if(data.wheel!==undefined&&data.wheel!=='chiang-mai')fail('INVALID_REQUEST');
        if(data.ticket!==undefined&&typeof data.ticket!=='boolean')fail('INVALID_REQUEST');
        if(data.wheel&&!state.travelStamps?.['chiang-mai'])fail('TRAVEL_LOCKED',409);
        if(data.ticket&&state.specialItems.ticket<1)fail('ITEM_REQUIRED',409);
        if(!data.ticket&&state.ep<30)fail('INSUFFICIENT_EP',409);
        const reward=rewardFor(draw,data.wheel?state.travelStamps:undefined);
        if(data.ticket)state.specialItems.ticket--;
        else state.ep-=30;
        if (reward.kind==='coins') state.coins+=reward.coins;
        if (reward.kind==='item') state.specialItems[reward.item]++;
        if (reward.kind==='card') state.cards.push(...reward.cardIds.map(newCard));
        state.history=[{...reward,requestId,at:new Date().toISOString()},...(state.history ?? [])].slice(0,15);
        result.reward=reward;
        advanceQuest(state,!!geminiDemo,'spin',1);
      } else if (path === '/api/world') {
        const restoredBefore=state.tiles.filter(tile=>tile.restored).length;
        worldAction(state,data);
        if(data.action==='place')advanceQuest(state,!!geminiDemo,'place',1);
        advanceQuest(state,!!geminiDemo,'restore',state.tiles.filter(tile=>tile.restored).length-restoredBefore);
      } else if (geminiScan) {
        const {verdict,category,binCategory,elapsedMs,itemCode}=data;
        const points=verdict==='verified_correct'?correctPoints[category]:0;
        const awardedEp=awardScan(state,points);
        result.verification={verdict,category,binCategory,elapsedMs,awardedEp,capped:awardedEp<points};
        if(verdict==='verified_correct'||verdict==='verified_incorrect'){
          const impact=state.demoImpact??={verifiedActions:0,decided:0,byCategory:{}};
          impact.decided++;
          if(verdict==='verified_correct'){
            impact.verifiedActions++;
            impact.byCategory[category]=(impact.byCategory[category]??0)+1;
          }
        }
        const decided=verdict==='verified_correct'||verdict==='verified_incorrect';
        state.wasteHistory=[{id:randomUUID(),at:new Date().toISOString(),verdict,awardedEp,
          category:decided?category:'unknown',binCategory:decided?binCategory:undefined,
          itemCode:decided?wasteItemCode(category,itemCode):null},...(state.wasteHistory??[])].slice(0,100);
        addNotification(state,'scan',{verdict,awardedEp});
        if(verdict==='verified_correct')advanceQuest(state,true,'scan',1);
      } else if (path === '/api/demo/quests/claim') {
        const error=claimQuest(state,!!geminiDemo,data.quest,data.date);
        if(error)fail(error,error==='INVALID_REQUEST'?400:409);
      } else if (path === '/api/demo/shop') {
        const error=buyDemoCard(state,data.cardId,newCard);
        if(error)fail(error,error==='INVALID_REQUEST'?400:409);
      } else if (path === '/api/demo/upgrade') {
        const error=upgradeDemoCard(state,data);
        if(error)fail(error,error==='INVALID_REQUEST'?400:409);
      } else if (path === '/api/demo/login/claim') {
        const error=claimDemoLogin(state);
        if(error)fail(error,409);
      } else if (path === '/api/demo/milestones/claim') {
        const error=claimMilestone(state,data.id);
        if(error)fail(error,error==='INVALID_REQUEST'?400:409);
      } else if (path === '/api/demo/travel/visit') {
        const error=stageTravelVisit(state,data.place);
        if(error)fail(error,error==='INVALID_REQUEST'?400:409);
      } else if (path === '/api/demo/social') {
        const error=social.act(id,data);
        if(error)fail(error,error==='INVALID_REQUEST'?400:409);
      } else if (path === '/api/demo/notifications/read') {
        const error=readNotification(state,data.id);
        if(error)fail(error,404);
      } else if (path === '/api/preferences') {
        if (data.language !== undefined && !['en','th'].includes(data.language)) fail('INVALID_REQUEST');
        if (data.tutorialSeen !== undefined && typeof data.tutorialSeen !== 'boolean') fail('INVALID_REQUEST');
        if (data.language !== undefined) state.language=data.language;
        if (data.tutorialSeen !== undefined) state.tutorialSeen=data.tutorialSeen;
      } else {
        fail('NOT_FOUND',404);
      }
      save.run(JSON.stringify(state),id);
      if (hasReceipt) saveReceipt.run(id,requestId,fingerprint,JSON.stringify(result));
      db.exec('COMMIT');
      return {state:view(state,id),...result};
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const server=createServer(async (req,res) => {
    try {
      const url=new URL(req.url,'http://localhost');
      const path=url.pathname;
      if (!path.startsWith('/api/')) {
        if (!root || !['GET','HEAD'].includes(req.method)) return send(res,404,{error:'NOT_FOUND'});
        const target=resolve(root,'.'+decodeURIComponent(path));
        if (target!==root && !target.startsWith(root+sep)) return send(res,404,{error:'NOT_FOUND'});
        const file=existsSync(target)&&statSync(target).isFile()?target:extname(target)?null:resolve(root,'index.html');
        if (!file || !existsSync(file)) return send(res,404,{error:'NOT_FOUND'});
        const fingerprinted=path.startsWith('/assets/')&&/-[A-Za-z0-9_-]{8}\.[a-z]+$/.test(path);
        res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':fingerprinted?'public,max-age=31536000,immutable':'no-cache'});
        if (req.method==='HEAD') res.end(); else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
        return;
      }
      if (path==='/api/runtime' && req.method==='GET') return send(res,200,cloudConfig ?? {
        mode:'demo',...(geminiDemo?{geminiDemo:true}:{})
      });
      if(path==='/api/health'&&req.method==='GET')return send(res,200,{ok:true});
      if (cloudConfig) {
        if(path==='/api/auth/username'&&req.method==='POST'&&usernameAuth){
          const originHeader=req.headers.origin;
          if(originHeader){
            const origin=new URL(originHeader);
            const sameOrigin=origin.host===req.headers.host&&origin.protocol==='https:';
            if(!sameOrigin&&!allowedOrigins.includes(origin.origin))fail('INVALID_ORIGIN',403);
          }
          const body=await requestBody(req);
          try{
            const result=await usernameAuth.authenticate({
              action:body.action,username:body.username,password:body.password,
              accessToken:(req.headers.authorization??'').match(/^Bearer\s+(.+)$/i)?.[1],
              rateLimitKey:req.headers['x-forwarded-for']?.split(',')[0]?.trim()??req.socket.remoteAddress??'unknown',
            });
            return send(res,200,result);
          }catch(error){
            if(Number.isInteger(error?.status))return send(res,error.status,{error:error.message});
            throw error;
          }
        }
        if(path==='/api/verification'&&req.method==='POST'&&verification){
          const {status,...result}=await verification.handler(req);
          return send(res,status,result);
        }
        return send(res,404,{error:'FEATURE_PENDING'});
      }
      if (req.method === 'POST' && req.headers.origin) {
        const origin=new URL(req.headers.origin);
        if (origin.protocol !== 'http:' || (origin.host !== req.headers.host && !allowedOrigins.includes(origin.origin))) fail('INVALID_ORIGIN',403);
      }
      const token=savedToken(req,geminiDemo);
      const hash=token?tokenId(token):undefined;
      const accountId=hash?accounts.resolve(hash):undefined;
      const id=accountId??(hash&&!accounts.owner(hash)?hash:undefined);
      const guest=id ? get.get(id) : null;
      if (req.method==='POST' && path==='/api/bootstrap') {
        if (guest) return send(res,200,{state:view(JSON.parse(guest.state),id)});
        return send(res,201,{state:view(newGuest(res))});
      }
      if(req.method==='POST'&&['/api/account/register','/api/account/login','/api/account/logout'].includes(path)){
        const action=path.split('/').at(-1);
        if(action==='logout'){
          if(!accountId)fail('SIGN_IN_REQUIRED',401);
          accounts.revoke(hash);
          return send(res,200,{state:view(newGuest(res,JSON.parse(guest.state).language))});
        }
        if(accountId)fail('ACCOUNT_ALREADY_LINKED',409);
        if(action==='register'&&!guest)fail('UNAUTHENTICATED',401);
        const credentials=await accounts.credentials(action,await requestBody(req),fail);
        const saveId=action==='register'?id:credentials.id;
        const nextToken=randomBytes(32).toString('hex');
        db.exec('BEGIN IMMEDIATE');
        try{
          if(action==='register'){
            accounts.register(saveId,credentials,fail);
            const state=JSON.parse(get.get(saveId).state);
            const {demoImpact,wasteHistory}=state;
            if(demoImpact||wasteHistory){
              state.legacyWaste={demoImpact,wasteHistory};
              delete state.demoImpact;
              delete state.wasteHistory;
              state.notifications=state.notifications?.filter(item=>item.kind!=='scan');
              save.run(JSON.stringify(state),saveId);
            }
          }
          accounts.start(tokenId(nextToken),saveId);
          db.exec('COMMIT');
        }catch(error){db.exec('ROLLBACK');throw error;}
        issueCookie(res,nextToken);
        return send(res,200,{state:view(JSON.parse(get.get(saveId).state),saveId)});
      }
      if (!guest) fail('UNAUTHENTICATED',401);
      if(path==='/api/demo/social'&&req.method==='GET'){
        const result=social.read(id,url);
        return send(res,result.error?404:200,result);
      }
      if (path==='/api/demo/gemini' && req.method==='POST'){
        if(!geminiDemo)return send(res,404,{error:'FEATURE_PENDING'});
        if(!accountId)fail('SIGN_IN_REQUIRED',401);
        const host=req.headers.host??'';
        if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host)||req.headers.origin!=='http://'+host)
          return send(res,403,{error:'INVALID_ORIGIN'});
        if(!/^video\/(mp4|webm)(?:\s*;|$)/i.test(req.headers['content-type']??''))
          return send(res,415,{error:'UNSUPPORTED_VIDEO'});
        if(Number(req.headers['content-length'])>maxVideoBytes)return send(res,413,{error:'INVALID_VIDEO_SIZE'});
        if(geminiBusy)return send(res,429,{error:'VERIFICATION_BUSY'});
        geminiBusy=true;
        const deadline=setTimeout(()=>req.destroy(),15000);
        deadline.unref();
        try{
          const chunks=[];
          let size=0;
          for await(const chunk of req){
            size+=chunk.length;
            if(size>maxVideoBytes)return send(res,413,{error:'INVALID_VIDEO_SIZE'});
            chunks.push(chunk);
          }
          clearTimeout(deadline);
          if(!size)return send(res,400,{error:'INVALID_VIDEO_SIZE'});
          const bytes=Buffer.concat(chunks,size);
          const requestId='gemini-'+tokenId(bytes);
          const current=get.get(id);
          if(getReceipt.get(id,requestId))return send(res,200,duplicateScan(JSON.parse(current.state),id));
          const {evidence,elapsedMs}=await geminiDemo(bytes);
          if(accounts.resolve(hash)!==id)return send(res,401,{error:'SIGN_IN_REQUIRED'});
          const {decision:verdict,waste_category:category,bin_category:binCategory}=evidence;
          if(!['verified_correct','verified_incorrect','inconclusive'].includes(verdict)||!Object.hasOwn(correctPoints,category))
            return send(res,503,{error:'VERIFICATION_UNAVAILABLE'});
          return send(res,200,command(id,path,{requestId,verdict,category,itemCode:wasteItemCode(category,evidence.item_code),
           binCategory:Object.hasOwn(correctPoints,binCategory)?binCategory:undefined,elapsedMs}));
        }
        catch(error){
          if(['UNSUPPORTED_VIDEO','INVALID_VIDEO_SIZE','INVALID_VIDEO','VIDEO_DURATION'].includes(error?.message))
            return send(res,422,{error:error.message});
          if(error?.message==='GEMINI_HTTP_429')return send(res,429,{error:'GEMINI_QUOTA'});
          if(error?.message==='PROVIDER_TIMEOUT')return send(res,504,{error:'VERIFICATION_TIMEOUT'});
          return send(res,503,{error:'VERIFICATION_UNAVAILABLE'});
        }finally{
          clearTimeout(deadline);
          geminiBusy=false;
        }
      }
      if (req.method==='GET' && path==='/api/state') return send(res,200,{state:view(JSON.parse(guest.state),id)});
      if (req.method==='POST') return send(res,200,command(id,path,await requestBody(req)));
      return send(res,404,{error:'NOT_FOUND'});
    } catch (error) {
      if (error instanceof ApiError) return send(res,error.status,{error:error.message});
      console.error(error.message);
      send(res,500,{error:'SERVER_ERROR'});
    }
  });
  server.on('close',()=>{db.close();verification?.close()});
  return server;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const stagedDemo=process.argv.includes('--gemini-demo');
  const cloud=!stagedDemo&&process.env.W2W_MODE==='cloud-sandbox';
  const host=stagedDemo||!cloud?'127.0.0.1':(process.env.W2W_HOST??'127.0.0.1');
  const port=stagedDemo?4181:Number(process.env.W2W_PORT ?? process.env.PORT ?? (cloud?4180:4173));
  let cloudConfig=null;
  let verification=null;
  let usernameAuth=null;
  let geminiDemo=null;
  if(stagedDemo){
    const key=process.env.GEMINI_API_KEY?.trim();
    if(!key)throw new Error('Set GEMINI_API_KEY on the server.');
    geminiDemo=async bytes=>{
      const video=await normalizeVideo(bytes,{binary:process.env.W2W_FFMPEG_PATH});
      return inspectGeminiClip(video,{key});
    };
  }
  if(cloud){
    const url=new URL(process.env.W2W_SUPABASE_URL ?? '');
    const publishableKey=process.env.W2W_SUPABASE_PUBLISHABLE_KEY ?? '';
    if(url.protocol!=='https:' || url.username || url.password || url.pathname!=='/' || url.search || url.hash || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(publishableKey) || [4173,5173].includes(port)) {
      throw new Error('Cloud sandbox requires a separate port, an HTTPS Supabase origin and a publishable key.');
    }
    cloudConfig={mode:'cloud-sandbox',url:url.origin,publishableKey};
    const serverKey=process.env.W2W_SUPABASE_SERVER_KEY;
    if(serverKey){
      usernameAuth=createCloudUsernameAuth({createClient,url:url.origin,publishableKey,serverKey});
      cloudConfig.usernameAuthEnabled=true;
    }
    if(process.env.W2W_ENABLE_REAL_VERIFICATION==='1'){
      const {W2W_SUPABASE_SERVER_KEY:serviceKey,OPENROUTER_API_KEY:routerKey,GEMINI_API_KEY:geminiKey,
        W2W_OPENROUTER_PROVIDER:provider,W2W_OPENROUTER_MODEL:model,W2W_FFMPEG_PATH:binary}=process.env;
      const engine=process.env.W2W_VERIFICATION_PROVIDER??'openrouter';
      const key=engine==='gemini'?geminiKey:routerKey;
      if(!['openrouter','gemini'].includes(engine)||!serviceKey||!key||(engine==='openrouter'&&!provider))
        throw new Error('Real verification requires server-side credentials and an approved provider.');
      verification=connectVerification({url:url.origin,publishableKey,serviceKey,key,provider,model,binary,engine});
      cloudConfig.verificationEnabled=true;
      cloudConfig.verificationProvider=engine;
    }
  }
  const dbPath=stagedDemo?resolve(baseDir,'data/gemini-demo.sqlite'):cloud?':memory:':process.env.W2W_DB_PATH ?? resolve(baseDir,'data/demo.sqlite');
  const server=createGameServer({dbPath,staticDir:resolve(baseDir,'dist'),cloudConfig,verification,usernameAuth,geminiDemo,allowedOrigins:process.env.W2W_DEV_ORIGIN?[process.env.W2W_DEV_ORIGIN]:[]});
  server.listen(port,host,()=>console.log('Waste to World '+(stagedDemo?'Gemini Demo':cloud?'Cloud':'Demo')+': http://'+host+':'+port));
}
