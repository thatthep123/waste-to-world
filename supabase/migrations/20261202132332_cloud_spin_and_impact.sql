begin;

create function w2w_private.spin_draw(bound integer)
returns integer language plpgsql set search_path='' as $$
declare
  bytes bytea;
  token bigint;
  cutoff bigint := 4294967296 - (4294967296 % bound);
begin
  loop
    bytes := uuid_send(gen_random_uuid());
    token := (get_byte(bytes,0)::bigint << 24) + (get_byte(bytes,1) << 16)
      + (get_byte(bytes,2) << 8) + get_byte(bytes,3);
    if token<cutoff then return (token % bound)::integer; end if;
  end loop;
end;
$$;

-- Only a published ruleset can turn on the Cloud wheel.
create function w2w_private.p0_spin(idempotency uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  player uuid := w2w_private.current_player_id();
  config uuid;
  rules jsonb;
  pool jsonb;
  tier text;
  replacements boolean;
  balance_ep integer;
  roll integer;
  segment text;
  coins integer;
  item text;
  quantity integer;
  total_weight integer;
  selected_card text;
  cards text[] := array[]::text[];
  reward jsonb;
  event_id uuid := gen_random_uuid();
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  if idempotency is null then raise exception 'INVALID_REQUEST' using errcode='P0001'; end if;
  -- Lock before checking receipts to serialize retries and distinct spends.
  select w.balance into balance_ep from public.wallets w
    where w.player_id=player and w.currency='ep' for update;
  if balance_ep is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select r.result into reward from w2w_private.command_receipts r
    where r.player_id=player and r.operation='spin' and r.idempotency_key=idempotency;
  if found then return jsonb_build_object('state',w2w_private.p0_state(),'reward',reward); end if;

  select v.config_id,v.rules->'globalSpin' into config,rules from w2w_private.game_config_versions v
    where v.published_at<=now() and v.retired_at is null;
  if jsonb_typeof(rules) is distinct from 'object' then
    raise exception 'FEATURE_PENDING' using errcode='P0001';
  end if;
  if jsonb_typeof(rules->'commonWithReplacement') is distinct from 'boolean'
    or coalesce(rules->>'ticketCount','') !~ '^[1-9][0-9]{0,2}$'
    or coalesce(rules->>'hammerCount','') !~ '^[1-9][0-9]{0,2}$' then
    raise exception 'SPIN_CONFIG_INVALID' using errcode='P0001';
  end if;
  replacements := (rules->>'commonWithReplacement')::boolean;
  foreach tier in array array['common','rare','epic','legendary'] loop
    pool := rules->'pools'->tier;
    if jsonb_typeof(pool) is distinct from 'object' then
      raise exception 'SPIN_CONFIG_INVALID' using errcode='P0001';
    end if;
    if (select count(*) from jsonb_each(pool)) < (case when tier='common' and not replacements then 2 else 1 end)
       or exists (
      select 1 from jsonb_each(pool) e
      left join public.card_definitions c on c.card_id=e.key
      where c.card_id is null or c.rarity<>tier or c.travel_collection is not null
         or jsonb_typeof(e.value)<>'number' or e.value::text !~ '^[1-9][0-9]{0,4}$'
    ) then raise exception 'SPIN_CONFIG_INVALID' using errcode='P0001'; end if;
  end loop;
  if balance_ep<30 then raise exception 'INSUFFICIENT_EP' using errcode='P0001'; end if;

  roll := w2w_private.spin_draw(100);
  segment := case when roll<35 then 'coins' when roll<65 then 'common'
    when roll<85 then 'rare' when roll<93 then 'epic' when roll<95 then 'legendary' else 'item' end;
  if segment='coins' then
    roll := w2w_private.spin_draw(100);
    coins := case when roll<40 then 100 when roll<70 then 200 when roll<90 then 300 else 500 end;
    update public.wallets set balance=balance+coins where player_id=player and currency='coin';
    insert into w2w_private.wallet_ledger(player_id,currency,delta,source_kind,source_id)
      values(player,'coin',coins,'spin',event_id);
    reward := jsonb_build_object('kind','coins','segment',segment,'coins',coins);
  elsif segment='item' then
    item := case when w2w_private.spin_draw(100)<60 then 'ticket' else 'hammer' end;
    quantity := (rules->>(case when item='ticket' then 'ticketCount' else 'hammerCount' end))::integer;
    reward := jsonb_build_object('kind','item','segment',segment,'item',item,'quantity',quantity);
  else
    pool := rules->'pools'->segment;
    quantity := case when segment='common' and w2w_private.spin_draw(100)>=80 then 2 else 1 end;
    for draw_index in 1..quantity loop
      select sum(weight::integer)::integer into total_weight from jsonb_each_text(pool) e(id,weight);
      roll := w2w_private.spin_draw(total_weight);
      select id into strict selected_card from (
        select id,sum(weight::integer) over(order by id) as upper_bound
        from jsonb_each_text(pool) e(id,weight)
      ) weighted where upper_bound>roll order by upper_bound limit 1;
      cards := array_append(cards,selected_card);
      if not replacements then pool := pool - selected_card; end if;
    end loop;
    insert into public.card_instances(owner_id,card_id) select player,id from unnest(cards) id;
    reward := jsonb_build_object('kind','card','segment',segment,'cardIds',cards);
  end if;
  update public.wallets set balance=balance-30 where player_id=player and currency='ep';
  insert into w2w_private.wallet_ledger(player_id,currency,delta,source_kind,source_id)
    values(player,'ep',-30,'spin',event_id);
  reward := reward || jsonb_build_object('requestId',idempotency);
  insert into w2w_private.command_receipts(player_id,operation,idempotency_key,request_fingerprint,result)
    values(player,'spin',idempotency,encode(sha256(convert_to('global-spin','UTF8')),'hex'),reward);
  insert into w2w_private.spin_events(spin_id,player_id,config_id,idempotency_key,reward_kind,reward)
    values(event_id,player,config,idempotency,case segment when 'coins' then 'coin'
        when 'item' then 'special_item' else 'card' end,reward);
  return jsonb_build_object('state',w2w_private.p0_state(),'reward',reward);
end;
$$;

create function w2w_private.p1_impact()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  player uuid := w2w_private.current_player_id();
  impact jsonb;
begin
  if player is null or not exists(
    select 1 from auth.users u where u.id=auth.uid() and not u.is_anonymous and u.email_confirmed_at is not null
  ) then raise exception 'IMPACT_ACCOUNT_REQUIRED' using errcode='P0001'; end if;
  with counts as (
    select coalesce(waste_category,'unknown') as category,
      count(*) filter(where verdict='verified_correct') as correct, count(*) as decided
    from w2w_private.verification_submissions
    where owner_id=player and status='finalized' and verdict in ('verified_correct','verified_incorrect')
    group by coalesce(waste_category,'unknown')
  )
  select jsonb_build_object(
    'verifiedActions',coalesce(sum(correct),0),'decided',coalesce(sum(decided),0),
    'byCategory',coalesce(jsonb_object_agg(category,correct),'{}'::jsonb)
  ) into impact from counts;
  return impact;
end;
$$;

create function public.w2w_spin(idempotency uuid) returns jsonb language sql security invoker set search_path=''
  as $$ select w2w_private.p0_spin(idempotency) $$;
create function public.w2w_impact() returns jsonb language sql stable security invoker set search_path=''
  as $$ select w2w_private.p1_impact() $$;
revoke all on function w2w_private.spin_draw(integer), w2w_private.p0_spin(uuid), w2w_private.p1_impact(),
  public.w2w_spin(uuid), public.w2w_impact() from public, anon, authenticated;
grant execute on function w2w_private.p0_spin(uuid), w2w_private.p1_impact(), public.w2w_spin(uuid),
  public.w2w_impact() to authenticated;

create or replace function w2w_private.p0_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  player uuid := w2w_private.current_player_id();
  snapshot jsonb;
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select jsonb_build_object(
      'ep',(select balance from public.wallets where player_id=player and currency='ep'),
      'coins',(select balance from public.wallets where player_id=player and currency='coin'),
      'revision',w.revision, 'radius',w.radius, 'level',w.best_level, 'score',w.current_score,
      'language',p.language, 'tutorialSeen',p.tutorial_seen, 'dailyEp',0, 'spinEnabled',exists(select 1 from w2w_private.game_config_versions v
        where v.published_at<=now() and v.retired_at is null and jsonb_typeof(v.rules->'globalSpin')='object'),
      'history',(select coalesce(jsonb_agg(s.reward order by s.created_at desc,s.spin_id),'[]'::jsonb)
        from (select e.reward,e.created_at,e.spin_id from w2w_private.spin_events e
          where e.player_id=player order by e.created_at desc,e.spin_id limit 15) s),
      'specialItems',(select jsonb_build_object(
        'ticket',coalesce(sum((reward->>'quantity')::integer) filter(where reward->>'item'='ticket'),0),
        'hammer',coalesce(sum((reward->>'quantity')::integer) filter(where reward->>'item'='hammer'),0))
        from w2w_private.spin_events where player_id=player and reward_kind='special_item'),
      'restoredCount',(select count(*) from public.world_tiles t where t.world_id=w.world_id and t.restored_at is not null),
      'tiles',(select coalesce(jsonb_agg(jsonb_build_object('q',t.q,'r',t.r,'restored',t.restored_at is not null)
                  order by t.q,t.r),'[]'::jsonb) from public.world_tiles t where t.world_id=w.world_id),
      'cards',(select coalesce(jsonb_agg(jsonb_build_object('instanceId',c.instance_id,'cardId',c.card_id,
                 'level',c.level,'q',o.q,'r',o.r,'rotation',coalesce(o.rotation,0))
                 order by c.acquired_at,c.card_id,c.instance_id),'[]'::jsonb)
               from public.card_instances c left join public.placed_objects o using(instance_id) where c.owner_id=player)
    ) into snapshot
  from public.worlds w join public.player_profiles p on p.player_id=w.owner_id where w.owner_id=player;
  if snapshot is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  return snapshot;
end;
$$;

commit;
