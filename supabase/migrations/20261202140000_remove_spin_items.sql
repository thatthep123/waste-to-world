begin;

-- Retain the probability of each card tier and award coins for the former item rolls.
create or replace function w2w_private.p0_spin(idempotency uuid)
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
  if jsonb_typeof(rules->'commonWithReplacement') is distinct from 'boolean' then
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
    when roll<85 then 'rare' when roll<93 then 'epic' when roll<95 then 'legendary' else 'coins' end;
  if segment='coins' then
    roll := w2w_private.spin_draw(100);
    coins := case when roll<40 then 100 when roll<70 then 200 when roll<90 then 300 else 500 end;
    update public.wallets set balance=balance+coins where player_id=player and currency='coin';
    insert into w2w_private.wallet_ledger(player_id,currency,delta,source_kind,source_id)
      values(player,'coin',coins,'spin',event_id);
    reward := jsonb_build_object('kind','coins','segment',segment,'coins',coins);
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
    values(event_id,player,config,idempotency,case segment when 'coins' then 'coin' else 'card' end,reward);
  return jsonb_build_object('state',w2w_private.p0_state(),'reward',reward);
end;
$$;

commit;
