// Run only in an in-memory PostgreSQL instance. The auth schema and roles are local test doubles.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { PGlite } = createRequire(import.meta.url)(process.env.PGLITE_PATH || '@electric-sql/pglite');
const pg = new PGlite();
const migration = readFileSync(new URL('../supabase/migrations/20261220000100_civic_interests.sql',import.meta.url),'utf8');
const first = '00000000-0000-4000-8000-000000000001';
const second = '00000000-0000-4000-8000-000000000002';
try {
  await pg.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    INSERT INTO auth.users VALUES ('${first}'), ('${second}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$SELECT current_setting('test.uid', true)::uuid$$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
  `);
  await pg.exec(migration);
  const setOwner = id => pg.exec(`SET ROLE authenticated; SET test.uid = '${id}';`);
  const upsert = (id,topics) => pg.query(
    'INSERT INTO civic_interests(user_id, topics) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET topics=excluded.topics',
    [id,topics]);
  const read = async () => (await pg.query('SELECT topics FROM civic_interests')).rows;
  await pg.exec('SET ROLE anon');
  await assert.rejects(read, { code: '42501' });
  await assert.rejects(upsert(first,['technology']),{ code: '42501' });
  await setOwner(first);
  await upsert(first,['environment']);
  await upsert(first,['education','government']);
  assert.deepEqual(await read(),[{topics:['education','government']}]);
  await assert.rejects(upsert(first,['invalid']),{ code: '23514' });
  await assert.rejects(upsert(second,['mental-health']),{ code: '42501' });
  await setOwner(second);
  assert.deepEqual(await read(),[]);
  await assert.rejects(upsert(first,[]),{ code: '42501' });
  await upsert(second,[]);
  assert.deepEqual(await read(),[{topics:[]}]);
  await setOwner(first);
  assert.deepEqual(await read(),[{topics:['education','government']}]);
  await pg.exec(`RESET ROLE; DELETE FROM auth.users WHERE id='${first}';`);
  assert.deepEqual(await read(),[{topics:[]}]);
  console.log('In-memory PostgreSQL migration, anonymous denial, account isolation, update, reset, topic validation and account deletion passed');
} finally {
  await pg.close();
}
