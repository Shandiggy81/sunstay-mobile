-- ============================================================
-- Locks public.upsert_buildings_batch(jsonb) to the service role.
--
-- Why: the function is SECURITY DEFINER and inserts into and updates
-- public.buildings (geometry and height_m), so it runs as its owner and
-- bypasses the RLS and table revokes from 20261011120000. The project's
-- default privileges grant EXECUTE on new public functions to anon and
-- authenticated by name. 20260918023917 only revoked from PUBLIC, which
-- leaves those named grants in place, and 20260918024612 then granted
-- authenticated explicitly. 20261011120000 locked down the other morphology
-- functions but missed this one, so the public anon key (it ships in the
-- browser bundle) may be able to call POST /rest/v1/rpc/upsert_buildings_batch
-- and overwrite the shade and sun-score inputs.
--
-- Nothing in the repository calls this function (the app, sunstay-admin,
-- Edge Functions and scripts/ all leave it alone). Building ingest runs as
-- service_role, per supabase/reconciliation/README.md.
--
-- If the owner runs these statements by hand in the SQL Editor first, record
-- the migration with `supabase migration repair --status applied
-- 20261221055526` rather than pushing it. Every statement is idempotent.
-- ============================================================

revoke all on function public.upsert_buildings_batch(jsonb) from public, anon, authenticated;
grant execute on function public.upsert_buildings_batch(jsonb) to service_role;
