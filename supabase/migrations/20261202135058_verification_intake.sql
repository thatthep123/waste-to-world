begin;

alter table w2w_private.verification_submissions add column client_request uuid;
create unique index w2w_verification_request
  on w2w_private.verification_submissions(owner_id,client_request) where client_request is not null;

create table w2w_private.verification_replay (
  submission_id uuid primary key references w2w_private.verification_submissions(submission_id),
  owner_id uuid not null references w2w_private.players(player_id),
  digest bytea not null check (octet_length(digest)=32),
  expires_at timestamptz not null
);
create index w2w_verification_replay_owner on w2w_private.verification_replay(owner_id,digest,expires_at);
create index w2w_verification_replay_expiry on w2w_private.verification_replay(expires_at);
alter table w2w_private.verification_replay enable row level security;
revoke all on w2w_private.verification_replay from public,anon,authenticated;
grant select,insert,delete on w2w_private.verification_replay to service_role;

create function w2w_private.begin_verification(actor uuid, request uuid, clip_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  player uuid;
  config uuid;
  rules jsonb;
  ts timestamptz := now();
  day date;
  owner_digest bytea;
  clip uuid;
  job w2w_private.verification_submissions%rowtype;
begin
  if request is null or clip_hash is null or clip_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_REQUEST' using errcode='P0001';
  end if;
  select i.player_id into player from w2w_private.player_identities i
    join w2w_private.players p using(player_id) join auth.users u on u.id=i.auth_user_id
    where u.id=actor and p.status='active' and not u.is_anonymous and u.email_confirmed_at is not null;
  if player is null then raise exception 'VERIFIED_ACCOUNT_REQUIRED' using errcode='P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(player::text,1));
  owner_digest:=sha256(convert_to(player::text||':'||clip_hash,'UTF8'));
  select * into job from w2w_private.verification_submissions s
    where s.owner_id=player and s.client_request=request for update;
  if found then
    if job.status='finalized' then return jsonb_build_object('status','finalized','verdict',job.verdict,'awardedEp',job.ep_awarded); end if;
    if job.status='processing' and job.accepted_at>ts-interval '3 minutes' then
      return jsonb_build_object('status','processing');
    end if;
    if job.status='processing' then
      update w2w_private.verification_submissions set status='failed',finished_at=ts where submission_id=job.submission_id;
    end if;
    return jsonb_build_object('status','failed');
  end if;
  select v.config_id,v.rules->'verificationRewards' into config,rules
    from w2w_private.game_config_versions v where v.published_at<=ts and v.retired_at is null;
  if coalesce(rules->>'capHandling','') not in ('partial','full_reward_only')
    or (rules->>'incorrectRule') is distinct from 'first_reward_per_day'
    or coalesce(rules->>'dailyMaxSubmissions','') !~ '^[1-9][0-9]?$'
    or coalesce(rules->>'replayHours','') !~ '^[1-9][0-9]?$'
    or not exists(select 1 from pg_timezone_names tz where tz.name=rules->>'timezone') then
    raise exception 'VERIFICATION_REWARDS_PENDING' using errcode='P0001';
  end if;
  day:=(ts at time zone (rules->>'timezone'))::date;
  if (select count(*) from w2w_private.verification_submissions s where s.owner_id=player
        and s.accepted_at>ts-interval '2 days' and s.business_date=day and s.client_request is not null)
       >=(rules->>'dailyMaxSubmissions')::integer then
    raise exception 'SCAN_LIMIT' using errcode='P0001';
  end if;
  if exists(select 1 from w2w_private.verification_replay r
    join w2w_private.verification_submissions s using(submission_id)
    where r.owner_id=player and r.digest=owner_digest and r.expires_at>ts
    and (s.status='finalized' or (s.status='processing' and s.accepted_at>ts-interval '3 minutes'))) then
    return jsonb_build_object('status','duplicate');
  end if;
  insert into w2w_private.verification_submissions(owner_id,config_id,status,business_date,accepted_at,client_request)
    values(player,config,'processing',day,ts,request) returning submission_id into clip;
  insert into w2w_private.verification_replay(submission_id,owner_id,digest,expires_at)
    values(clip,player,owner_digest,ts+make_interval(hours=>(rules->>'replayHours')::integer));
  return jsonb_build_object('status','started','submissionId',clip);
end;
$$;

create function public.w2w_begin_verification(actor uuid, request uuid, clip_hash text)
returns jsonb language sql set search_path=''
  as $$ select w2w_private.begin_verification(actor,request,clip_hash) $$;
create function public.w2w_fail_verification(submission uuid)
returns void language sql set search_path=''
  as $$ update w2w_private.verification_submissions set status='failed',finished_at=now()
    where submission_id=submission and status='processing' $$;
create function public.w2w_expire_verification_replay()
returns void language sql set search_path=''
  as $$ delete from w2w_private.verification_replay where expires_at<=now() $$;
revoke all on function w2w_private.begin_verification(uuid,uuid,text),public.w2w_begin_verification(uuid,uuid,text),
  public.w2w_fail_verification(uuid),public.w2w_expire_verification_replay() from public,anon,authenticated;
grant execute on function w2w_private.begin_verification(uuid,uuid,text),public.w2w_begin_verification(uuid,uuid,text),
  public.w2w_fail_verification(uuid),public.w2w_expire_verification_replay() to service_role;

commit;
