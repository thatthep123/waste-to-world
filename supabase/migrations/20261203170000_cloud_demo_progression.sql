begin;

-- Owner's latest approval: use the existing Demo pool and score tables in the
-- isolated Cloud Sandbox. These values do not amend the GDD document.
alter table w2w_private.player_game_features
  add column travel_stamps jsonb not null default '{}'::jsonb check(jsonb_typeof(travel_stamps)='object');
alter table public.worlds add column score_changed_at timestamptz;

do $$
declare prior_rules jsonb;
begin
  select rules into prior_rules from w2w_private.game_config_versions
    where published_at is not null and retired_at is null for update;
  if prior_rules is not null then
    update w2w_private.game_config_versions set retired_at=now()
      where published_at is not null and retired_at is null;
  end if;
  insert into w2w_private.game_config_versions(config_version,rules,published_at)
  values ('cloud-demo-baseline-20261203',coalesce(prior_rules,'{}'::jsonb)||jsonb_build_object('globalSpin',jsonb_build_object(
    'commonWithReplacement',true,'ticketCount','1','hammerCount','1','pools',jsonb_build_object(
      'common',jsonb_build_object('C001',1,'C003',1,'C005',1,'C007',1,'C011',1,'C015',1),
      'rare',jsonb_build_object('R001',1,'R002',1,'R003',1,'R004',1),
      'epic',jsonb_build_object('E001',1,'E002',1),
      'legendary',jsonb_build_object('L001',1)))),now());
end $$;

create function w2w_private.demo_score(p_world uuid)
returns void language plpgsql security definer set search_path='' as $$
declare score numeric; unique_cards integer; target_level smallint;
begin
  select coalesce(sum(case left(c.card_id,1)
      when 'C' then (array[10,15,20])[c.level]
      when 'R' then (array[30,45,60])[c.level]
      when 'E' then (array[70,105,140])[c.level]
      when 'L' then (array[150,225,300])[c.level] end),0),count(distinct c.card_id)
    into score,unique_cards
    from public.placed_objects o join public.card_instances c using(instance_id)
    where o.world_id=p_world;
  score:=score*(100+case when unique_cards>=16 then 25 when unique_cards>=13 then 20 when unique_cards>=9 then 15 when unique_cards>=6 then 10 when unique_cards>=3 then 5 else 0 end)/100.0;
  target_level:=case when score>=1600 then 10 when score>=1200 then 9 when score>=900 then 8 when score>=650 then 7 when score>=450 then 6 when score>=300 then 5 when score>=180 then 4 when score>=100 then 3 when score>=50 then 2 else 1 end;
  update public.worlds set current_score=score,best_level=greatest(best_level,target_level),
    score_changed_at=case when current_score is distinct from score then now() else score_changed_at end
    where world_id=p_world;
end;
$$;
create function w2w_private.track_demo_score()
returns trigger language plpgsql security definer set search_path='' as $$
declare target_world uuid;
begin
  if tg_table_name='placed_objects' then
    target_world:=case when tg_op='DELETE' then old.world_id else new.world_id end;
    perform w2w_private.demo_score(target_world);
    if tg_op='UPDATE' and old.world_id is distinct from new.world_id then perform w2w_private.demo_score(old.world_id); end if;
  else
    select world_id into target_world from public.placed_objects where instance_id=case when tg_op='DELETE' then old.instance_id else new.instance_id end;
    if target_world is not null then perform w2w_private.demo_score(target_world); end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end;
$$;
create trigger w2w_score_placed after insert or update or delete on public.placed_objects
for each row execute function w2w_private.track_demo_score();
create trigger w2w_score_upgrade after update of level or delete on public.card_instances
for each row execute function w2w_private.track_demo_score();

create function w2w_private.p1_travel_visit(p_idempotency uuid,p_place text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player uuid:=w2w_private.current_player_id(); f w2w_private.player_game_features%rowtype; fp text; at_time timestamptz:=now();
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  if p_place not in ('tha-phae','doi-suthep') then raise exception 'INVALID_REQUEST' using errcode='P0001'; end if;
  perform 1 from public.worlds where owner_id=player for update;
  fp:=encode(sha256(convert_to(p_place,'UTF8')),'hex');
  if w2w_private.feature_receipt(player,'feature:travel',p_idempotency,fp) then return w2w_private.p0_state(); end if;
  select * into f from w2w_private.player_game_features where player_id=player for update;
  if f.travel_stamps ? p_place then raise exception 'TRAVEL_STAMPED' using errcode='P0001'; end if;
  update w2w_private.player_game_features set travel_stamps=travel_stamps||jsonb_build_object('chiang-mai',coalesce(travel_stamps->>'chiang-mai',at_time::text),p_place,at_time::text) where player_id=player;
  insert into w2w_private.command_receipts(player_id,operation,idempotency_key,request_fingerprint,result) values(player,'feature:travel',p_idempotency,fp,'{}'::jsonb);
  perform w2w_private.feature_notification(player,'travel-stamp',jsonb_build_object('place',p_place));
  return w2w_private.p0_state();
end;
$$;
create function public.w2w_travel_visit(idempotency uuid,place text)
returns jsonb language sql security invoker set search_path='' as $$ select w2w_private.p1_travel_visit(idempotency,place) $$;

create or replace function w2w_private.p0_state()
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  player uuid:=w2w_private.current_player_id(); snapshot jsonb; today date:=(now() at time zone 'Asia/Bangkok')::date;
  feature w2w_private.player_game_features%rowtype; restored integer; place_count integer;
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select * into feature from w2w_private.player_game_features where player_id=player;
  if not found then insert into w2w_private.player_game_features(player_id) values(player) returning * into feature; end if;
  if feature.daily_day<>today then
    update w2w_private.player_game_features set daily_day=today,daily_quests='{"place":{"progress":0,"claimed":false},"restore":{"progress":0,"claimed":false},"spin":{"progress":0,"claimed":false},"scan":{"progress":0,"claimed":false}}'::jsonb where player_id=player returning * into feature;
  end if;
  select count(*) filter(where restored_at is not null) into restored from public.world_tiles t join public.worlds w using(world_id) where w.owner_id=player;
  select count(*) into place_count from public.placed_objects o join public.worlds w using(world_id) where w.owner_id=player;
  select jsonb_build_object(
    'ep',(select balance from public.wallets where player_id=player and currency='ep'),'coins',(select balance from public.wallets where player_id=player and currency='coin'),
    'revision',w.revision,'radius',w.radius,'level',w.best_level,'score',w.current_score,'language',p.language,'tutorialSeen',p.tutorial_seen,'dailyEp',0,'appearanceEnabled',true,
    'spinEnabled',exists(select 1 from w2w_private.game_config_versions v where v.published_at<=now() and v.retired_at is null and jsonb_typeof(v.rules->'globalSpin')='object'),
    'history',(select coalesce(jsonb_agg(s.reward order by s.created_at desc,s.spin_id),'[]'::jsonb) from (select e.reward,e.created_at,e.spin_id from w2w_private.spin_events e where e.player_id=player order by e.created_at desc,e.spin_id limit 15) s),
    'specialItems',(select jsonb_build_object('ticket',coalesce(sum((reward->>'quantity')::integer) filter(where reward->>'item'='ticket'),0),'hammer',greatest(0,coalesce(sum((reward->>'quantity')::integer) filter(where reward->>'item'='hammer'),0)-feature.used_hammers)) from w2w_private.spin_events where player_id=player and reward_kind='special_item'),
    'restoredCount',restored,
    'tiles',(select coalesce(jsonb_agg(jsonb_build_object('q',t.q,'r',t.r,'restored',t.restored_at is not null) order by t.q,t.r),'[]'::jsonb) from public.world_tiles t where t.world_id=w.world_id),
    'cards',(select coalesce(jsonb_agg(jsonb_build_object('instanceId',c.instance_id,'cardId',c.card_id,'level',c.level,'q',o.q,'r',o.r,'rotation',coalesce(o.rotation,c.stored_rotation),'paint',c.paint) order by c.acquired_at,c.card_id,c.instance_id),'[]'::jsonb) from public.card_instances c left join public.placed_objects o using(instance_id) where c.owner_id=player),
    'features',jsonb_build_object('stamps',feature.travel_stamps,'login',jsonb_build_object('slot',case when feature.login_day=today then greatest(feature.login_streak,1) else case when feature.login_day=today-1 then (feature.login_streak%7)+1 else 1 end end,'claimed',feature.login_day=today),
      'milestones',jsonb_build_array(
        jsonb_build_object('id','restored','progress',least(3,restored),'claimed',coalesce((feature.milestone_claims->>'restored')::boolean,false)),
        jsonb_build_object('id','level','progress',least(3,w.best_level),'claimed',coalesce((feature.milestone_claims->>'level')::boolean,false)),
        jsonb_build_object('id','passport','progress',least(2,(select count(*) from jsonb_object_keys(feature.travel_stamps) key where key<>'chiang-mai')),'claimed',coalesce((feature.milestone_claims->>'passport')::boolean,false)),
        jsonb_build_object('id','first-tree','progress',least(1,restored),'claimed',coalesce((feature.milestone_claims->>'first-tree')::boolean,false)),
        jsonb_build_object('id','explorer','progress',least(1,(select count(*) from jsonb_object_keys(feature.travel_stamps) key where key<>'chiang-mai')),'claimed',coalesce((feature.milestone_claims->>'explorer')::boolean,false)))),
      'dailyQuests',jsonb_build_object('date',today,'entries',jsonb_build_array(
        jsonb_build_object('id','spin','target',1,'coins',25,'progress',coalesce((feature.daily_quests->'spin'->>'progress')::integer,0),'claimed',coalesce((feature.daily_quests->'spin'->>'claimed')::boolean,false)),
        jsonb_build_object('id','place','target',1,'coins',25,'progress',coalesce((feature.daily_quests->'place'->>'progress')::integer,0),'claimed',coalesce((feature.daily_quests->'place'->>'claimed')::boolean,false)),
        jsonb_build_object('id','restore','target',2,'coins',40,'progress',coalesce((feature.daily_quests->'restore'->>'progress')::integer,0),'claimed',coalesce((feature.daily_quests->'restore'->>'claimed')::boolean,false)),
        jsonb_build_object('id','scan','target',1,'coins',40,'progress',coalesce((feature.daily_quests->'scan'->>'progress')::integer,0),'claimed',coalesce((feature.daily_quests->'scan'->>'claimed')::boolean,false)))),
      'notifications',feature.notifications)
    into snapshot from public.worlds w join public.player_profiles p on p.player_id=w.owner_id where w.owner_id=player;
  if snapshot is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  return snapshot;
end;
$$;

-- The Demo Level 3/6/9 expansion costs and hex counts are now backed by the
-- same atomic wallet, world-tile, and idempotency protections in Cloud.
create function w2w_private.p1_expand(p_idempotency uuid,p_revision bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player uuid:=w2w_private.current_player_id(); w public.worlds%rowtype; target_radius smallint; cost integer; fp text; tx uuid:=gen_random_uuid();
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select * into w from public.worlds where owner_id=player for update;
  if not found then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  fp:=encode(sha256(convert_to(jsonb_build_array(p_revision,'expand')::text,'UTF8')),'hex');
  if w2w_private.feature_receipt(player,'world:expand',p_idempotency,fp) then return w2w_private.p0_state(); end if;
  if w.revision<>p_revision then raise exception 'STALE_REVISION' using errcode='P0001'; end if;
  if w.best_level>=9 and w.radius<4 then target_radius:=4;cost:=2500;
  elsif w.best_level>=6 and w.radius<3 then target_radius:=3;cost:=1000;
  elsif w.best_level>=3 and w.radius<2 then target_radius:=2;cost:=300;
  else raise exception 'LEVEL_LOCKED' using errcode='P0001'; end if;
  update public.wallets set balance=balance-cost where player_id=player and currency='coin' and balance>=cost;
  if not found then raise exception 'INSUFFICIENT_COINS' using errcode='P0001'; end if;
  update public.worlds set radius=target_radius,revision=revision+1 where world_id=w.world_id;
  insert into public.world_tiles(world_id,q,r)
    select w.world_id,q,r from generate_series(-target_radius::integer,target_radius::integer) as qs(q)
      cross join generate_series(-target_radius::integer,target_radius::integer) as rs(r)
    where greatest(abs(q),abs(r),abs(q+r))=target_radius;
  insert into w2w_private.wallet_ledger(player_id,currency,delta,source_kind,source_id) values(player,'coin',-cost,'expansion',tx);
  insert into w2w_private.command_receipts(player_id,operation,idempotency_key,request_fingerprint,result) values(player,'world:expand',p_idempotency,fp,'{}'::jsonb);
  return w2w_private.p0_state();
end;
$$;
create function public.w2w_expand(idempotency uuid,expected_revision bigint)
returns jsonb language sql security invoker set search_path='' as $$ select w2w_private.p1_expand(idempotency,expected_revision) $$;

create or replace function w2w_private.p1_milestone_claim(p_idempotency uuid,p_milestone text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player uuid:=w2w_private.current_player_id(); world public.worlds%rowtype; f w2w_private.player_game_features%rowtype; restored integer; stamps integer; target integer; amount integer; fp text;
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select * into world from public.worlds where owner_id=player for update;
  select * into f from w2w_private.player_game_features where player_id=player for update;
  select count(*) into restored from public.world_tiles where world_id=world.world_id and restored_at is not null;
  select count(*) into stamps from jsonb_object_keys(f.travel_stamps) key where key<>'chiang-mai';
  if p_milestone='restored' then target:=3;amount:=75;if restored<target then raise exception 'QUEST_INCOMPLETE' using errcode='P0001';end if;
  elsif p_milestone='level' then target:=3;amount:=150;if world.best_level<target then raise exception 'QUEST_INCOMPLETE' using errcode='P0001';end if;
  elsif p_milestone='passport' then target:=2;amount:=100;if stamps<target then raise exception 'QUEST_INCOMPLETE' using errcode='P0001';end if;
  elsif p_milestone='first-tree' then target:=1;amount:=0;if restored<target then raise exception 'QUEST_INCOMPLETE' using errcode='P0001';end if;
  elsif p_milestone='explorer' then target:=1;amount:=0;if stamps<target then raise exception 'QUEST_INCOMPLETE' using errcode='P0001';end if;
  else raise exception 'INVALID_REQUEST' using errcode='P0001'; end if;
  fp:=encode(sha256(convert_to(p_milestone,'UTF8')),'hex');
  if coalesce((f.milestone_claims->>p_milestone)::boolean,false) then
    if amount>0 and w2w_private.feature_receipt(player,'feature:milestone:'||p_milestone,p_idempotency,fp) then return w2w_private.p0_state(); end if;
    raise exception 'QUEST_ALREADY_CLAIMED' using errcode='P0001';
  end if;
  update w2w_private.player_game_features set milestone_claims=jsonb_set(milestone_claims,array[p_milestone],'true'::jsonb,true) where player_id=player;
  if amount>0 then perform w2w_private.p1_claim_coins(player,amount,'feature:milestone:'||p_milestone,p_idempotency,fp); end if;
  return w2w_private.p0_state();
end;
$$;

revoke all on function w2w_private.demo_score(uuid),w2w_private.track_demo_score(),w2w_private.p1_travel_visit(uuid,text),w2w_private.p1_expand(uuid,bigint),public.w2w_travel_visit(uuid,text),public.w2w_expand(uuid,bigint) from public,anon,authenticated;
grant execute on function w2w_private.p1_travel_visit(uuid,text),w2w_private.p1_expand(uuid,bigint),public.w2w_travel_visit(uuid,text),public.w2w_expand(uuid,bigint) to authenticated;

notify pgrst, 'reload schema';
commit;
