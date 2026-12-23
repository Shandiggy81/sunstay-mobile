-- Disposable database ONLY. Run after venue-area-reports.sql with stub
-- auth.users, auth.uid() (reads request.jwt.claim.sub), public.venues and roles.
begin;
insert into public.venues(id) values ('court'), ('other');
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001');
insert into venue_reporting.members values
    ('court','00000000-0000-4000-8000-000000000001',now() - interval '1 day',true);
insert into venue_reporting.areas values
    ('court','north','Courtyard','open',array['heaters','sunshine','umbrellas']),
    ('other','north','Rooftop','open',array['heaters']);
set local role anon;
do $$
begin
    assert public.guest_area_reports() = '[]'::jsonb;
    begin
        perform public.set_area_report('court','north','heaters',30,gen_random_uuid());
        raise exception 'anon write succeeded';
    exception when insufficient_privilege then null; end;
    begin
        perform * from venue_reporting.members;
        raise exception 'anon read private table';
    exception when insufficient_privilege then null; end;
end $$;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
do $$
declare
    req uuid := gen_random_uuid();
begin
    assert jsonb_array_length(public.managed_report_areas('court')) = 1;
    assert public.managed_report_areas('other') = '[]'::jsonb;
    begin
        perform public.set_area_report('other','north','heaters',30,req);
        raise exception 'wrong venue';
    exception when insufficient_privilege then null; end;
    begin
        perform public.set_area_report('court','north','fireplace',30,req);
        raise exception 'unapproved kind';
    exception when insufficient_privilege then null; end;
    begin
        perform public.set_area_report('court','north','sunshine',240,req);
        raise exception 'invalid duration';
    exception when invalid_parameter_value then null; end;
    perform public.set_area_report('court','north','heaters',120,req);
    perform public.set_area_report('court','north','sunshine',30,gen_random_uuid());
    perform public.set_area_report('court','north','umbrellas',30,gen_random_uuid());
    perform public.set_area_report('court','north','heaters',0,gen_random_uuid());
    perform public.set_area_report('court','north','heaters',120,req);
end $$;
reset role;
do $$
begin
    assert (select count(*) from venue_reporting.events) = 4;
    -- Move the synthetic timestamps into this transaction's past.
    update venue_reporting.events set updated_at = updated_at - interval '1 minute',
        expires_at = expires_at - interval '1 minute';
    assert jsonb_array_length(public.guest_area_reports()) = 2;
    assert not (public.guest_area_reports() @> '[{"kind":"heaters"}]');
    assert not (public.guest_area_reports() -> 0 ? 'manager');
    update venue_reporting.events set expires_at = now() where kind = 'sunshine';
    assert jsonb_array_length(public.guest_area_reports()) = 1;
    update venue_reporting.members set enabled = false;
    assert public.guest_area_reports() = '[]'::jsonb;
end $$;
set local role authenticated;
do $$
begin
    begin
        perform public.set_area_report('court','north','heaters',30,gen_random_uuid());
        raise exception 'revoked manager';
    exception when insufficient_privilege then null; end;
end $$;
rollback;
