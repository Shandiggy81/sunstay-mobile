import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import {
    describeGrantGaps, findGrantGaps, normalizeArgs, replayMigrations, splitStatements,
} from './migrationGrants.js';

const migrationsDir = new URL('../../supabase/migrations/', import.meta.url);
const repoMigrations = readdirSync(migrationsDir)
    .filter(name => name.endsWith('.sql'))
    .sort()
    .map(name => ({ name, sql: readFileSync(new URL(name, migrationsDir), 'utf8') }));

// Objects in public that are exposed on purpose: key as reported -> reason.
// Keep this empty unless the exposure is reviewed and approved.
const INTENTIONALLY_EXPOSED = {};

test('supabase/migrations leave no public SECURITY DEFINER function, table or view exposed', () => {
    const gaps = findGrantGaps(repoMigrations, { allow: INTENTIONALLY_EXPOSED });
    assert.equal(gaps.length, 0, `Grant gaps (see src/utils/migrationGrants.js and CLAUDE.md):\n${describeGrantGaps(gaps)}`);
});

test('the replay sees the repository migrations it guards', () => {
    const { functions, relations } = replayMigrations(repoMigrations);
    assert.ok(repoMigrations.length > 0);
    for (const key of ['public.upsert_buildings_batch(jsonb)', 'public.chat_sunny_take_daily_slot(date, integer)', 'public.apply_microclimate_weather_bulk_v1(jsonb, integer)']) {
        assert.equal(functions.get(key)?.securityDefiner, true, key);
    }
    assert.equal(relations.get('public.buildings')?.rls, true);
});

test('would have caught the upsert_buildings_batch exposure before 20261221055526', () => {
    const before = repoMigrations.filter(({ name }) => !name.startsWith('20261221055526'));
    assert.deepEqual(findGrantGaps(before).map(({ key, problem }) => [key, problem]), [
        ['public.upsert_buildings_batch(jsonb)', 'SECURITY DEFINER and still executable by anon, authenticated'],
    ]);
});

const definer = (name, args = 'p_rows jsonb', tail = '') => `
create or replace function public.${name}(${args}) returns int
language plpgsql security definer set search_path = public as $$ begin return 0; end; $$${tail};`;
const gapsFor = (...sqls) => findGrantGaps(sqls.map((sql, i) => ({ name: `m${i}.sql`, sql })));
const gapKeys = (...sqls) => gapsFor(...sqls).map(gap => `${gap.key}: ${gap.problem}`);

test('a new SECURITY DEFINER function is exposed until anon and authenticated are revoked by name', () => {
    assert.deepEqual(gapKeys(definer('f')), ['public.f(jsonb): SECURITY DEFINER and still executable by public, anon, authenticated']);
    assert.deepEqual(gapKeys(definer('f') + 'revoke all on function public.f from public;'),
        ['public.f(jsonb): SECURITY DEFINER and still executable by anon, authenticated']);
    assert.deepEqual(gapKeys(definer('f') + `
        revoke all on function public.f(jsonb) from public, anon, authenticated;
        grant execute on function public.f(jsonb) to service_role;`), []);
});

test('a later grant re-opens a function and a later revoke closes it again', () => {
    const lockdown = 'revoke all on function public.f(jsonb) from public, anon, authenticated;';
    const regrant = 'grant execute on function public.f(jsonb) to service_role, postgres, authenticated;';
    assert.deepEqual(gapKeys(definer('f') + lockdown, regrant),
        ['public.f(jsonb): SECURITY DEFINER and still executable by authenticated']);
    assert.deepEqual(gapKeys(definer('f') + lockdown, regrant, lockdown), []);
});

test('create or replace keeps the grants and the drop of a function resets them', () => {
    const lockdown = 'revoke execute on function public.f(jsonb) from public, anon, authenticated;';
    assert.deepEqual(gapKeys(definer('f') + lockdown, definer('f')), []);
    assert.deepEqual(gapKeys(definer('f') + lockdown, 'drop function if exists public.f(jsonb);', definer('f')).length, 1);
});

test('a security invoker function may stay executable by anon', () => {
    assert.deepEqual(gapKeys(`
        create function public.reader(p double precision) returns int language sql security invoker as $$ select 1 $$;
        grant execute on function public.reader(double precision) to anon, authenticated;`), []);
    assert.deepEqual(gapKeys(definer('f'), 'alter function public.f(jsonb) security invoker;'), []);
    assert.equal(gapKeys(`create function public.g() returns int language sql as $$ select 1 $$;`,
        'alter function public.g() security definer;').length, 1);
});

test('SECURITY DEFINER after the body counts; text in comments and bodies does not', () => {
    assert.equal(gapKeys('create function public.f() returns int as $fn$ select 1 $fn$ language sql security definer;').length, 1);
    assert.deepEqual(gapKeys(`
        -- security definer
        create function public.f() returns text language sql /* security definer */ as $$
            select 'security definer; grant execute on function public.f() to anon'
        $$;`), []);
    const bodyGrant = definer('f', '', '') + `
        revoke all on function public.f() from public, anon, authenticated;
        create function public.g() returns void language plpgsql as $$
        begin
            grant execute on function public.f() to anon;
        end $$;`;
    assert.deepEqual(gapKeys(bodyGrant), []);
});

test('arguments match however they are written, and each overload is tracked on its own', () => {
    assert.deepEqual(normalizeArgs('p_rows jsonb'), ['jsonb']);
    assert.deepEqual(normalizeArgs('in p_lat double precision default null, p_n int = 5, out total bigint, p_t timestamptz'),
        ['double precision', 'integer', 'timestamp with time zone']);
    assert.deepEqual(normalizeArgs('p_g extensions.geometry(MultiPolygon, 4326), p_v varchar(10)[], variadic p_ids text[]'.toLowerCase()),
        ['geometry', 'character varying[]', 'text[]']);
    assert.deepEqual(normalizeArgs('time timestamptz, double precision, constructor text'),
        ['timestamp with time zone', 'double precision', 'text']);

    const twoOverloads = definer('f', 'p_a int') + definer('f', 'p_a text');
    assert.deepEqual(gapKeys(twoOverloads + 'revoke all on function public.f(integer) from public, anon, authenticated;'),
        ['public.f(text): SECURITY DEFINER and still executable by public, anon, authenticated']);
    assert.deepEqual(gapKeys(twoOverloads + 'revoke all on function public.f from public, anon, authenticated;'), []);
});

test('one revoke can name several functions, or every function in the schema so far', () => {
    assert.deepEqual(gapKeys(definer('a') + definer('b', 'p text'),
        'revoke all on function public.a(jsonb), public.b(text) from public, anon, authenticated;'), []);
    assert.deepEqual(gapKeys(definer('a'), 'revoke execute on all functions in schema public from public, anon, authenticated;', definer('b')),
        ['public.b(jsonb): SECURITY DEFINER and still executable by public, anon, authenticated']);
    assert.equal(gapKeys(definer('a'), 'revoke grant option for execute on function public.a(jsonb) from public, anon, authenticated;').length, 1);
});

test('functions outside public are not exposed through the API and are not reported', () => {
    assert.deepEqual(gapKeys('create function private.f() returns int language sql security definer as $$ select 1 $$;'), []);
});

test('public tables need row level security', () => {
    const table = 'create table if not exists public.t (id int primary key, note text default \'a;b\');';
    assert.deepEqual(gapKeys(table), ['public.t: row level security is not enabled']);
    assert.deepEqual(gapKeys(table, 'alter table public.t enable row level security;'), []);
    assert.deepEqual(gapKeys(table, 'alter table public.t enable row level security;', 'alter table public.t disable row level security;').length, 1);
    assert.deepEqual(gapKeys(table, 'drop table if exists public.t cascade;'), []);
    assert.deepEqual(gapKeys('create temp table t (id int); create table cron.job_log (id int);'), []);
    assert.deepEqual(gapKeys(table, 'alter table public.t rename to t2;'), ['public.t2: row level security is not enabled']);
});

test('public views must run as the caller; materialized views are reported', () => {
    assert.deepEqual(gapKeys('create view public.v as select 1;'),
        ['public.v: runs as its owner, past RLS: create it with (security_invoker = true)']);
    assert.deepEqual(gapKeys('create view public.v (a) with (security_invoker = true) as select 1;'), []);
    assert.deepEqual(gapKeys('create view public.v as select 1;', 'alter view public.v set (security_invoker = on);'), []);
    assert.equal(gapKeys('create or replace view public.v with (security_invoker = false) as select 1;').length, 1);
    assert.equal(gapKeys('create materialized view public.mv as select 1;').length, 1);
    assert.deepEqual(gapKeys('create materialized view public.mv as select 1;', 'drop materialized view public.mv;'), []);
});

test('an approved exposure can be allowed with its reason', () => {
    const gaps = findGrantGaps([{ name: 'm.sql', sql: definer('f') }], { allow: { 'public.f(jsonb)': 'reviewed: read-only lookup' } });
    assert.deepEqual(gaps, []);
});

test('the report names the migration and the statements that close a function gap', () => {
    const report = describeGrantGaps(gapsFor(definer('f')));
    assert.match(report, /function public\.f\(jsonb\) \(created in m0\.sql\)/);
    assert.match(report, /revoke all on function public\.f\(jsonb\) from public, anon, authenticated;/);
    assert.match(report, /grant execute on function public\.f\(jsonb\) to service_role;/);
});

test('statements split on top-level semicolons only', () => {
    assert.deepEqual(splitStatements(`
        select 'a;b'; select "odd;name" from t;
        create function f() returns int as $tag$ select 1; $tag$ language sql;
        /* outer /* nested; */ still comment; */ select E'it\\'s; fine';`), [
        "select 'a;b'",
        'select "odd;name" from t',
        'create function f() returns int as $body$ language sql',
        "select E'it\\'s; fine'",
    ]);
});
