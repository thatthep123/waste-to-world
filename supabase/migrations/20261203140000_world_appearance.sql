begin;

alter table public.card_instances
  add column paint text check (paint in ('moss','lagoon','terracotta','gold','orchid','slate')),
  add column stored_rotation smallint not null default 0 check (stored_rotation between 0 and 5);

update public.card_instances c set stored_rotation=o.rotation
from public.placed_objects o where c.instance_id=o.instance_id and c.owner_id=o.owner_id;

create function w2w_private.restore_card_heading()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.rotation=0 then
    select c.stored_rotation into new.rotation from public.card_instances c
      where c.instance_id=new.instance_id and c.owner_id=new.owner_id;
  end if;
  return new;
end;
$$;

create function w2w_private.remember_card_heading()
returns trigger language plpgsql set search_path='' as $$
begin
  update public.card_instances set stored_rotation=new.rotation
    where instance_id=new.instance_id and owner_id=new.owner_id and stored_rotation<>new.rotation;
  return new;
end;
$$;

revoke all on function w2w_private.restore_card_heading(), w2w_private.remember_card_heading()
  from public, anon, authenticated;
create trigger w2w_restore_card_heading before insert on public.placed_objects
  for each row execute function w2w_private.restore_card_heading();
create trigger w2w_remember_card_heading after insert or update of rotation on public.placed_objects
  for each row execute function w2w_private.remember_card_heading();

create or replace function w2w_private.p0_state()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  player uuid := w2w_private.current_player_id();
  snapshot jsonb;
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select jsonb_build_object(
      'ep',(select balance from public.wallets where player_id=player and currency='ep'),
      'coins',(select balance from public.wallets where player_id=player and currency='coin'),
      'revision',w.revision,'radius',w.radius,'level',w.best_level,'score',w.current_score,
      'language',p.language,'tutorialSeen',p.tutorial_seen,'dailyEp',0,'appearanceEnabled',true,
      'spinEnabled',exists(select 1 from w2w_private.game_config_versions v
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
                 'level',c.level,'q',o.q,'r',o.r,'rotation',coalesce(o.rotation,c.stored_rotation),'paint',c.paint)
                 order by c.acquired_at,c.card_id,c.instance_id),'[]'::jsonb)
               from public.card_instances c left join public.placed_objects o using(instance_id) where c.owner_id=player)
    ) into snapshot
  from public.worlds w join public.player_profiles p on p.player_id=w.owner_id where w.owner_id=player;
  if snapshot is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  return snapshot;
end;
$$;

create function w2w_private.customize(idempotency uuid, expected_revision bigint, card uuid, heading integer, paint text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  player uuid := w2w_private.current_player_id();
  target_world uuid;
  world_revision bigint;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array(expected_revision,'customize',card,heading,paint)::text,'UTF8')),'hex');
  previous text;
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  if idempotency is null or expected_revision is null or card is null or heading is null or heading not between 0 and 5
    or (paint is not null and paint not in ('moss','lagoon','terracotta','gold','orchid','slate')) then
    raise exception 'INVALID_APPEARANCE' using errcode='P0001';
  end if;
  select w.world_id,w.revision into target_world,world_revision from public.worlds w where w.owner_id=player for update;
  if target_world is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  select r.request_fingerprint into previous from w2w_private.command_receipts r
    where r.player_id=player and r.operation='world' and r.idempotency_key=idempotency;
  if previous is not null then
    if previous<>fingerprint then raise exception 'IDEMPOTENCY_CONFLICT' using errcode='P0001'; end if;
    return w2w_private.p0_state();
  end if;
  if world_revision<>expected_revision then raise exception 'STALE_REVISION' using errcode='P0001'; end if;
  update public.placed_objects set rotation=heading where instance_id=card and owner_id=player and world_id=target_world;
  if not found then raise exception 'CARD_NOT_PLACED' using errcode='P0001'; end if;
  update public.card_instances c set paint=customize.paint where c.instance_id=card and c.owner_id=player;
  update public.worlds set revision=revision+1 where world_id=target_world;
  insert into w2w_private.command_receipts(player_id,operation,idempotency_key,request_fingerprint,result)
    values(player,'world',idempotency,fingerprint,jsonb_build_object('revision',world_revision+1));
  return w2w_private.p0_state();
end;
$$;

create function public.w2w_customize(idempotency uuid, expected_revision bigint, card uuid, heading integer, paint text)
returns jsonb language sql security invoker set search_path=''
  as $$ select w2w_private.customize(idempotency,expected_revision,card,heading,paint) $$;

revoke all on function w2w_private.customize(uuid,bigint,uuid,integer,text), public.w2w_customize(uuid,bigint,uuid,integer,text)
  from public, anon, authenticated;
grant execute on function w2w_private.customize(uuid,bigint,uuid,integer,text), public.w2w_customize(uuid,bigint,uuid,integer,text)
  to authenticated;

commit;
