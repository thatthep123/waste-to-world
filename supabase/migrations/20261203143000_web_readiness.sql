begin;

-- Restore the approved D13 probabilities even if the experimental coin-only migration ran.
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

alter table w2w_private.verification_submissions
 add column bin_category text check (bin_category in ('food','recyclable','general','hazardous','unknown')),
 add column item_code text check (item_code ~ '^[a-z_]{1,32}$');

create function w2w_private.finalize_verification_details(
 submission uuid, final_verdict text, final_category text, final_bin text, final_item text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 result := w2w_private.finalize_verification(submission,final_verdict,final_category);
 if final_verdict in ('verified_correct','verified_incorrect') then
  update w2w_private.verification_submissions
  set bin_category=coalesce(bin_category,final_bin),item_code=coalesce(item_code,final_item)
  where submission_id=submission and (bin_category is null or item_code is null);
 end if;
 return result || jsonb_strip_nulls(jsonb_build_object('category',final_category,'binCategory',final_bin));
end;
$$;

create function public.w2w_finalize_verification_details(
 submission uuid, final_verdict text, final_category text, final_bin text, final_item text
) returns jsonb language sql security invoker set search_path=''
 as $$ select w2w_private.finalize_verification_details(submission,final_verdict,final_category,final_bin,final_item) $$;

create function w2w_private.waste_history()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare player uuid := w2w_private.current_player_id();
begin
 if player is null or not exists(
  select 1 from auth.users u where u.id=auth.uid() and not u.is_anonymous and u.email_confirmed_at is not null
 ) then raise exception 'IMPACT_ACCOUNT_REQUIRED' using errcode='P0001'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
  'id',s.submission_id,'at',s.finished_at,'verdict',s.verdict,'category',coalesce(s.waste_category,'unknown'),
  'binCategory',s.bin_category,'itemCode',s.item_code,'awardedEp',s.ep_awarded
 ) order by s.finished_at desc,s.submission_id),'[]'::jsonb)
 from (select submission_id,finished_at,verdict,waste_category,bin_category,item_code,ep_awarded
  from w2w_private.verification_submissions
  where owner_id=player and status='finalized' and verdict in ('verified_correct','verified_incorrect','inconclusive')
  order by finished_at desc,submission_id limit 100) s);
end;
$$;

create function public.w2w_waste_history()
returns jsonb language sql stable security invoker set search_path=''
 as $$ select w2w_private.waste_history() $$;

revoke all on function w2w_private.finalize_verification_details(uuid,text,text,text,text),
 public.w2w_finalize_verification_details(uuid,text,text,text,text),
 w2w_private.waste_history(), public.w2w_waste_history() from public, anon, authenticated;
grant execute on function w2w_private.finalize_verification_details(uuid,text,text,text,text),
 public.w2w_finalize_verification_details(uuid,text,text,text,text) to service_role;
grant execute on function w2w_private.waste_history(), public.w2w_waste_history() to authenticated;
commit;
