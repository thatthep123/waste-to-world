begin;

create schema w2w_private;
revoke all on schema w2w_private from public, anon, authenticated;
grant usage on schema w2w_private to authenticated, service_role;

create table w2w_private.players (
    player_id uuid primary key default gen_random_uuid(),
    status text not null default 'active' check (status in ('active', 'disabled')),
    created_at timestamptz not null default now()
);

create table w2w_private.player_identities (
    auth_user_id uuid primary key references auth.users (id) on delete cascade,
    player_id uuid not null unique references w2w_private.players (player_id),
    linked_at timestamptz not null default now()
);

-- Policies need the Auth binding without granting client reads on the mapping table.
create function w2w_private.current_player_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
    select identity.player_id
    from w2w_private.player_identities as identity
    join w2w_private.players as player using (player_id)
    where identity.auth_user_id = auth.uid()
      and player.status = 'active'
$$;
revoke all on function w2w_private.current_player_id() from public, anon, authenticated;
grant execute on function w2w_private.current_player_id() to authenticated;

create table public.player_profiles (
    player_id uuid primary key references w2w_private.players (player_id),
    username text check (char_length(btrim(username)) between 1 and 40),
    friend_code text unique check (friend_code = upper(friend_code)),
    avatar smallint not null default 1 check (avatar between 1 and 6),
    world_visibility text not null default 'friends_only'
        check (world_visibility in ('public', 'friends_only', 'private')),
    leaderboard_opt_out boolean not null default false,
    language text not null default 'th' check (language in ('th', 'en')),
    tutorial_seen boolean not null default false
);
create unique index w2w_profiles_username_normalized
    on public.player_profiles (lower(btrim(username))) where username is not null;

create table w2w_private.game_config_versions (
    config_id uuid primary key default gen_random_uuid(),
    config_version text not null unique,
    rules jsonb not null check (jsonb_typeof(rules) = 'object'),
    published_at timestamptz,
    retired_at timestamptz,
    check (retired_at is null or (published_at is not null and retired_at >= published_at))
);
create unique index w2w_one_published_config
    on w2w_private.game_config_versions ((true)) where published_at is not null and retired_at is null;

create function w2w_private.protect_published_config()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if old.published_at is not null then
        if tg_op = 'DELETE' then
            raise exception 'Published gameplay config cannot be deleted' using errcode = '23514';
        end if;
        if new.config_id is distinct from old.config_id
           or new.config_version is distinct from old.config_version
           or new.rules is distinct from old.rules
           or new.published_at is distinct from old.published_at
           or (old.retired_at is not null and new.retired_at is distinct from old.retired_at) then
            raise exception 'Published gameplay config can only be retired' using errcode = '23514';
        end if;
    end if;
    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;
revoke all on function w2w_private.protect_published_config() from public;
create trigger w2w_protect_published_config
before update or delete on w2w_private.game_config_versions
for each row execute function w2w_private.protect_published_config();

create table public.card_definitions (
    card_id text primary key,
    name_en text not null,
    rarity text not null check (rarity in ('common', 'rare', 'epic', 'legendary')),
    travel_collection text check (travel_collection in ('chiang_mai', 'tha_phae_gate', 'doi_suthep')),
    check (card_id ~ '^[CREL][0-9]{3}$' and left(card_id, 1) = upper(left(rarity, 1)))
);

-- Seed only confirmed card identities. Pool weights and asset/category assignments remain open.
insert into public.card_definitions (card_id, name_en, rarity, travel_collection) values
    ('C001', 'Pine Tree', 'common', null),
    ('C003', 'Flower Garden', 'common', null),
    ('C005', 'Rock Formation', 'common', null),
    ('C007', 'Wooden Bench', 'common', null),
    ('C011', 'Small Cabin', 'common', null),
    ('C015', 'Small Pond', 'common', null),
    ('R001', 'Forest Cottage', 'rare', null),
    ('R002', 'Wooden Bridge', 'rare', null),
    ('R003', 'Windmill', 'rare', null),
    ('R004', 'Deer Habitat', 'rare', null),
    ('R010', 'Lanna House', 'rare', 'chiang_mai'),
    ('E001', 'Crystal Waterfall', 'epic', null),
    ('E002', 'Giant Treehouse', 'epic', null),
    ('E006', 'Tha Phae Gate', 'epic', 'tha_phae_gate'),
    ('L001', 'World Tree', 'legendary', null),
    ('L004', 'Doi Suthep', 'legendary', 'doi_suthep');

create table public.worlds (
    world_id uuid primary key default gen_random_uuid(),
    owner_id uuid not null unique references w2w_private.players (player_id),
    revision bigint not null default 0 check (revision >= 0),
    radius smallint not null default 1 check (radius between 1 and 4),
    current_score numeric not null default 0 check (current_score >= 0),
    best_level smallint not null default 1 check (best_level between 1 and 10),
    unique (world_id, owner_id)
);

create table public.world_tiles (
    world_id uuid not null references public.worlds (world_id),
    q smallint not null,
    r smallint not null,
    restored_at timestamptz,
    primary key (world_id, q, r),
    check (greatest(abs(q::integer), abs(r::integer), abs(q::integer + r::integer)) <= 4)
);

create function w2w_private.validate_world_tile()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    world_radius smallint;
begin
    if tg_op = 'UPDATE' and old.restored_at is not null
       and new.restored_at is distinct from old.restored_at then
        raise exception 'Restoration is permanent' using errcode = '23514';
    end if;
    select radius into world_radius from public.worlds where world_id = new.world_id;
    if greatest(abs(new.q::integer), abs(new.r::integer), abs(new.q::integer + new.r::integer)) > world_radius then
        raise exception 'Tile is outside the current world radius' using errcode = '23514';
    end if;
    return new;
end;
$$;
revoke all on function w2w_private.validate_world_tile() from public;
create trigger w2w_validate_world_tile
before insert or update on public.world_tiles
for each row execute function w2w_private.validate_world_tile();

create function w2w_private.protect_world_progress()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if new.radius < old.radius or new.best_level < old.best_level or new.revision < old.revision then
        raise exception 'World size, best level, and revision cannot decrease' using errcode = '23514';
    end if;
    return new;
end;
$$;
revoke all on function w2w_private.protect_world_progress() from public;
create trigger w2w_protect_world_progress
before update on public.worlds
for each row execute function w2w_private.protect_world_progress();

create table public.card_instances (
    instance_id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references w2w_private.players (player_id),
    card_id text not null references public.card_definitions (card_id),
    level smallint not null default 1 check (level between 1 and 3),
    acquired_at timestamptz not null default now(),
    unique (instance_id, owner_id)
);
create index w2w_inventory_owner_card on public.card_instances (owner_id, card_id, level);
create index w2w_inventory_card on public.card_instances (card_id);

-- One placement per instance and per tile, with both sides tied to the same owner.
create table public.placed_objects (
    instance_id uuid primary key,
    owner_id uuid not null,
    world_id uuid not null,
    q smallint not null,
    r smallint not null,
    rotation smallint not null default 0 check (rotation between 0 and 5),
    unique (world_id, q, r),
    foreign key (instance_id, owner_id) references public.card_instances (instance_id, owner_id),
    foreign key (world_id, owner_id) references public.worlds (world_id, owner_id),
    foreign key (world_id, q, r) references public.world_tiles (world_id, q, r)
);
create index w2w_placed_world_owner on public.placed_objects (world_id, owner_id);
create index w2w_placed_owner on public.placed_objects (owner_id);

create function w2w_private.restore_placed_tile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    update public.world_tiles
    set restored_at = statement_timestamp()
    where world_id = new.world_id and q = new.q and r = new.r and restored_at is null;
    return new;
end;
$$;
revoke all on function w2w_private.restore_placed_tile() from public;
create trigger w2w_restore_placed_tile
after insert or update of world_id, q, r, instance_id on public.placed_objects
for each row execute function w2w_private.restore_placed_tile();

create table public.wallets (
    player_id uuid not null references w2w_private.players (player_id),
    currency text not null check (currency in ('ep', 'coin')),
    balance integer not null default 0 check (balance >= 0),
    primary key (player_id, currency)
);

create table w2w_private.wallet_ledger (
    entry_id uuid primary key default gen_random_uuid(),
    player_id uuid not null,
    currency text not null,
    delta integer not null check (delta <> 0),
    source_kind text not null check (source_kind in ('starter', 'verification', 'spin', 'expansion', 'upgrade', 'shop', 'quest')),
    source_id uuid not null,
    leg smallint not null default 1 check (leg > 0),
    created_at timestamptz not null default now(),
    foreign key (player_id, currency) references public.wallets (player_id, currency),
    unique (player_id, currency, source_kind, source_id, leg),
    check (source_kind <> 'verification' or (currency = 'ep' and delta between 1 and 20)),
    check (source_kind <> 'starter' or (currency = 'ep' and delta = 90) or (currency = 'coin' and delta = 500))
);
create index w2w_ledger_player_currency_time
    on w2w_private.wallet_ledger (player_id, currency, created_at desc);
create unique index w2w_ledger_once_starter_currency on w2w_private.wallet_ledger (player_id, currency)
    where source_kind = 'starter';
create unique index w2w_ledger_once_verification on w2w_private.wallet_ledger (player_id, source_id)
    where source_kind = 'verification';

create table w2w_private.starter_claims (
    player_id uuid primary key references w2w_private.players (player_id),
    granted_at timestamptz not null default now()
);

create table w2w_private.daily_ep (
    player_id uuid not null references w2w_private.players (player_id),
    business_date date not null,
    earned_verification_ep integer not null default 0 check (earned_verification_ep between 0 and 100),
    primary key (player_id, business_date)
);

create table w2w_private.command_receipts (
    player_id uuid not null references w2w_private.players (player_id),
    operation text not null check (char_length(operation) between 1 and 64),
    idempotency_key uuid not null,
    request_fingerprint text not null check (request_fingerprint ~ '^[a-f0-9]{64}$'),
    result jsonb not null check (jsonb_typeof(result) = 'object'),
    created_at timestamptz not null default now(),
    primary key (player_id, operation, idempotency_key)
);

create table w2w_private.spin_events (
    spin_id uuid primary key default gen_random_uuid(),
    player_id uuid not null references w2w_private.players (player_id),
    config_id uuid not null references w2w_private.game_config_versions (config_id),
    operation text not null default 'spin' check (operation = 'spin'),
    idempotency_key uuid not null,
    ep_cost integer not null default 30 check (ep_cost = 30),
    reward_kind text not null check (reward_kind in ('coin', 'card', 'special_item')),
    reward jsonb not null check (jsonb_typeof(reward) = 'object'),
    created_at timestamptz not null default now(),
    foreign key (player_id, operation, idempotency_key)
        references w2w_private.command_receipts (player_id, operation, idempotency_key)
        deferrable initially deferred,
    unique (player_id, operation, idempotency_key)
);
create index w2w_spins_player_time on w2w_private.spin_events (player_id, created_at desc);
create index w2w_spins_config on w2w_private.spin_events (config_id);

create table w2w_private.verification_submissions (
    submission_id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references w2w_private.players (player_id),
    config_id uuid not null references w2w_private.game_config_versions (config_id),
    status text not null default 'created' check (status in ('created', 'queued', 'processing', 'finalized', 'failed')),
    verdict text check (verdict in ('verified_correct', 'verified_incorrect', 'inconclusive', 'duplicate')),
    waste_category text check (waste_category in ('food', 'recyclable', 'general', 'hazardous', 'unknown')),
    ep_awarded integer not null default 0 check (ep_awarded between 0 and 20),
    business_date date,
    accepted_at timestamptz,
    finished_at timestamptz,
    created_at timestamptz not null default now(),
    check ((accepted_at is null) = (business_date is null)),
    check (status in ('created', 'failed') or accepted_at is not null),
    check ((status in ('finalized', 'failed')) = (finished_at is not null)),
    check ((status = 'finalized') = (verdict is not null)),
    check (ep_awarded = 0 or (status = 'finalized' and ep_awarded <= case
        when verdict = 'verified_correct' and waste_category = 'food' then 20
        when verdict = 'verified_correct' and waste_category = 'recyclable' then 15
        when verdict = 'verified_correct' and waste_category = 'general' then 10
        when verdict = 'verified_incorrect' and waste_category = 'food' then 5
        when verdict = 'verified_incorrect' and waste_category = 'recyclable' then 4
        when verdict = 'verified_incorrect' and waste_category = 'general' then 2
        else 0 end))
);
create index w2w_verification_owner_time on w2w_private.verification_submissions (owner_id, created_at desc);
create index w2w_verification_config on w2w_private.verification_submissions (config_id);

-- Main server commands own all writes. No gameplay writes or RPCs are granted to clients.
revoke all on all tables in schema w2w_private from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema w2w_private to service_role;
revoke update, delete, truncate on w2w_private.wallet_ledger from service_role;

alter table w2w_private.players enable row level security;
alter table w2w_private.player_identities enable row level security;
alter table w2w_private.game_config_versions enable row level security;
alter table w2w_private.wallet_ledger enable row level security;
alter table w2w_private.starter_claims enable row level security;
alter table w2w_private.daily_ep enable row level security;
alter table w2w_private.command_receipts enable row level security;
alter table w2w_private.spin_events enable row level security;
alter table w2w_private.verification_submissions enable row level security;

revoke all on public.player_profiles, public.card_definitions, public.worlds, public.world_tiles,
    public.card_instances, public.placed_objects, public.wallets from public, anon, authenticated;
grant select on public.card_definitions to anon, authenticated;
grant select on public.player_profiles, public.worlds, public.world_tiles, public.card_instances,
    public.placed_objects, public.wallets to authenticated;
grant select, insert, update, delete on public.player_profiles, public.card_definitions, public.worlds,
    public.world_tiles, public.card_instances, public.placed_objects, public.wallets to service_role;

alter table public.player_profiles enable row level security;
alter table public.card_definitions enable row level security;
alter table public.worlds enable row level security;
alter table public.world_tiles enable row level security;
alter table public.card_instances enable row level security;
alter table public.placed_objects enable row level security;
alter table public.wallets enable row level security;

create policy w2w_read_catalog on public.card_definitions
    for select to anon, authenticated using (true);
create policy w2w_read_own_profile on public.player_profiles
    for select to authenticated using (player_id = (select w2w_private.current_player_id()));
create policy w2w_read_own_world on public.worlds
    for select to authenticated using (owner_id = (select w2w_private.current_player_id()));
create policy w2w_read_own_tiles on public.world_tiles
    for select to authenticated using (
        world_id in (select world.world_id from public.worlds as world
            where world.owner_id = (select w2w_private.current_player_id()))
    );
create policy w2w_read_own_inventory on public.card_instances
    for select to authenticated using (owner_id = (select w2w_private.current_player_id()));
create policy w2w_read_own_placements on public.placed_objects
    for select to authenticated using (owner_id = (select w2w_private.current_player_id()));
create policy w2w_read_own_wallets on public.wallets
    for select to authenticated using (player_id = (select w2w_private.current_player_id()));

commit;
