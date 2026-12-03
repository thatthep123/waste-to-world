begin;

-- Keep the username used by the username/password Auth flow in the game profile.
create or replace function public.w2w_set_username(requested_username text)
returns boolean
language plpgsql
security definer
set search_path=''
as $$
declare
  player uuid := w2w_private.current_player_id();
  claimed_username text := auth.jwt()->'app_metadata'->>'username';
begin
  if player is null then raise exception 'AUTH_REQUIRED' using errcode='P0001'; end if;
  if requested_username is null or requested_username !~ '^[A-Za-z0-9_]{3,24}$' then
    raise exception 'INVALID_CREDENTIAL_FIELDS' using errcode='P0001';
  end if;
  if lower(coalesce(claimed_username,'')) <> lower(requested_username) then
    raise exception 'USERNAME_MISMATCH' using errcode='42501';
  end if;
  update public.player_profiles set username=lower(requested_username) where player_id=player;
  if not found then raise exception 'PROFILE_NOT_FOUND' using errcode='P0001'; end if;
  return true;
exception when unique_violation then
  raise exception 'USERNAME_TAKEN' using errcode='P0001';
end;
$$;

revoke all on function public.w2w_set_username(text) from public, anon;
grant execute on function public.w2w_set_username(text) to authenticated;

commit;
