import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration=readFileSync(new URL('../supabase/migrations/20261202124108_p0_gameplay_foundation.sql',import.meta.url),'utf8');
const worldAppearance=readFileSync(new URL('../supabase/migrations/20261203140000_world_appearance.sql',import.meta.url),'utf8');
const cloudEconomy=readFileSync(new URL('../supabase/migrations/20261203160000_cloud_demo_economy.sql',import.meta.url),'utf8');
const cloudProgression=readFileSync(new URL('../supabase/migrations/20261203170000_cloud_demo_progression.sql',import.meta.url),'utf8');
const actor='00000000-0000-0000-0000-000000000001';
const playerA='00000000-0000-0000-0000-000000000011';
const playerB='00000000-0000-0000-0000-000000000012';

test('P0 PostgreSQL migration creates the catalogue, protects owner reads and keeps tiles restored',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 // Minimal Auth and role fixture. This does not run Supabase Auth or its gateway.
 await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
  $$;
 `);
 await db.exec(migration);
 const catalogue=await db.query('select count(*)::int as count from public.card_definitions');
 assert.equal(catalogue.rows[0].count,16);
 const {rows:[{world_id:world}]}=await db.query('insert into w2w_private.players(player_id) values ($1),($2) returning player_id',[playerA,playerB])
   .then(async()=>{
     await db.query('insert into auth.users(id) values ($1)',[actor]);
     await db.query('insert into w2w_private.player_identities(auth_user_id,player_id) values ($1,$2)',[actor,playerA]);
     return db.query('insert into public.worlds(owner_id) values ($1),($2) returning world_id',[playerA,playerB]);
   });
 const {rows:[{instance_id:instance}]}=await db.query("insert into public.card_instances(owner_id,card_id) values ($1,'C001') returning instance_id",[playerA]);
 await db.query('insert into public.world_tiles(world_id,q,r) values ($1,0,0)',[world]);
 await assert.rejects(db.query('insert into public.world_tiles(world_id,q,r) values ($1,2,0)',[world]),{code:'23514'});
 await db.query('insert into public.placed_objects(instance_id,owner_id,world_id,q,r) values ($1,$2,$3,0,0)',[instance,playerA,world]);
 await db.query('delete from public.placed_objects where instance_id=$1',[instance]);
 assert.ok((await db.query('select restored_at from public.world_tiles where world_id=$1',[world])).rows[0].restored_at);
 await db.exec('set role authenticated');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
 assert.deepEqual((await db.query('select owner_id from public.worlds')).rows,[{owner_id:playerA}]);
 await assert.rejects(db.query('update public.worlds set revision=5'),{code:'42501'});
 await assert.rejects(db.query('select * from w2w_private.player_identities'),{code:'42501'});
 await db.exec('reset role; set role anon');
 assert.equal((await db.query('select count(*)::int as count from public.card_definitions')).rows[0].count,16);
 await assert.rejects(db.query('select * from public.worlds'),{code:'42501'});
});

test('Cloud Demo economy migration enforces shop, daily login, quest rewards, and private notifications',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false,raw_user_meta_data jsonb default '{}'::jsonb,app_metadata jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 `);
 const names=['20261202124108_p0_gameplay_foundation.sql','20261202130257_p0_cloud_guest_world.sql','20261202132332_cloud_spin_and_impact.sql','20261202132920_cloud_verification_rewards.sql','20261202135058_verification_intake.sql','20261202140000_remove_spin_items.sql','20261203140000_world_appearance.sql','20261203143000_web_readiness.sql','20261203150000_username_password_auth.sql'];
 for(const name of names) await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
 await db.exec(cloudEconomy);
 await db.exec(cloudProgression);
 const actor='00000000-0000-0000-0000-000000000041';
 await db.query('insert into auth.users(id) values ($1)',[actor]);
 await db.exec('set role authenticated');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
 const state=async()=> (await db.query('select public.w2w_state() as state')).rows[0].state;
 let snapshot=await (async()=> (await db.query('select public.w2w_bootstrap() as state')).rows[0].state)();
 assert.equal(snapshot.features.login.slot,1);
 assert.equal(snapshot.dailyQuests.entries.length,4);
 assert.equal(snapshot.spinEnabled,true);
 const shop='00000000-0000-0000-0000-000000000042';
 snapshot=await (await db.query("select public.w2w_shop($1,'C001') as state",[shop])).rows[0].state;
 assert.equal(snapshot.coins,425);
 assert.equal(snapshot.cards.length,5);
 const login='00000000-0000-0000-0000-000000000043';
 snapshot=await (await db.query('select public.w2w_login_claim($1) as state',[login])).rows[0].state;
 assert.equal(snapshot.coins,445);
 const place='00000000-0000-0000-0000-000000000044';
 const card=snapshot.cards.find(value=>value.cardId==='C001').instanceId;
 snapshot=await (await db.query("select public.w2w_world($1,0,'place',$2,0::smallint,0::smallint) as state",[place,card])).rows[0].state;
 assert.equal(snapshot.dailyQuests.entries.find(value=>value.id==='place').progress,1);
 assert.equal(snapshot.dailyQuests.entries.find(value=>value.id==='restore').progress,1);
 assert.ok(snapshot.notifications.some(value=>value.kind==='quest-ready'&&value.quest==='place'));
 const claim='00000000-0000-0000-0000-000000000045';
 snapshot=await (await db.query("select public.w2w_quest_claim($1,'place',$2::date) as state",[claim,snapshot.dailyQuests.date])).rows[0].state;
 assert.equal(snapshot.coins,470);
 assert.equal(snapshot.dailyQuests.entries.find(value=>value.id==='place').claimed,true);
 const replay=await (await db.query("select public.w2w_quest_claim($1,'place',$2::date) as state",[claim,snapshot.dailyQuests.date])).rows[0].state;
 assert.equal(replay.coins,470);
 await assert.rejects(db.query("select public.w2w_quest_claim($1,'place',$2::date)",['00000000-0000-0000-0000-000000000046',snapshot.dailyQuests.date]),{message:/CLAIMED/});
 const current=await state();
 assert.equal(current.coins,470);
 const playerId=(await db.query('select w2w_private.current_player_id() as id')).rows[0].id;
 await db.exec('reset role; set role service_role');
 await db.query("insert into public.card_instances(owner_id,card_id) values ($1,'L001')",[playerId]);
 await db.exec('reset role; set role authenticated');
 const latest=await state();
 const openTile=latest.tiles.find(tile=>!tile.restored);
 const legendary=(await db.query("select instance_id from public.card_instances where owner_id=$1 and card_id='L001'",[playerId])).rows[0].instance_id;
 snapshot=await (await db.query("select public.w2w_world($1,$2,'place',$3,$4::smallint,$5::smallint) as state",[randomUUID(),latest.revision,legendary,openTile.q,openTile.r])).rows[0].state;
 assert.equal(snapshot.level,3);
 snapshot=await (await db.query("select public.w2w_milestone_claim($1,'level') as state",[randomUUID()])).rows[0].state;
 assert.equal(snapshot.coins,620);
 snapshot=await (await db.query('select public.w2w_expand($1,$2) as state',[randomUUID(),snapshot.revision])).rows[0].state;
 assert.equal(snapshot.radius,2);
 assert.equal(snapshot.tiles.length,19);
 for(const place of ['tha-phae','doi-suthep']) snapshot=await (await db.query('select public.w2w_travel_visit($1,$2) as state',[randomUUID(),place])).rows[0].state;
 assert.equal(Object.keys(snapshot.features.stamps).length,3);
 snapshot=await (await db.query("select public.w2w_milestone_claim($1,'passport') as state",[randomUUID()])).rows[0].state;
 assert.equal(snapshot.coins,420);
 const spinId='00000000-0000-0000-0000-000000000049';
 const spin=await (await db.query('select public.w2w_spin($1) as result',[spinId])).rows[0].result;
 assert.equal(spin.state.ep,60);
 assert.ok(['coins','common','rare','epic','legendary','item'].includes(spin.reward.segment));
 assert.equal(spin.state.dailyQuests.entries.find(value=>value.id==='spin').progress,1);
 const spinReplay=await (await db.query('select public.w2w_spin($1) as result',[spinId])).rows[0].result;
 assert.equal(spinReplay.state.ep,60);
});

test('cloud P0 keeps the same starter and world after linking the same Auth identity',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key,email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
  $$;
 `);
 await db.exec(migration);
 await db.exec(readFileSync(new URL('../supabase/migrations/20261202130257_p0_cloud_guest_world.sql',import.meta.url),'utf8'));
 const other='00000000-0000-0000-0000-000000000002';
 const idem='00000000-0000-0000-0000-000000000020';
 await db.query('insert into auth.users(id) values ($1),($2)',[actor,other]);
 await db.exec('set role anon');
 await assert.rejects(db.query('select public.w2w_bootstrap()'),{code:'42501'});
 await db.exec('reset role; set role authenticated');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
 const snapshot=async fn=>(await db.query('select public.'+fn+'() as state')).rows[0].state;
 const first=await snapshot('w2w_bootstrap');
 assert.deepEqual([first.ep,first.coins,first.tiles.length,first.cards.length],[90,500,7,4]);
 assert.deepEqual(await snapshot('w2w_bootstrap'),first);
 const card=first.cards[0].instanceId;
 const place='select public.w2w_world($1,0,\'place\',$2,$3::smallint,0::smallint) as state';
 const run=q=>db.query(place,[idem,card,q]).then(({rows})=>rows[0].state);
 const placed=await run(0);
 assert.equal(placed.restoredCount,1);
 assert.equal(placed.revision,1);
 assert.deepEqual(await run(0),placed);
 await assert.rejects(run(1),{message:'IDEMPOTENCY_CONFLICT'});
 // The SQL layer uses the same identifier after an in-place Auth update.
 await db.exec('reset role');
 await db.query("update auth.users set email='fixture@example.invalid' where id=$1",[actor]);
 assert.equal((await db.query('select count(*)::int as count from w2w_private.starter_claims')).rows[0].count,1);
 await db.exec('set role authenticated');
 assert.deepEqual(await snapshot('w2w_bootstrap'),placed);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
 const otherWorld=await snapshot('w2w_bootstrap');
 assert.equal(otherWorld.restoredCount,0);
 await assert.rejects(run(0),{message:'CARD_NOT_FOUND'});
});

test('Cloud appearance preserves the saved heading and paint through store and place and rejects another owner',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
  $$;
 `);
 for(const filename of [
  '20261202124108_p0_gameplay_foundation.sql','20261202130257_p0_cloud_guest_world.sql',
  '20261202132332_cloud_spin_and_impact.sql'
 ])await db.exec(readFileSync(new URL('../supabase/migrations/'+filename,import.meta.url),'utf8'));
 const other='00000000-0000-0000-0000-000000000002';
 await db.query('insert into auth.users(id) values ($1),($2)',[actor,other]);
 await db.exec('set role authenticated');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
 const state=async query=>(await db.query(query)).rows[0].state;
 const card=(await state('select public.w2w_bootstrap() state')).cards[0].instanceId;
 const world=async(revision,action)=>(await db.query(
  'select public.w2w_world(gen_random_uuid(),$1,$2,$3,0::smallint,0::smallint) state',[revision,action,card]
 )).rows[0].state;
 await world(0,'place');
 await world(1,'rotate');
 await db.exec('reset role');
 await db.exec(worldAppearance);
 await db.exec('set role authenticated');
 const before=await state('select public.w2w_state() state');
 assert.equal(before.appearanceEnabled,true);
 assert.equal(before.cards.find(item=>item.instanceId===card).rotation,1);
 const requestId=randomUUID();
 const customize=(heading,paint)=>db.query('select public.w2w_customize($1,2,$2,$3,$4) state',[requestId,card,heading,paint]).then(result=>result.rows[0].state);
 await assert.rejects(customize(6,'moss'),{message:'INVALID_APPEARANCE'});
 const updated=await customize(5,'lagoon');
 assert.deepEqual(await customize(5,'lagoon'),updated);
 await assert.rejects(customize(4,'lagoon'),{message:'IDEMPOTENCY_CONFLICT'});
 await world(3,'store');
 const after=(await world(4,'place')).cards.find(item=>item.instanceId===card);
 assert.deepEqual([after.rotation,after.paint],[5,'lagoon']);
 await assert.rejects(db.query("update public.card_instances set paint='slate'"),{code:'42501'});
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
 await state('select public.w2w_bootstrap() state');
 await assert.rejects(db.query('select public.w2w_customize($1,0,$2,0,null)',[randomUUID(),card]),{message:'CARD_NOT_PLACED'});
});

test('Cloud spin and EP verify approved rules, atomic rewards, and private impact',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key,is_anonymous boolean default true,email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
  $$;
 `);
 await db.exec(migration);
 for(const name of [
   '20261202130257_p0_cloud_guest_world.sql',
   '20261202132332_cloud_spin_and_impact.sql',
   '20261202132920_cloud_verification_rewards.sql',
   '20261202135058_verification_intake.sql',
   '20261202140000_remove_spin_items.sql',
   '20261203140000_world_appearance.sql',
   '20261203143000_web_readiness.sql'
 ]){
   await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
 }
 const other=randomUUID();
 await db.query('insert into auth.users(id) values ($1),($2)',[actor,other]);
 const as=async uid=>{
   await db.exec('reset role; set role authenticated');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
 };
 const state=async fn=>(await db.query('select public.'+fn+'() as value')).rows[0].value;
 await as(actor);
 assert.equal((await state('w2w_bootstrap')).spinEnabled,false);
 const id=randomUUID();
 const spin=async request=>(await db.query('select public.w2w_spin($1) as value',[request])).rows[0].value;
 await assert.rejects(spin(id),{message:'FEATURE_PENDING'});
 assert.equal((await state('w2w_state')).ep,90);
 await assert.rejects(state('w2w_impact'),{message:'IMPACT_ACCOUNT_REQUIRED'});
 await assert.rejects(state('w2w_waste_history'),{message:'IMPACT_ACCOUNT_REQUIRED'});
 await as(other);
 await state('w2w_bootstrap');
 await db.exec('reset role');
 const {rows:[{config_id:config}]}=await db.query(`insert into w2w_private.game_config_versions
   (config_version,rules,published_at) values ('test-fixture',$1,now()) returning config_id`,
   [JSON.stringify({
     globalSpin:{ticketCount:2,hammerCount:1,commonWithReplacement:false,
       pools:{common:{C001:1,C003:1},rare:{R001:1},epic:{E001:1},legendary:{L001:1}}},
     verificationRewards:{capHandling:'partial',incorrectRule:'first_reward_per_day',
       timezone:'Asia/Bangkok',dailyMaxSubmissions:8,replayHours:12}
   })]);
 // Controlled entropy is injected into this test database only.
 await db.exec(`create sequence spin_fixture;
   create or replace function w2w_private.spin_draw(bound integer)
   returns integer language sql set search_path='' as $$
     select (array[35,80,0,0,95,0,0,0])[nextval('public.spin_fixture')] $$;`);
 await as(actor);
 const common=await spin(id);
 assert.deepEqual(common.reward.cardIds,['C001','C003']);
 assert.equal(common.state.ep,60);
 assert.equal(common.state.cards.length,6);
 assert.deepEqual(await spin(id),common);
 const item=await spin(randomUUID());
 assert.equal(item.reward.quantity,2);
 assert.equal(item.state.specialItems.ticket,2);
 assert.equal(item.state.ep,30);
 const coins=await spin(randomUUID());
 assert.equal(coins.state.coins,600);
 assert.equal(coins.state.ep,0);
 await assert.rejects(spin(randomUUID()),{message:'INSUFFICIENT_EP'});
 await db.exec('reset role');
 await db.query('update auth.users set is_anonymous=false,email_confirmed_at=now() where id=$1 or id=$2',[actor,other]);
 await db.query(`
   insert into w2w_private.verification_submissions
     (owner_id,config_id,status,verdict,waste_category,business_date,accepted_at,finished_at)
   select p.player_id,$1,'finalized',v.verdict,'food',current_date,now(),now()
   from w2w_private.player_identities p
   cross join (values ('verified_correct'),('verified_incorrect'),('duplicate'),('inconclusive')) v(verdict)
   where p.auth_user_id=$2`,[config,actor]);
 await as(other);
 assert.deepEqual(await state('w2w_impact'),{verifiedActions:0,decided:0,byCategory:{}});
 assert.deepEqual(await state('w2w_waste_history'),[]);
 await as(actor);
 assert.deepEqual(await state('w2w_impact'),{verifiedActions:1,decided:2,byCategory:{food:1}});
 await assert.rejects(db.query('select * from w2w_private.verification_submissions'),{code:'42501'});
 const finalizeSql='select public.w2w_finalize_verification($1,$2,$3) as value';
 const detailedSql='select public.w2w_finalize_verification_details($1,$2,$3,$4,$5) as value';
 await assert.rejects(db.query(finalizeSql,[randomUUID(),'verified_correct','food']),{code:'42501'});
 await assert.rejects(db.query(detailedSql,[randomUUID(),'verified_correct','food','food','rice']),{code:'42501'});
 await db.exec('reset role');
 const {rows:[{config_id:draft}]}=await db.query(
   "insert into w2w_private.game_config_versions(config_version,rules) values('draft','{}') returning config_id");
 const createJob=async version=>{
   const {rows:[{submission_id}]}=await db.query(`
     insert into w2w_private.verification_submissions(owner_id,config_id,status,business_date,accepted_at)
     select player_id,$1,'processing',current_date,now()
     from w2w_private.player_identities where auth_user_id=$2 returning submission_id`,[version,actor]);
   return submission_id;
 };
 const awaitingApproval=await createJob(draft);
 const incorrect=await createJob(config);
 const repeatIncorrect=await createJob(config);
 const foods=await Promise.all(Array.from({length:4},()=>createJob(config)));
 const recycling=await createJob(config);
 const partial=await createJob(config);
 const overCap=await createJob(config);
 const finalize=async (job,verdict,category)=>(await db.query(finalizeSql,[job,verdict,category])).rows[0].value;
 await db.exec('set role service_role');
 await assert.rejects(finalize(awaitingApproval,'verified_correct','food'),{message:'VERIFICATION_REWARDS_PENDING'});
 assert.equal((await finalize(incorrect,'verified_incorrect','general')).awardedEp,2);
 assert.equal((await finalize(repeatIncorrect,'verified_incorrect','food')).awardedEp,0);
 for(const job of foods)assert.equal((await finalize(job,'verified_correct','food')).awardedEp,20);
 const details=await db.query(detailedSql,[recycling,'verified_correct','recyclable','recyclable','plastic_bottle']);
 assert.equal(details.rows[0].value.awardedEp,15);
 assert.equal((await finalize(partial,'verified_correct','food')).awardedEp,3);
 assert.equal((await finalize(partial,'verified_correct','food')).awardedEp,3);
 await assert.rejects(finalize(partial,'verified_incorrect','food'),{message:'VERIFICATION_CONFLICT'});
 assert.equal((await finalize(overCap,'verified_correct','food')).awardedEp,0);
 await as(actor);
 assert.equal((await state('w2w_state')).ep,100);
 assert.deepEqual(await state('w2w_impact'),{verifiedActions:8,decided:11,byCategory:{food:7,general:0,recyclable:1}});
 assert.deepEqual((await state('w2w_waste_history')).find(item=>item.id===recycling),{
  id:recycling,at:(await state('w2w_waste_history')).find(item=>item.id===recycling).at,
  verdict:'verified_correct',category:'recyclable',binCategory:'recyclable',itemCode:'plastic_bottle',awardedEp:15
 });
 const intakeSql='select public.w2w_begin_verification($1,$2,$3) as value';
 const digest='a'.repeat(64);
 await assert.rejects(db.query(intakeSql,[actor,randomUUID(),digest]),{code:'42501'});
 await db.exec('reset role; set role service_role');
 const begin=async (player,id)=>(await db.query(intakeSql,[player,id,digest])).rows[0].value;
 const request=randomUUID();
 const firstJob=await begin(actor,request);
 assert.equal(firstJob.status,'started');
 assert.deepEqual(await begin(actor,request),{status:'processing'});
 assert.deepEqual(await begin(actor,randomUUID()),{status:'duplicate'});
 assert.equal((await begin(other,randomUUID())).status,'started');
 await finalize(firstJob.submissionId,'inconclusive',null);
 assert.deepEqual(await begin(actor,request),{status:'finalized',verdict:'inconclusive',awardedEp:0});
});
