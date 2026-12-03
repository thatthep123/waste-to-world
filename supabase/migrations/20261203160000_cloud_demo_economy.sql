begin;

-- Owner-approved Cloud Sandbox economy. All rewards and costs are enforced server-side.
create table w2w_private.player_game_features (
  player_id uuid primary key references w2w_private.players(player_id) on delete cascade,
  login_day date,
  login_streak smallint not null default 0 check(login_streak between 0 and 7),
  daily_day date not null default (now() at time zone 'Asia/Bangkok')::date,
  daily_quests jsonb not null default '{"place":{"progress":0,"claimed":false},"restore":{"progress":0,"claimed":false},"spin":{"progress":0,"claimed":false},"scan":{"progress":0,"claimed":false}}'::jsonb,
  notifications jsonb not null default '[]'::jsonb check(jsonb_typeof(notifications)='array'),
  used_hammers integer not null default 0 check(used_hammers>=0),
  milestone_claims jsonb not null default '{}'::jsonb check(jsonb_typeof(milestone_claims)='object'),
  updated_at timestamptz not null default now()
);
insert into w2w_private.player_game_features(player_id)
select player_id from w2w_private.players on conflict do nothing;

create function w2w_private.init_player_game_features()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into w2w_private.player_game_features(player_id) values(new.player_id) on conflict do nothing;
  return new;
end;
$$;
create trigger w2w_init_player_game_features after insert on w2w_private.players
for each row execute function w2w_private.init_player_game_features();

create function w2w_private.feature_notification(p_player uuid,p_kind text,p_details jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare n jsonb;
begin
  n:=jsonb_build_object('id',gen_random_uuid(),'kind',p_kind,'at',now(),'read',false)||p_details;
  update w2w_private.player_game_features set notifications=(
    select coalesce(jsonb_agg(item order by ordinal),'[]'::jsonb)
    from jsonb_array_elements(jsonb_build_array(n)||notifications) with ordinality as entries(item,ordinal)
    where ordinal<=30
  ),updated_at=now()
    where player_id=p_player;
end;
$$;

create function w2w_private.feature_progress(p_player uuid,p_quest text,p_amount integer default 1)
returns void language plpgsql security definer set search_path='' as $$
declare day_today date:=(now() at time zone 'Asia/Bangkok')::date; entry jsonb; target integer;
begin
  if p_quest not in ('place','restore','spin','scan') or p_amount<1 then return; end if;
  target:=case p_quest when 'restore' then 2 else 1 end;
  update w2w_private.player_game_features set
    daily_quests=case when daily_day<>day_today then '{"place":{"progress":0,"claimed":false},"restore":{"progress":0,"claimed":false},"spin":{"progress":0,"claimed":false},"scan":{"progress":0,"claimed":false}}'::jsonb else daily_quests end,
    daily_day=day_today,updated_at=now()
    where player_id=p_player;
  select daily_quests->p_quest into entry from w2w_private.player_game_features where player_id=p_player;
  if coalesce((entry->>'progress')::integer,0)>=target then return; end if;
  update w2w_private.player_game_features set daily_quests=jsonb_set(daily_quests,array[p_quest],jsonb_build_object(
    'progress',least(target,coalesce((entry->>'progress')::integer,0)+p_amount),
    'claimed',coalesce((entry->>'claimed')::boolean,false)),true) where player_id=p_player;
  if least(target,coalesce((entry->>'progress')::integer,0)+p_amount)=target then
    perform w2w_private.feature_notification(p_player,'quest-ready',jsonb_build_object('quest',p_quest));
  end if;
end;
$$;

create function w2w_private.track_placed_quest()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then perform w2w_private.feature_progress(new.owner_id,'place',1); end if;
  return new;
end;
$$;
create trigger w2w_track_placed_quest after insert on public.placed_objects
for each row execute function w2w_private.track_placed_quest();

create function w2w_private.track_restored_quest()
returns trigger language plpgsql security definer set search_path='' as $$
declare owner uuid;
begin
  if old.restored_at is null and new.restored_at is not null then
    select owner_id into owner from public.worlds where world_id=new.world_id;
    if owner is not null then perform w2w_private.feature_progress(owner,'restore',1); end if;
  end if;
  return new;
end;
$$;
create trigger w2w_track_restored_quest after update of restored_at on public.world_tiles
for each row execute function w2w_private.track_restored_quest();

create function w2w_private.track_spin_quest()
returns trigger language plpgsql security definer set search_path='' as $$
begin perform w2w_private.feature_progress(new.player_id,'spin',1); return new; end;
$$;
create trigger w2w_track_spin_quest after insert on w2w_private.spin_events
for each row execute function w2w_private.track_spin_quest();

create function w2w_private.track_verification_quest()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.status is distinct from new.status and new.status='finalized' then
    if new.verdict='verified_correct' then perform w2w_private.feature_progress(new.owner_id,'scan',1); end if;
    perform w2w_private.feature_notification(new.owner_id,'scan',jsonb_build_object('verdict',new.verdict,'awardedEp',new.ep_awarded));
  end if;
  return new;
end;
$$;
create trigger w2w_track_verification_quest after update of status on w2w_private.verification_submissions
for each row execute function w2w_private.track_verification_quest();

-- Provide the approved feature state to all existing gameplay RPC responses.
create or replace function w2w_private.p0_state()
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  player uuid:=w2w_private.current_player_id(); snapshot jsonb; today date:=(now() at time zone 'Asia/Bangkok')::date;
  feature w2w_private.player_game_features%rowtype;
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select * into feature from w2w_private.player_game_features where player_id=player;
  if not found then insert into w2w_private.player_game_features(player_id) values(player) returning * into feature; end if;
  if feature.daily_day<>today then
    update w2w_private.player_game_features set daily_day=today,daily_quests='{"place":{"progress":0,"claimed":false},"restore":{"progress":0,"claimed":false},"spin":{"progress":0,"claimed":false},"scan":{"progress":0,"claimed":false}}'::jsonb
      where player_id=player returning * into feature;
  end if;
  select jsonb_build_object(
      'ep',(select balance from public.wallets where player_id=player and currency='ep'),
      'coins',(select balance from public.wallets where player_id=player and currency='coin'),
      'revision',w.revision,'radius',w.radius,'level',w.best_level,'score',w.current_score,
      'language',p.language,'tutorialSeen',p.tutorial_seen,'dailyEp',0,'appearanceEnabled',true,
      'spinEnabled',exists(select 1 from w2w_private.game_config_versions v where v.published_at<=now() and v.retired_at is null and jsonb_typeof(v.rules->'globalSpin')='object'),
      'history',(select coalesce(jsonb_agg(s.reward order by s.created_at desc,s.spin_id),'[]'::jsonb) from (select e.reward,e.created_at,e.spin_id from w2w_private.spin_events e where e.player_id=player order by e.created_at desc,e.spin_id limit 15) s),
      'specialItems',(select jsonb_build_object('ticket',coalesce(sum((reward->>'quantity')::integer) filter(where reward->>'item'='ticket'),0),'hammer',greatest(0,coalesce(sum((reward->>'quantity')::integer) filter(where reward->>'item'='hammer'),0)-feature.used_hammers)) from w2w_private.spin_events where player_id=player and reward_kind='special_item'),
      'restoredCount',(select count(*) from public.world_tiles t where t.world_id=w.world_id and t.restored_at is not null),
      'tiles',(select coalesce(jsonb_agg(jsonb_build_object('q',t.q,'r',t.r,'restored',t.restored_at is not null) order by t.q,t.r),'[]'::jsonb) from public.world_tiles t where t.world_id=w.world_id),
      'cards',(select coalesce(jsonb_agg(jsonb_build_object('instanceId',c.instance_id,'cardId',c.card_id,'level',c.level,'q',o.q,'r',o.r,'rotation',coalesce(o.rotation,c.stored_rotation),'paint',c.paint) order by c.acquired_at,c.card_id,c.instance_id),'[]'::jsonb) from public.card_instances c left join public.placed_objects o using(instance_id) where c.owner_id=player),
      'features',jsonb_build_object('stamps','{}'::jsonb,
        'login',jsonb_build_object('slot',case when feature.login_day=today then greatest(feature.login_streak,1) else case when feature.login_day=today-1 then (feature.login_streak%7)+1 else 1 end end,'claimed',feature.login_day=today),
        'milestones',jsonb_build_array(
          jsonb_build_object('id','restored','progress',least(3,(select count(*) from public.world_tiles t where t.world_id=w.world_id and t.restored_at is not null)),'claimed',coalesce((feature.milestone_claims->>'restored')::boolean,false)),
          jsonb_build_object('id','level','progress',least(3,w.best_level),'claimed',coalesce((feature.milestone_claims->>'level')::boolean,false)),
          jsonb_build_object('id','passport','progress',0,'claimed',coalesce((feature.milestone_claims->>'passport')::boolean,false)),
          jsonb_build_object('id','first-tree','progress',least(1,(select count(*) from public.world_tiles t where t.world_id=w.world_id and t.restored_at is not null)),'claimed',coalesce((feature.milestone_claims->>'first-tree')::boolean,false)),
          jsonb_build_object('id','explorer','progress',0,'claimed',coalesce((feature.milestone_claims->>'explorer')::boolean,false)))),
      'dailyQuests',jsonb_build_object('date',today,'entries',jsonb_build_array(
        jsonb_build_object('id','place','target',1,'coins',25,'progress',coalesce((feature.daily_quests->'place'->>'progress')::integer,0),'claimed',coalesce((feature.daily_quests->'place'->>'claimed')::boolean,false)),
        jsonb_build_object('id','restore','target',2,'coins',40,'progress',coalesce((feature.daily_quests->'restore'->>'progress')::integer,0),'claimed',coalesce((feature.daily_quests->'restore'->>'claimed')::boolean,false)))),
      'notifications',feature.notifications
    ) into snapshot from public.worlds w join public.player_profiles p on p.player_id=w.owner_id where w.owner_id=player;
  if snapshot is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  return snapshot;
end;
$$;

create function w2w_private.feature_receipt(p_player uuid,p_operation text,p_idempotency uuid,p_fingerprint text)
returns boolean language plpgsql security definer set search_path='' as $$
declare prior text;
begin
  if p_idempotency is null then raise exception 'INVALID_REQUEST' using errcode='P0001'; end if;
  select request_fingerprint into prior from w2w_private.command_receipts where player_id=p_player and operation=p_operation and idempotency_key=p_idempotency for update;
  if found then
    if prior<>p_fingerprint then raise exception 'IDEMPOTENCY_CONFLICT' using errcode='P0001'; end if;
    return true;
  end if;
  return false;
end;
$$;

create function w2w_private.p1_shop(p_idempotency uuid,p_card text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player uuid:=w2w_private.current_player_id(); world uuid; fingerprint text; tx uuid:=gen_random_uuid();
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  fingerprint:=encode(sha256(convert_to(jsonb_build_array(p_card,75)::text,'UTF8')),'hex');
  perform 1 from public.worlds where owner_id=player for update;
  if w2w_private.feature_receipt(player,'feature:shop',p_idempotency,fingerprint) then return w2w_private.p0_state(); end if;
  if p_card not in ('C001','C003','C005','C007','C011','C015') then raise exception 'INVALID_REQUEST' using errcode='P0001'; end if;
  update public.wallets set balance=balance-75 where player_id=player and currency='coin' and balance>=75;
  if not found then raise exception 'INSUFFICIENT_COINS' using errcode='P0001'; end if;
  insert into public.card_instances(owner_id,card_id) values(player,p_card);
  insert into w2w_private.wallet_ledger(player_id,currency,delta,source_kind,source_id) values(player,'coin',-75,'shop',tx);
  insert into w2w_private.command_receipts(player_id,operation,idempotency_key,request_fingerprint,result) values(player,'feature:shop',p_idempotency,fingerprint,'{}'::jsonb);
  return w2w_private.p0_state();
end;
$$;

create function w2w_private.p1_upgrade(p_idempotency uuid,p_instance uuid,p_hammer boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player uuid:=w2w_private.current_player_id(); world public.worlds%rowtype; card public.card_instances%rowtype; cost integer; copies integer; fp text; tx uuid:=gen_random_uuid(); feature w2w_private.player_game_features%rowtype;
begin
  if player is null or p_instance is null or p_hammer is null then raise exception 'INVALID_REQUEST' using errcode='P0001'; end if;
  select * into world from public.worlds where owner_id=player for update;
  if not found then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  fp:=encode(sha256(convert_to(jsonb_build_array(p_instance,p_hammer)::text,'UTF8')),'hex');
  if w2w_private.feature_receipt(player,'feature:upgrade',p_idempotency,fp) then return w2w_private.p0_state(); end if;
  select * into card from public.card_instances where instance_id=p_instance and owner_id=player for update;
  if not found then raise exception 'CARD_NOT_FOUND' using errcode='P0001'; end if;
  if world.best_level<2 then raise exception 'LEVEL_LOCKED' using errcode='P0001'; end if;
  cost:=case card.level when 1 then 100 when 2 then 250 else null end;
  if cost is null then raise exception 'MAX_CARD_LEVEL' using errcode='P0001'; end if;
  if p_hammer then
    select * into feature from w2w_private.player_game_features where player_id=player for update;
    if feature.used_hammers>=coalesce((select sum((reward->>'quantity')::integer) from w2w_private.spin_events where player_id=player and reward_kind='special_item' and reward->>'item'='hammer'),0) then raise exception 'ITEM_REQUIRED' using errcode='P0001'; end if;
  else
    select count(*) into copies from public.card_instances c where c.owner_id=player and c.card_id=card.card_id and c.level=1 and not exists(select 1 from public.placed_objects o where o.instance_id=c.instance_id) and c.instance_id<>p_instance;
    if copies<card.level then raise exception 'INSUFFICIENT_COPIES' using errcode='P0001'; end if;
    with spent as (select c.instance_id from public.card_instances c where c.owner_id=player and c.card_id=card.card_id and c.level=1 and c.instance_id<>p_instance and not exists(select 1 from public.placed_objects o where o.instance_id=c.instance_id) order by c.acquired_at,c.instance_id limit card.level for update)
    delete from public.card_instances c using spent s where c.instance_id=s.instance_id;
  end if;
  update public.wallets set balance=balance-cost where player_id=player and currency='coin' and balance>=cost;
  if not found then raise exception 'INSUFFICIENT_COINS' using errcode='P0001'; end if;
  update public.card_instances set level=level+1 where instance_id=p_instance;
  update public.worlds set revision=revision+1 where world_id=world.world_id;
  if p_hammer then update w2w_private.player_game_features set used_hammers=used_hammers+1 where player_id=player; end if;
  insert into w2w_private.wallet_ledger(player_id,currency,delta,source_kind,source_id) values(player,'coin',-cost,'upgrade',tx);
  insert into w2w_private.command_receipts(player_id,operation,idempotency_key,request_fingerprint,result) values(player,'feature:upgrade',p_idempotency,fp,'{}'::jsonb);
  return w2w_private.p0_state();
end;
$$;

create function w2w_private.p1_claim_coins(p_player uuid,p_amount integer,p_source text,p_idempotency uuid,p_fingerprint text)
returns void language plpgsql security definer set search_path='' as $$
declare tx uuid:=gen_random_uuid();
begin
  if p_amount<=0 then raise exception 'INVALID_REQUEST' using errcode='P0001'; end if;
  if w2w_private.feature_receipt(p_player,p_source,p_idempotency,p_fingerprint) then return; end if;
  update public.wallets set balance=balance+p_amount where player_id=p_player and currency='coin';
  insert into w2w_private.wallet_ledger(player_id,currency,delta,source_kind,source_id) values(p_player,'coin',p_amount,'quest',tx);
  insert into w2w_private.command_receipts(player_id,operation,idempotency_key,request_fingerprint,result) values(p_player,p_source,p_idempotency,p_fingerprint,'{}'::jsonb);
end;
$$;

create function w2w_private.p1_login_claim(p_idempotency uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player uuid:=w2w_private.current_player_id(); f w2w_private.player_game_features%rowtype; today date:=(now() at time zone 'Asia/Bangkok')::date; slot smallint; amount integer; fp text;
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select * into f from w2w_private.player_game_features where player_id=player for update;
  fp:=encode(sha256(convert_to(today::text,'UTF8')),'hex');
  if f.login_day=today then
    if w2w_private.feature_receipt(player,'feature:login',p_idempotency,fp) then return w2w_private.p0_state(); end if;
    raise exception 'DAILY_LOGIN_CLAIMED' using errcode='P0001';
  end if;
  slot:=case when f.login_day=today-1 then (f.login_streak%7)+1 else 1 end;
  amount:=(array[20,25,30,40,50,75,100])[slot];
  perform w2w_private.p1_claim_coins(player,amount,'feature:login',p_idempotency,fp);
  update w2w_private.player_game_features set login_day=today,login_streak=slot where player_id=player;
  return w2w_private.p0_state();
end;
$$;

create function w2w_private.p1_quest_claim(p_idempotency uuid,p_quest text,p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player uuid:=w2w_private.current_player_id(); f w2w_private.player_game_features%rowtype; today date:=(now() at time zone 'Asia/Bangkok')::date; item jsonb; target integer; amount integer; fp text;
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  if p_day<>today then raise exception 'QUEST_DAY_CHANGED' using errcode='P0001'; end if;
  if p_quest not in ('spin','place','restore','scan') then raise exception 'INVALID_REQUEST' using errcode='P0001'; end if;
  select * into f from w2w_private.player_game_features where player_id=player for update;
  if f.daily_day<>today then raise exception 'QUEST_INCOMPLETE' using errcode='P0001'; end if;
  item:=f.daily_quests->p_quest; target:=case p_quest when 'restore' then 2 else 1 end;
  fp:=encode(sha256(convert_to(today::text||':'||p_quest,'UTF8')),'hex');
  if coalesce((item->>'claimed')::boolean,false) then
    if w2w_private.feature_receipt(player,'feature:quest:'||p_quest,p_idempotency,fp) then return w2w_private.p0_state(); end if;
    raise exception 'QUEST_ALREADY_CLAIMED' using errcode='P0001';
  end if;
  if coalesce((item->>'progress')::integer,0)<target then raise exception 'QUEST_INCOMPLETE' using errcode='P0001'; end if;
  update w2w_private.player_game_features set daily_quests=jsonb_set(daily_quests,array[p_quest],jsonb_set(item,'{claimed}','true'::jsonb),true) where player_id=player;
  amount:=case p_quest when 'spin' then 25 when 'place' then 25 when 'restore' then 40 else 40 end;
  perform w2w_private.p1_claim_coins(player,amount,'feature:quest:'||p_quest,p_idempotency,fp);
  return w2w_private.p0_state();
end;
$$;

create function w2w_private.p1_milestone_claim(p_idempotency uuid,p_milestone text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player uuid:=w2w_private.current_player_id(); world public.worlds%rowtype; f w2w_private.player_game_features%rowtype; restored integer; target integer; amount integer; fp text;
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select * into world from public.worlds where owner_id=player for update;
  select * into f from w2w_private.player_game_features where player_id=player for update;
  select count(*) into restored from public.world_tiles where world_id=world.world_id and restored_at is not null;
  if p_milestone in ('restored','first-tree') then target:=case p_milestone when 'restored' then 3 else 1 end; amount:=case p_milestone when 'restored' then 75 else 0 end;
    if restored<target then raise exception 'QUEST_INCOMPLETE' using errcode='P0001'; end if;
  elsif p_milestone='level' then target:=3;amount:=150;if world.best_level<target then raise exception 'QUEST_INCOMPLETE' using errcode='P0001';end if;
  elsif p_milestone in ('passport','explorer') then raise exception 'FEATURE_PENDING' using errcode='P0001';
  else raise exception 'INVALID_REQUEST' using errcode='P0001'; end if;
  if coalesce((f.milestone_claims->>p_milestone)::boolean,false) then raise exception 'QUEST_ALREADY_CLAIMED' using errcode='P0001'; end if;
  update w2w_private.player_game_features set milestone_claims=jsonb_set(milestone_claims,array[p_milestone],'true'::jsonb,true) where player_id=player;
  fp:=encode(sha256(convert_to(p_milestone,'UTF8')),'hex');
  if amount>0 then perform w2w_private.p1_claim_coins(player,amount,'feature:milestone:'||p_milestone,p_idempotency,fp); end if;
  return w2w_private.p0_state();
end;
$$;

create function w2w_private.p1_notifications_read(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player uuid:=w2w_private.current_player_id();
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  update w2w_private.player_game_features set notifications=coalesce((select jsonb_agg(case when p_id is null or (item->>'id')::uuid=p_id then jsonb_set(item,'{read}','true'::jsonb) else item end order by ordinal) from jsonb_array_elements(notifications) with ordinality as n(item,ordinal)),'[]'::jsonb) where player_id=player;
  return w2w_private.p0_state();
end;
$$;

create function public.w2w_shop(idempotency uuid,card_id text) returns jsonb language sql security invoker set search_path='' as $$ select w2w_private.p1_shop(idempotency,card_id) $$;
create function public.w2w_upgrade(idempotency uuid,instance_id uuid,use_hammer boolean) returns jsonb language sql security invoker set search_path='' as $$ select w2w_private.p1_upgrade(idempotency,instance_id,use_hammer) $$;
create function public.w2w_login_claim(idempotency uuid) returns jsonb language sql security invoker set search_path='' as $$ select w2w_private.p1_login_claim(idempotency) $$;
create function public.w2w_quest_claim(idempotency uuid,quest_id text,quest_date date) returns jsonb language sql security invoker set search_path='' as $$ select w2w_private.p1_quest_claim(idempotency,quest_id,quest_date) $$;
create function public.w2w_milestone_claim(idempotency uuid,milestone_id text) returns jsonb language sql security invoker set search_path='' as $$ select w2w_private.p1_milestone_claim(idempotency,milestone_id) $$;
create function public.w2w_notifications_read(notification_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$ select w2w_private.p1_notifications_read(notification_id) $$;

revoke all on w2w_private.player_game_features from public,anon,authenticated;
revoke all on function w2w_private.init_player_game_features(),w2w_private.feature_notification(uuid,text,jsonb),w2w_private.feature_progress(uuid,text,integer),w2w_private.track_placed_quest(),w2w_private.track_restored_quest(),w2w_private.track_spin_quest(),w2w_private.track_verification_quest(),w2w_private.feature_receipt(uuid,text,uuid,text),w2w_private.p1_shop(uuid,text),w2w_private.p1_upgrade(uuid,uuid,boolean),w2w_private.p1_claim_coins(uuid,integer,text,uuid,text),w2w_private.p1_login_claim(uuid),w2w_private.p1_quest_claim(uuid,text,date),w2w_private.p1_milestone_claim(uuid,text),w2w_private.p1_notifications_read(uuid),public.w2w_shop(uuid,text),public.w2w_upgrade(uuid,uuid,boolean),public.w2w_login_claim(uuid),public.w2w_quest_claim(uuid,text,date),public.w2w_milestone_claim(uuid,text),public.w2w_notifications_read(uuid) from public,anon,authenticated;
grant execute on function public.w2w_shop(uuid,text),public.w2w_upgrade(uuid,uuid,boolean),public.w2w_login_claim(uuid),public.w2w_quest_claim(uuid,text,date),public.w2w_milestone_claim(uuid,text),public.w2w_notifications_read(uuid) to authenticated;
grant execute on function w2w_private.p1_shop(uuid,text),w2w_private.p1_upgrade(uuid,uuid,boolean),w2w_private.p1_login_claim(uuid),w2w_private.p1_quest_claim(uuid,text,date),w2w_private.p1_milestone_claim(uuid,text),w2w_private.p1_notifications_read(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
