import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createGameServer } from './index.mjs';
import { rewardFor, tilesFor } from './rules.mjs';

async function open(dbPath,draw) {
 const server=createGameServer({dbPath,randomInt:draw});
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 return {origin,close:()=>new Promise(resolve=>server.close(resolve))};
}
function client(origin,cookie='') {
 return {
  cookie:()=>cookie,
  async request(path,data,source=origin){
   const res=await fetch(origin+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),...(data===undefined?{}:{'Content-Type':'application/json',origin:source})},...(data===undefined?{}:{body:JSON.stringify(data)})});
   const raw=res.headers.get('set-cookie');if(raw)cookie=raw.split(';')[0];
   return {status:res.status,...await res.json()};
  }
 };
}
const draws=(...rolls)=>limit=>{const roll=rolls.shift();assert.ok(roll>=0&&roll<limit);return roll};
const command=(values={})=>({requestId:randomUUID(),...values});

test('appearance edits validate the palette, preserve starter saves and survive move and storage',async t=>{
 const server=await open(':memory:');
 t.after(server.close);
 const owner=client(server.origin),other=client(server.origin);
 const initial=(await owner.request('bootstrap',{})).state;
 await other.request('bootstrap',{});
 const instanceId=initial.cards[0].instanceId;
 const action=(player,revision,action,values={})=>player.request('world',command({instanceId,revision,action,...values}));
 await action(owner,0,'place',{q:0,r:0});
 assert.equal((await action(other,0,'customize',{rotation:2,paint:'moss'})).error,'CARD_NOT_FOUND');
 assert.equal((await action(owner,1,'customize',{rotation:6,paint:'#ff0000'})).error,'INVALID_APPEARANCE');
 const edit=command({instanceId,revision:1,action:'customize',rotation:4,paint:'terracotta'});
 const saved=await owner.request('world',edit);
 assert.equal(saved.state.revision,2);
 assert.deepEqual(await owner.request('world',edit),saved);
 assert.equal((await action(owner,1,'customize',{rotation:0,paint:null})).error,'STALE_REVISION');
 await action(owner,2,'move',{q:1,r:0});
 await action(owner,3,'store');
 const placed=(await action(owner,4,'place',{q:0,r:0})).state.cards[0];
 assert.deepEqual([placed.rotation,placed.paint],[4,'terracotta']);
 const reset=(await action(owner,5,'customize',{rotation:0,paint:null})).state.cards[0];
 assert.deepEqual([reset.rotation,reset.paint],[0,null]);
});

test('wheel boundaries, quantity, conditional rewards, and expansion tile counts',()=>{
 const counts={};
 for(let roll=0;roll<100;roll++){
  const {segment}=rewardFor(draws(roll,0,0));
  counts[segment]=(counts[segment]??0)+1;
 }
 assert.deepEqual(counts,{coins:35,common:30,rare:20,epic:8,legendary:2,item:5});
 for (const [roll,reward] of [[0,100],[39,100],[40,200],[69,200],[70,300],[89,300],[90,500],[99,500]]) assert.equal(rewardFor(draws(0,roll)).coins,reward);
 assert.deepEqual(rewardFor(draws(35,80,0,1)).cardIds,['C001','C003']);
 assert.equal(rewardFor(draws(64,79,0)).cardIds.length,1);
 assert.equal(rewardFor(draws(65,0)).segment,'rare');
 assert.equal(rewardFor(draws(85,0)).segment,'epic');
 assert.equal(rewardFor(draws(93,0)).segment,'legendary');
 assert.equal(rewardFor(draws(95,59)).item,'ticket');
 assert.equal(rewardFor(draws(99,60)).item,'hammer');
 assert.deepEqual(rewardFor(draws(85,49,0),{'tha-phae':'today'}).cardIds,['E006']);
 assert.deepEqual(rewardFor(draws(85,50,0),{'tha-phae':'today'}).cardIds,['E001']);
 assert.deepEqual(rewardFor(draws(93,0),{'tha-phae':'today'}).cardIds,['L001']);
 assert.deepEqual([1,2,3,4].map(r=>tilesFor(r).length),[7,19,37,61]);
});

test('Demo shop, upgrades, daily login, passport and travel eligibility use saved economy transactions',async t=>{
 const server=await open(':memory:',draws(95,20,93,0,85,49,0,95,60));
 t.after(server.close);
 const player=client(server.origin);
 const initial=(await player.request('bootstrap',{})).state;
 assert.equal((await player.request('spin',command({wheel:'chiang-mai'}))).error,'TRAVEL_LOCKED');
 const ticket=(await player.request('spin',command())).state;
 assert.equal(ticket.specialItems.ticket,1);
 const legendary=(await player.request('spin',command({ticket:true}))).state;
 assert.equal(legendary.ep,ticket.ep);
 assert.equal(legendary.specialItems.ticket,0);
 const pine=initial.cards.find(card=>card.cardId==='C001');
 assert.equal((await player.request('demo/upgrade',command({instanceId:pine.instanceId,hammer:false}))).error,'LEVEL_LOCKED');
 const placed=(await player.request('world',command({revision:0,action:'place',instanceId:legendary.cards.at(-1).instanceId,q:0,r:0}))).state;
 assert.equal(placed.level,3);
 const purchase=command({cardId:'C001'});
 assert.equal((await player.request('demo/shop',purchase)).state.coins,425);
 assert.equal((await player.request('demo/shop',purchase)).state.coins,425);
 const upgrade=command({instanceId:pine.instanceId,hammer:false});
 const upgraded=(await player.request('demo/upgrade',upgrade)).state;
 assert.equal(upgraded.cards.find(card=>card.instanceId===pine.instanceId).level,2);
 assert.equal(upgraded.cards.filter(card=>card.cardId==='C001').length,1);
 assert.equal(upgraded.coins,325);
 assert.equal((await player.request('demo/upgrade',upgrade)).state.coins,325);
 assert.equal((await player.request('demo/login/claim',command())).state.coins,345);
 assert.equal((await player.request('demo/login/claim',command())).error,'DAILY_LOGIN_CLAIMED');
 const visit=await player.request('demo/travel/visit',command({place:'tha-phae'}));
 assert.ok(visit.state.features.stamps['chiang-mai']);
 assert.equal(visit.state.ep,legendary.ep);
 assert.equal((await player.request('demo/travel/visit',command({place:'tha-phae'}))).error,'TRAVEL_STAMPED');
 assert.equal((await player.request('spin',command({wheel:'chiang-mai'}))).reward.cardIds[0],'E006');
 assert.equal((await player.request('demo/milestones/claim',command({id:'level'}))).state.coins,495);
 assert.equal((await player.request('demo/milestones/claim',command({id:'level'}))).error,'QUEST_ALREADY_CLAIMED');
 assert.equal((await player.request('spin',command())).state.specialItems.hammer,1);
 const hammered=(await player.request('demo/upgrade',command({instanceId:pine.instanceId,hammer:true}))).state;
 assert.equal(hammered.cards.find(card=>card.instanceId===pine.instanceId).level,3);
 assert.equal(hammered.specialItems.hammer,0);
 assert.equal(hammered.coins,245);
});

test('Demo community rechecks privacy on visits and sharing, deduplicates Likes, and honors block',async t=>{
 const server=await open(':memory:');
 t.after(server.close);
 const [alice,bob,carol]=['alice','bob','carol'].map(()=>client(server.origin));
 const act=(player,action,options)=>player.request('demo/social',command({action,...options}));
 const profile=async(player,visibility='friends')=>{
  const result=await act(player,'profile',{avatar:1,visibility,ranked:true});
  assert.equal(result.status,200);
  return (await player.request('demo/social')).profile;
 };
 for(const player of [alice,bob,carol])await player.request('bootstrap',{});
 const a=await profile(alice),b=await profile(bob);
 await profile(carol);
 const link='demo/social?world='+a.id;
 assert.equal((await bob.request(link)).status,404);
 assert.equal((await bob.request('demo/social?search='+a.code)).found.id,a.id);
 assert.equal((await act(bob,'request',{target:a.id})).status,200);
 assert.equal((await alice.request('state')).state.notifications[0].event,'request');
 assert.equal((await act(alice,'accept',{target:b.id})).status,200);
 const visit=await bob.request(link);
 assert.equal(visit.status,200);
 assert.equal(visit.scene.tiles.length,7);
 assert.equal(visit.world.ep,undefined);
 assert.equal(visit.world.owner,undefined);
 assert.equal((await carol.request(link)).status,404);
 assert.equal((await act(bob,'like',{target:a.id})).status,200);
 assert.equal((await act(bob,'like',{target:a.id})).status,200);
 assert.equal((await bob.request(link)).world.likes,1);
 await profile(alice,'public');
 assert.equal((await carol.request('demo/social')).discovery.liked[0].id,a.id);
 assert.equal((await carol.request('demo/social')).boards.global[0].id,a.id);
 await profile(alice,'private');
 assert.equal((await bob.request(link)).status,404);
 await profile(alice,'public');
 assert.equal((await act(alice,'block',{target:b.id})).status,200);
 assert.equal((await bob.request(link)).status,404);
 assert.equal((await bob.request('demo/social')).boards.global.length,0);
 assert.equal((await carol.request(link)).world.likes,0);
 assert.equal((await act(bob,'request',{target:a.id})).error,'WORLD_UNAVAILABLE');
});
test('browser-isolated guest, spin receipts, placement/move/rotate/store, and restart recovery',async t=>{
 const folder=mkdtempSync(join(tmpdir(),'w2w-backend-'));
 const db=join(folder,'demo.sqlite');
 let server=await open(db,draws(35,90,0,1));
 t.after(async()=>{await server.close();rmSync(folder,{recursive:true,force:true})});
 const player=client(server.origin);
 assert.equal((await player.request('state')).status,401);
 const {state:first}=await player.request('bootstrap',{});
 assert.deepEqual([first.ep,first.coins,first.tiles.length,first.cards.length],[90,500,7,4]);
 assert.equal((await player.request('bootstrap',{})).state.cards[0].instanceId,first.cards[0].instanceId);
 assert.equal((await player.request('spin',command(),'http://example.test')).status,403);
 const key=command();
 const spin=await player.request('spin',key);
 assert.deepEqual(spin.reward.cardIds,['C001','C003']);
 assert.equal(spin.state.ep,60);
 assert.deepEqual((await player.request('spin',key)).reward,spin.reward);
 assert.equal((await player.request('spin',{...key,modified:true})).error,'IDEMPOTENCY_CONFLICT');
 const card=spin.state.cards.at(-1), id=card.instanceId;
 const place=await player.request('world',command({action:'place',revision:0,instanceId:id,q:0,r:0}));
 assert.equal(place.state.restoredCount,1);
 assert.equal(place.state.score,10);
 assert.equal((await player.request('world',command({action:'place',revision:1,instanceId:first.cards[0].instanceId,q:0,r:0}))).error,'TILE_OCCUPIED');
 assert.equal((await player.request('world',command({action:'rotate',revision:0,instanceId:id}))).error,'STALE_REVISION');
 const rotated=await player.request('world',command({action:'rotate',revision:1,instanceId:id}));
 assert.equal(rotated.state.cards.find(c=>c.instanceId===id).rotation,1);
 assert.equal((await player.request('world',command({action:'move',revision:2,instanceId:id,q:9,r:0}))).error,'TILE_NOT_FOUND');
 const moved=await player.request('world',command({action:'move',revision:2,instanceId:id,q:1,r:0}));
 assert.equal(moved.state.restoredCount,2);
 const stored=await player.request('world',command({action:'store',revision:3,instanceId:id}));
 assert.equal(stored.state.cards.find(c=>c.instanceId===id).q,null);
 assert.equal(stored.state.restoredCount,2);
 const stranger=client(server.origin);
 await stranger.request('bootstrap',{});
 assert.equal((await stranger.request('world',command({action:'place',revision:0,instanceId:id,q:0,r:0}))).error,'CARD_NOT_FOUND');
 await server.close();
 server=await open(db);
 const restored=await client(server.origin,player.cookie()).request('state');
 assert.equal(restored.state.revision,4);
 assert.equal(restored.state.ep,60);
 assert.equal(restored.state.restoredCount,2);
 assert.equal(restored.state.cards.length,6);
});
test('concurrent spin cannot overdraw and the simulated scan endpoint is removed',async t=>{
 const server=await open(':memory:',()=>0);
 t.after(()=>server.close());
 const player=client(server.origin);
 await player.request('bootstrap',{});
 const spins=await Promise.all(Array.from({length:4},()=>player.request('spin',command())));
 assert.equal(spins.filter(r=>r.status===200).length,3);
 assert.equal(spins.filter(r=>r.error==='INSUFFICIENT_EP').length,1);
 assert.equal((await player.request('demo/scan',command({sample:'food'}))).status,404);
 assert.equal((await player.request('state')).state.ep,0);
});

test('placing a Legendary unlocks expansion, and storing it preserves best level and restoration',async t=>{
 const server=await open(':memory:',draws(93,0));
 t.after(()=>server.close());
 const player=client(server.origin);
 await player.request('bootstrap',{});
 assert.equal((await player.request('world',command({action:'expand',revision:0}))).error,'LEVEL_LOCKED');
 const {state:afterSpin}=await player.request('spin',command());
 const card=afterSpin.cards.find(c=>c.cardId==='L001');
 const {state:placed}=await player.request('world',command({action:'place',revision:0,instanceId:card.instanceId,q:0,r:0}));
 assert.deepEqual([placed.level,placed.score],[3,150]);
 const expand=command({action:'expand',revision:1});
 const expanded=await player.request('world',expand);
 assert.deepEqual([expanded.state.radius,expanded.state.tiles.length,expanded.state.coins,expanded.state.restoredCount],[2,19,200,1]);
 assert.equal((await player.request('world',expand)).state.coins,200);
 const {state:stored}=await player.request('world',command({action:'store',revision:2,instanceId:card.instanceId}));
 assert.deepEqual([stored.level,stored.score,stored.restoredCount],[3,0,1]);
});

test('cloud sandbox runtime exposes only a configuration and blocks Demo commands',async t=>{
 const server=createGameServer({cloudConfig:{mode:'cloud-sandbox',url:'https://fixture.example.invalid',publishableKey:'sb_publishable_fixture'}});
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port;
 const player=client(origin);
 assert.equal((await player.request('runtime')).mode,'cloud-sandbox');
 assert.equal((await player.request('bootstrap',{})).status,404);
 assert.equal((await player.request('demo/scan',command({sample:'food'}))).status,404);
});

test('daily quest completion, one-time claims and notification read state stay with the guest',async t=>{
 const server=await open(':memory:',draws(35,0,0));
 t.after(()=>server.close());
 const player=client(server.origin),other=client(server.origin);
 const {state:first}=await player.request('bootstrap',{});
 await other.request('bootstrap',{});
 const {date,entries}=first.dailyQuests;
 assert.equal(entries.length,3);
 const claim=command({quest:'spin',date});
 assert.equal((await player.request('demo/quests/claim',claim)).error,'QUEST_INCOMPLETE');
 const spin=command();
 const {state:spun}=await player.request('spin',spin);
 assert.equal(spun.dailyQuests.entries.find(q=>q.id==='spin').progress,1);
 assert.equal(spun.notifications.length,1);
 assert.equal((await player.request('spin',spin)).state.notifications.length,1);
 assert.equal((await player.request('demo/quests/claim',command({quest:'spin',date:'2000-01-01'}))).error,'QUEST_DAY_CHANGED');
 assert.equal((await player.request('demo/quests/claim',claim)).state.coins,525);
 assert.equal((await player.request('demo/quests/claim',claim)).state.coins,525);
 assert.equal((await player.request('demo/quests/claim',command({quest:'spin',date}))).error,'QUEST_ALREADY_CLAIMED');
 const notification=spun.notifications[0].id;
 assert.equal((await other.request('demo/notifications/read',command({id:notification}))).status,404);
 assert.equal((await player.request('demo/notifications/read',command({id:notification}))).state.notifications[0].read,true);
 assert.equal((await client(server.origin,player.cookie()).request('state')).state.notifications[0].read,true);
 assert.deepEqual((await other.request('state')).state.notifications,[]);
});
