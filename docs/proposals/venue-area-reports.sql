-- Review only. No accounts, grants to members, venues or areas are seeded.
-- Provision verified managers and allowed kinds per area outside the client.
begin;
create schema venue_reporting;
revoke all on schema venue_reporting from public, anon, authenticated;

create table venue_reporting.members (
    venue_id text references public.venues(id) on delete cascade,
    manager uuid references auth.users(id) on delete cascade,
    verified_at timestamptz,
    enabled boolean not null default false,
    primary key (venue_id, manager)
);
create table venue_reporting.areas (
    venue_id text references public.venues(id) on delete cascade,
    id text check (length(btrim(id)) between 1 and 40 and length(id) <= 40),
    name text not null check (length(btrim(name)) between 1 and 40 and length(name) <= 40),
    area_kind text not null check (area_kind in ('open','covered','inside')),
    allowed text[] not null,
    primary key (venue_id, id),
    check (array_position(allowed, null) is null and allowed <@ case area_kind
        when 'inside' then array['aircon','fireplace']
        when 'covered' then array['heaters','blinds','sunshine','shelter']
        else array['heaters','umbrellas','firepit','sunshine','shelter'] end)
);
create table venue_reporting.events (
    seq bigint generated always as identity primary key,
    venue_id text not null,
    area_id text not null,
    kind text not null,
    manager uuid references auth.users(id) on delete set null,
    request_id uuid not null,
    updated_at timestamptz not null,
    expires_at timestamptz not null,
    foreign key (venue_id,area_id) references venue_reporting.areas on delete cascade,
    unique (manager,request_id)
);
create index latest_report on venue_reporting.events (venue_id,area_id,kind,seq desc);
create index report_rate on venue_reporting.events (manager,updated_at desc);
alter table venue_reporting.members enable row level security;
alter table venue_reporting.areas enable row level security;
alter table venue_reporting.events enable row level security;
revoke all on all tables in schema venue_reporting from public, anon, authenticated;
revoke all on all sequences in schema venue_reporting from public, anon, authenticated;

create function public.managed_report_areas(p_venue text) returns jsonb
language sql stable security definer set search_path = '' as $$
    select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'kind',a.area_kind,'kinds',a.allowed)), '[]')
    from venue_reporting.areas a join venue_reporting.members m using (venue_id)
    where a.venue_id = p_venue and m.manager = auth.uid() and m.enabled and m.verified_at <= now()
$$;
revoke all on function public.managed_report_areas(text) from public, anon, authenticated;
grant execute on function public.managed_report_areas(text) to authenticated;

create function public.set_area_report(p_venue text, p_area text, p_kind text, p_minutes integer, p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
    actor uuid := auth.uid();
    stamp timestamptz;
begin
    -- Serialize this manager's writes before checking the rate and replay key.
    if actor is null then raise insufficient_privilege; end if;
    perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
    perform 1 from venue_reporting.members m join venue_reporting.areas a using (venue_id)
    where m.manager = actor and m.venue_id = p_venue and m.enabled and m.verified_at <= now()
      and a.id = p_area and p_kind = any(a.allowed) for update of a, m;
    if not found then raise insufficient_privilege; end if;
    if p_request is null or p_minutes is null or p_minutes not in (0,30,60,120,240)
       or (p_kind = 'sunshine' and p_minutes > 30) then raise invalid_parameter_value; end if;
    if exists (select from venue_reporting.events where manager = actor and request_id = p_request) then return; end if;
    stamp := clock_timestamp();
    if (select count(*) from venue_reporting.events where manager = actor
        and updated_at > stamp - interval '1 minute') >= 12 then raise exception 'Too many updates'; end if;
    insert into venue_reporting.events(venue_id,area_id,kind,manager,request_id,updated_at,expires_at)
    values (p_venue,p_area,p_kind,actor,p_request,stamp,stamp + make_interval(mins => p_minutes));
end;
$$;
revoke all on function public.set_area_report(text,text,text,integer,uuid) from public, anon, authenticated;
grant execute on function public.set_area_report(text,text,text,integer,uuid) to authenticated;

create function public.guest_area_reports() returns jsonb
language sql stable security definer set search_path = '' as $$
    -- Resolve the last action BEFORE filtering: zero minutes means off.
    with latest as (
        select distinct on (venue_id,area_id,kind) * from venue_reporting.events
        order by venue_id,area_id,kind,seq desc
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'venueId',e.venue_id, 'areaId',a.id, 'area',a.name, 'areaKind',a.area_kind,
        'kind',e.kind, 'updatedAt',e.updated_at, 'expiresAt',e.expires_at,
        'source','venue_staff', 'confirmed',true)), '[]')
    from latest e join venue_reporting.areas a on a.venue_id = e.venue_id and a.id = e.area_id
    join venue_reporting.members m on m.manager = e.manager and m.venue_id = e.venue_id
    where m.enabled and m.verified_at <= e.updated_at and e.kind = any(a.allowed)
      and e.updated_at <= now() and e.expires_at > now()
$$;
revoke all on function public.guest_area_reports() from public, anon, authenticated;
grant execute on function public.guest_area_reports() to anon, authenticated;
commit;
