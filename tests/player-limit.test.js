import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';

test('player limit migration accepts every integer from 10 to 20 through both RPCs', async () => {
 const db = new PGlite({extensions:{pgcrypto}});
 try {
  await db.exec(`
   create role anon;
   create role authenticated;
   create schema auth;
   create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
   $$;
   create publication supabase_realtime;
  `);
  const load = path => readFile(new URL('../supabase/' + path, import.meta.url), 'utf8');
  await db.exec(await load('schema.sql'));
  await db.exec(await load('migrations/20261030_admin.sql'));
  await db.exec(await load('migrations/20261203_waiting_list.sql'));
  const migration = await load('migrations/20261206_player_limit_range.sql');
  const host = '11111111-1111-4111-8111-111111111111';
  await db.query('insert into auth.users values ($1)', [host]);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [host]);
  const defaultId = (await db.query("select public.create_match('Default', 'Merkur Spiel-Arena', '2099-01-09', '18:00', 'Host') as id")).rows[0].id;
  await db.exec(migration);
  await db.exec(migration);

  await db.exec(await load("migrations/20261218_cageball.sql"));
  await db.query("select public.create_match_with_limit('Indoor', 'Cageball Düsseldorf', '2099-01-11', '18:00', 'Host', 12)");
  const getLimit = async id => (await db.query('select player_limit from public.matches where id = $1', [id])).rows[0].player_limit;
  const create = limit => db.query("select public.create_match_with_limit('Custom', 'Merkur Spiel-Arena', '2099-01-09', '18:00', 'Host', $1) as id", [limit]);
  const change = limit => db.query('select public.set_match_player_limit($1, $2)', [defaultId, limit]);
  assert.equal(await getLimit(defaultId), 10);
  for (let limit = 10; limit <= 20; limit++) {
   const id = (await create(limit)).rows[0].id;
   assert.equal(await getLimit(id), limit);
   await change(limit);
   assert.equal(await getLimit(defaultId), limit);
  }
  for (const invalid of [9, 21, null]) {
   await assert.rejects(create(invalid), /Choose a whole number from 10 to 20/);
   await assert.rejects(change(invalid), /Choose a whole number from 10 to 20/);
  }
  await assert.rejects(db.query('update public.matches set player_limit = 21 where id = $1', [defaultId]), /matches_player_limit_check/);
 } finally {
  await db.close();
 }
});
