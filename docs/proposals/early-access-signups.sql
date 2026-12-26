-- Review only. Not applied. Kept out of supabase/migrations so a merge cannot push it.
-- The list behind the /join page: anyone can add a row, nobody can read one through the API.
-- To go live: move this into a migration, apply it with the owner's approval, then set
-- VITE_JOIN_SIGNUPS=1 on Netlify and remove the noindex tag from join.html.
-- Known limit: the anon key is public, so a script could add junk rows. Before promoting the page
-- widely, put a capped Edge Function or a CAPTCHA in front of it.
begin;

create table public.early_access_signups (
    id bigint generated always as identity primary key,
    created_at timestamptz not null default now(),
    email text not null check (length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'),
    kind text not null check (kind in ('guest', 'venue')),
    venue_name text check (length(venue_name) <= 120),
    suburb text check (length(suburb) <= 80),
    consent boolean not null check (consent),
    check (kind = 'guest' or length(btrim(coalesce(venue_name, ''))) > 0)
);
-- No unique email: a "duplicate" error would tell a stranger who has signed up. Remove repeats on export.

alter table public.early_access_signups enable row level security;
revoke all on public.early_access_signups from public, anon, authenticated;
grant insert (email, kind, venue_name, suburb, consent) on public.early_access_signups to anon;
create policy "Anyone can join the list" on public.early_access_signups for insert to anon with check (true);

commit;
