-- ============================================================
-- Migration: early access sign-ups from the /join page
-- Created:   2026-12-28
-- ============================================================

-- The browser never touches this list: only the Edge Function
-- supabase/functions/join-early-access can save a row, through join_early_access.
-- Sign-ups are read in the Supabase dashboard.
--
-- Additive only: one new table and one new function; nothing existing changes.
-- This project's default privileges grant new public tables and functions to
-- anon and authenticated by name, so both are revoked here. RLS is on with no
-- policies.
--
-- Merging this to main lets the Supabase GitHub integration apply it to
-- production. Until it exists, the function answers 503 and saves nothing.
begin;

create table public.early_access_signups (
    id bigint generated always as identity primary key,
    created_at timestamptz not null default now(),
    email text not null check (length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'),
    kind text not null check (kind in ('guest', 'venue')),
    venue_name text check (length(venue_name) <= 120),
    suburb text check (length(suburb) <= 80),
    consent boolean not null check (consent),
    check (kind = 'guest' or length(btrim(coalesce(venue_name, ''))) > 0),
    -- One email can join as a guest and as a venue, once each.
    unique (email, kind)
);
create index early_access_signups_created_at_idx on public.early_access_signups (created_at);

alter table public.early_access_signups enable row level security;
revoke all on public.early_access_signups from public, anon, authenticated;
grant select, insert on public.early_access_signups to service_role;

-- Returns false once 300 sign-ups are saved in a Melbourne day, else true. A repeat also returns
-- true without saving, so an answer never shows who has already joined.
create function public.join_early_access(p_email text, p_kind text, p_venue_name text, p_suburb text)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
begin
    -- One at a time, so sign-ups arriving together can't pass the cap.
    perform pg_advisory_xact_lock(hashtext('join_early_access'));
    if (
        select count(*) from public.early_access_signups
        where created_at >= date_trunc('day', now() at time zone 'Australia/Melbourne') at time zone 'Australia/Melbourne'
    ) >= 300 then
        return false;
    end if;
    -- The Edge Function refuses a sign-up without consent before it gets here.
    insert into public.early_access_signups (email, kind, venue_name, suburb, consent)
    values (p_email, p_kind, p_venue_name, p_suburb, true)
    on conflict (email, kind) do nothing;
    return true;
end;
$$;

revoke all on function public.join_early_access(text, text, text, text) from public, anon, authenticated;
grant execute on function public.join_early_access(text, text, text, text) to service_role;

commit;
