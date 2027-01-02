-- ============================================================
-- Merge three venues that were listed twice.
--
-- Each has a curated row and a City of Melbourne (CLUE 2024) row for the same
-- business. Since 20270102090000 corrected the pins, CQ's and Three Crowns'
-- two pins sit 11 to 12 m apart.
--
--   keep    retire                  venue
--   dv-09   clue-2024-108068-50     CQ Bar, level 1, 113 Queen Street
--   df-11   clue-2024-109721-223    Three Crowns Hotel, 365 Victoria Street
--   dv-27   clue-2024-578324-343    Transport Hotel, Federation Square
--
-- The curated rows have the photo, website and tags, so they stay. They take
-- what only the council row has: the outdoor seat count and its source, the
-- missing address and suburb for Three Crowns, and the tags it adds.
--   * Outdoor Seating rests on the council's seat counts (40, 96 and 100).
--     Large Groups: all three venues' own sites offer functions. Wheelchair
--     Accessible at Transport Hotel is OpenStreetMap's tag.
--   * CQ is upstairs: the council row's 3.5 m floor height replaces 0, and its
--     building shade is rebuilt from there. Its own site calls it "CQ Bar".
--
-- The import queue rows become 'duplicate' of the kept venue, like those
-- already matched that way, so a later promote can't bring them back.
--
-- Guards: a pair is merged only while both rows still have the names checked on
-- 2 January 2027, and the council row goes only once the kept row has its seat
-- count, so a rerun changes nothing. Read-only checks that day: none of the six
-- has outdoor points, and there are no triggers on venues. A retired row's
-- microclimate profile cascades. No schema, policy or grant changes.
-- ============================================================

do $$
declare
  pair record;
begin
  for pair in
    select * from (values
      ('dv-09', 'CQ City Bar',        'clue-2024-108068-50',  'CQ Bar',             array['Outdoor Seating', 'Large Groups']),
      ('df-11', 'Three Crowns Hotel', 'clue-2024-109721-223', 'Three Crowns Hotel', array['Outdoor Seating', 'Large Groups']),
      ('dv-27', 'Transport Hotel',    'clue-2024-578324-343', 'Transport Hotel',    array['Outdoor Seating', 'Large Groups', 'Wheelchair Accessible'])
    ) as p(keep_id, keep_name, retire_id, retire_name, add_tags)
  loop
    update public.venues as keep
       set outdoor_seats = council.outdoor_seats,
           source_ref = council.source_ref,
           tags = coalesce(keep.tags, '[]'::jsonb) || coalesce(
             (select jsonb_agg(t order by n)
                from unnest(pair.add_tags) with ordinality as added(t, n)
               where not coalesce(keep.tags, '[]'::jsonb) @> to_jsonb(t)), '[]'::jsonb),
           updated_at = now()
      from public.venues as council
     where keep.id = pair.keep_id and keep."venueName" = pair.keep_name
       and council.id = pair.retire_id and council."venueName" = pair.retire_name;

    if not found then
      raise warning 'venue merge: % and % are not as checked, left alone', pair.keep_id, pair.retire_id;
      continue;
    end if;

    if pair.keep_id = 'dv-09' then
      update public.venues set "venueName" = 'CQ Bar', base_elevation_meters = 3.5 where id = 'dv-09';
      perform public.seed_venue_morphology('dv-09');
    elsif pair.keep_id = 'df-11' then
      update public.venues
         set address = coalesce(address, '365 Victoria Street, West Melbourne VIC 3003'),
             suburb = 'West Melbourne',
             emoji = '🍺'
       where id = 'df-11';
    end if;

    update public.venue_import_candidates
       set status = 'duplicate', existing_venue_id = pair.keep_id
     where id = pair.retire_id;

    delete from public.venues as council
     using public.venues as keep
     where council.id = pair.retire_id
       and keep.id = pair.keep_id
       and keep.outdoor_seats = council.outdoor_seats;
  end loop;
end $$;
