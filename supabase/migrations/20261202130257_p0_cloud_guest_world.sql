begin;

-- Cloud sandbox P0. All commands resolve the player from auth.uid().
create function w2w_private.p0_state()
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
      'language',p.language, 'tutorialSeen',p.tutorial_seen, 'dailyEp',0, 'history','[]'::jsonb,
      'specialItems',jsonb_build_object('ticket',0,'hammer',0),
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

create function w2w_private.p0_bootstrap()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  player uuid;
  world uuid;
begin
  if actor is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,0));
  select i.player_id into player from w2w_private.player_identities i where i.auth_user_id=actor;
  if player is null then
    insert into w2w_private.players default values returning player_id into player;
    insert into w2w_private.player_identities(auth_user_id,player_id) values(actor,player);
    insert into public.player_profiles(player_id) values(player);
    insert into public.worlds(owner_id) values(player) returning world_id into world;
    insert into public.world_tiles(world_id,q,r)
      select world,q,r from generate_series(-1,1) q cross join generate_series(-1,1) r where abs(q+r)<=1;
    insert into public.wallets(player_id,currency,balance) values(player,'ep',90),(player,'coin',500);
    insert into w2w_private.starter_claims(player_id) values(player);
    insert into w2w_private.wallet_ledger(player_id,currency,delta,source_kind,source_id)
      values(player,'ep',90,'starter',player),(player,'coin',500,'starter',player);
    insert into public.card_instances(owner_id,card_id)
      select player,id from unnest(array['C001','C003','C011','C015']) id;
  end if;
  return w2w_private.p0_state();
end;
$$;

create function w2w_private.p0_world(idempotency uuid, expected_revision bigint, action text, card uuid, target_q smallint, target_r smallint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  player uuid := w2w_private.current_player_id();
  world uuid;
  world_revision bigint;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array(expected_revision,action,card,target_q,target_r)::text,'UTF8')),'hex');
  previous text;
  placed boolean;
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  if action is null or action not in ('place','move','rotate','store') or idempotency is null or card is null or expected_revision is null then
    raise exception 'INVALID_REQUEST' using errcode='P0001';
  end if;
  select w.world_id,w.revision into world,world_revision from public.worlds w where w.owner_id=player for update;
  if world is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select r.request_fingerprint into previous from w2w_private.command_receipts r
    where r.player_id=player and r.operation='world' and r.idempotency_key=idempotency;
  if previous is not null then
    if previous<>fingerprint then raise exception 'IDEMPOTENCY_CONFLICT' using errcode='P0001'; end if;
    return w2w_private.p0_state();
  end if;
  if world_revision<>expected_revision then raise exception 'STALE_REVISION' using errcode='P0001'; end if;
  if not exists(select 1 from public.card_instances c where c.instance_id=card and c.owner_id=player) then
    raise exception 'CARD_NOT_FOUND' using errcode='P0001';
  end if;
  select exists(select 1 from public.placed_objects o where o.instance_id=card) into placed;
  if action='place' and placed then raise exception 'CARD_ALREADY_PLACED' using errcode='P0001'; end if;
  if action<>'place' and not placed then raise exception 'CARD_NOT_PLACED' using errcode='P0001'; end if;
  if action in ('place','move') then
    if not exists(select 1 from public.world_tiles t where t.world_id=world and t.q=target_q and t.r=target_r) then
      raise exception 'TILE_NOT_FOUND' using errcode='P0001';
    end if;
    if exists(select 1 from public.placed_objects o where o.world_id=world and o.q=target_q and o.r=target_r and o.instance_id<>card) then
      raise exception 'TILE_OCCUPIED' using errcode='P0001';
    end if;
    if action='place' then
      insert into public.placed_objects(instance_id,owner_id,world_id,q,r) values(card,player,world,target_q,target_r);
    else
      update public.placed_objects set q=target_q,r=target_r where instance_id=card;
    end if;
  elsif action='store' then
    delete from public.placed_objects where instance_id=card;
  else
    update public.placed_objects set rotation=(rotation+1)%6 where instance_id=card;
  end if;
  update public.worlds set revision=revision+1 where world_id=world;
  insert into w2w_private.command_receipts(player_id,operation,idempotency_key,request_fingerprint,result)
    values(player,'world',idempotency,fingerprint,jsonb_build_object('revision',world_revision+1));
  return w2w_private.p0_state();
end;
$$;

create function w2w_private.p0_preferences(new_language text, new_tutorial_seen boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare player uuid := w2w_private.current_player_id();
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  if new_language is not null and new_language not in ('en','th') then raise exception 'INVALID_REQUEST' using errcode='P0001'; end if;
  update public.player_profiles set language=coalesce(new_language,language),
    tutorial_seen=coalesce(new_tutorial_seen,tutorial_seen) where player_id=player;
  return w2w_private.p0_state();
end;
$$;

-- Data API wrappers run as invoker; elevated commands are confined to w2w_private.
create function public.w2w_state() returns jsonb language sql security invoker set search_path=''
  as $$ select w2w_private.p0_state() $$;
create function public.w2w_bootstrap() returns jsonb language sql security invoker set search_path=''
  as $$ select w2w_private.p0_bootstrap() $$;
create function public.w2w_world(idempotency uuid, expected_revision bigint, action text, card uuid, target_q smallint default null, target_r smallint default null)
returns jsonb language sql security invoker set search_path=''
  as $$ select w2w_private.p0_world(idempotency,expected_revision,action,card,target_q,target_r) $$;
create function public.w2w_preferences(new_language text default null,new_tutorial_seen boolean default null)
returns jsonb language sql security invoker set search_path=''
  as $$ select w2w_private.p0_preferences(new_language,new_tutorial_seen) $$;

revoke all on function w2w_private.p0_state(), w2w_private.p0_bootstrap(),
  w2w_private.p0_world(uuid,bigint,text,uuid,smallint,smallint), w2w_private.p0_preferences(text,boolean),
  public.w2w_state(), public.w2w_bootstrap(),
  public.w2w_world(uuid,bigint,text,uuid,smallint,smallint), public.w2w_preferences(text,boolean)
  from public, anon, authenticated;
grant execute on function w2w_private.p0_state(), w2w_private.p0_bootstrap(),
  w2w_private.p0_world(uuid,bigint,text,uuid,smallint,smallint), w2w_private.p0_preferences(text,boolean),
  public.w2w_state(), public.w2w_bootstrap(),
  public.w2w_world(uuid,bigint,text,uuid,smallint,smallint), public.w2w_preferences(text,boolean)
  to authenticated;
commit;
