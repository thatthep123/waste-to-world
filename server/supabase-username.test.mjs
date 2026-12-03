import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const authUser='00000000-0000-0000-0000-000000000001';
const foundation=readFileSync(new URL('../supabase/migrations/20261202124108_p0_gameplay_foundation.sql',import.meta.url),'utf8');
const cloud=readFileSync(new URL('../supabase/migrations/20261202130257_p0_cloud_guest_world.sql',import.meta.url),'utf8');
const username=readFileSync(new URL('../supabase/migrations/20261203150000_username_password_auth.sql',import.meta.url),'utf8');

test('username profile RPC accepts only the signed-in user metadata username',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create table auth.users(id uuid primary key,email text);
  create function auth.uid() returns uuid language sql stable as $$
   select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
  $$;
  create function auth.jwt() returns jsonb language sql stable as $$
   select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)
  $$;
 `);
 await db.exec(foundation);
 await db.exec(cloud);
 await db.exec(username);
 await db.query('insert into auth.users(id,email) values ($1,$2)',[authUser,'u@example.invalid']);
 await db.exec('set role authenticated');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[authUser]);
 await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({app_metadata:{username:'eco_player'}})]);
 await db.query('select public.w2w_bootstrap()');
 await db.query("select public.w2w_set_username('eco_player')");
 await db.exec('reset role');
 assert.equal((await db.query('select p.username from public.player_profiles p join w2w_private.player_identities i using(player_id) where i.auth_user_id=$1',[authUser])).rows[0].username,'eco_player');
 await db.exec('set role authenticated');
 await assert.rejects(db.query("select public.w2w_set_username('another_name')"),{code:'42501'});
});
