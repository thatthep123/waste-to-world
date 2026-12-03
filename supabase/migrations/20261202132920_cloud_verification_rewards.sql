begin;

-- The trusted verification worker owns evidence validation, deduplication and
-- acceptance. This command applies its decision and the wallet change together.
create function w2w_private.finalize_verification(
  submission uuid, final_verdict text, final_category text
) returns jsonb language plpgsql set search_path='' as $$
declare
  job w2w_private.verification_submissions%rowtype;
  rules jsonb;
  spent_today integer;
  eligible integer := 0;
  award integer := 0;
  remaining integer;
begin
  if final_verdict is null or final_verdict not in (
    'verified_correct','verified_incorrect','inconclusive','duplicate'
  ) or (final_verdict in ('verified_correct','verified_incorrect') and final_category is null)
    or (final_category is not null and final_category not in ('food','recyclable','general','hazardous','unknown'))
  then raise exception 'INVALID_VERIFICATION_RESULT' using errcode='P0001'; end if;

  select * into job from w2w_private.verification_submissions s
    where s.submission_id=submission for update;
  if not found then raise exception 'VERIFICATION_NOT_FOUND' using errcode='P0001'; end if;
  if job.status='finalized' then
    if job.verdict is distinct from final_verdict or job.waste_category is distinct from final_category then
      raise exception 'VERIFICATION_CONFLICT' using errcode='P0001';
    end if;
    return jsonb_build_object('verdict',job.verdict,'awardedEp',job.ep_awarded);
  end if;
  if job.status<>'processing' then raise exception 'VERIFICATION_NOT_READY' using errcode='P0001'; end if;

  select v.rules->'verificationRewards' into rules
    from w2w_private.game_config_versions v where v.config_id=job.config_id
      and v.published_at<=job.accepted_at and (v.retired_at is null or v.retired_at>job.accepted_at);
  if coalesce(rules->>'capHandling','') not in ('partial','full_reward_only')
    or (rules->>'incorrectRule') is distinct from 'first_reward_per_day'
  then raise exception 'VERIFICATION_REWARDS_PENDING' using errcode='P0001'; end if;

  if final_verdict='verified_correct' then
    eligible := case final_category when 'food' then 20 when 'recyclable' then 15 when 'general' then 10 else 0 end;
  elsif final_verdict='verified_incorrect' then
    eligible := case final_category when 'food' then 5 when 'recyclable' then 4 when 'general' then 2 else 0 end;
  end if;
  if eligible>0 then
    -- Serialize all EP writes for a player and inspect the day only after locking.
    perform 1 from public.wallets w where w.player_id=job.owner_id and w.currency='ep' for update;
    if not found then raise exception 'EP_WALLET_NOT_FOUND' using errcode='P0001'; end if;
    select earned_verification_ep into spent_today from w2w_private.daily_ep
      where player_id=job.owner_id and business_date=job.business_date;
    remaining := 100-coalesce(spent_today,0);
    if final_verdict='verified_incorrect' and exists(
      select 1 from w2w_private.verification_submissions s
      where s.owner_id=job.owner_id and s.business_date=job.business_date
        and s.verdict='verified_incorrect' and s.ep_awarded>0
    ) then
      eligible := 0;
    end if;
    if eligible<=remaining or rules->>'capHandling'='partial' then
      award := least(eligible,remaining);
    end if;
  end if;

  update w2w_private.verification_submissions set status='finalized',verdict=final_verdict,
    waste_category=final_category,finished_at=now(),ep_awarded=award where submission_id=submission;
  if award>0 then
    insert into w2w_private.daily_ep(player_id,business_date,earned_verification_ep)
      values(job.owner_id,job.business_date,award)
      on conflict(player_id,business_date) do update set
        earned_verification_ep=w2w_private.daily_ep.earned_verification_ep+excluded.earned_verification_ep;
    update public.wallets set balance=balance+award where player_id=job.owner_id and currency='ep';
    insert into w2w_private.wallet_ledger(player_id,currency,delta,source_kind,source_id)
      values(job.owner_id,'ep',award,'verification',submission);
  end if;
  return jsonb_build_object('verdict',final_verdict,'awardedEp',award);
end;
$$;

create index w2w_rewarded_incorrect_day on w2w_private.verification_submissions(owner_id,business_date)
  where verdict='verified_incorrect' and ep_awarded>0;

-- The public schema wrapper is for the trusted worker only; clients cannot
-- invoke either the wrapper or its implementation.
create function public.w2w_finalize_verification(submission uuid, final_verdict text, final_category text)
returns jsonb language sql security invoker set search_path=''
  as $$ select w2w_private.finalize_verification(submission,final_verdict,final_category) $$;
revoke all on function w2w_private.finalize_verification(uuid,text,text),
  public.w2w_finalize_verification(uuid,text,text) from public, anon, authenticated;
grant execute on function w2w_private.finalize_verification(uuid,text,text),
  public.w2w_finalize_verification(uuid,text,text) to service_role;

commit;
