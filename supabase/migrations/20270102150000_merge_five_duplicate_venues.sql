-- ============================================================
-- Merge five venues listed more than once (six spare rows).
--
-- The City of Melbourne import (CLUE 2024) lists a business once per street
-- number, so one venue across neighbouring shopfronts came in two or three
-- times. Peppers was also already curated under its current name.
--
--   keep                   retire                  venue, and why it is one
--   dv-melb-stay-06        clue-2024-630705-293    Peppers Southern Cross Melbourne, formerly
--                                                  Peppers Docklands: one hotel, renamed
--   clue-2024-106195-861   clue-2024-106196-522    362-364 Lygon Street, one restaurant. Sea Salt's
--                                                  own site: "We are now called The Village Carlton"
--   clue-2024-106143-513   clue-2024-106144-514    Tiamo: one site, one set of hours and one
--                          clue-2024-106145-855    address, 303 Lygon Street
--   clue-2024-107557-891   clue-2024-107558-176    Assembly: one coffee shop, two rooms at
--                                                  60-62 Pelham Street
--   clue-2024-105706-90    clue-2024-105707-793    Pho Thin: one shop, 389 Lonsdale Street,
--                                                  entered from Hardware Lane
--
-- Outdoor seats are added together where the council counted separate
-- shopfronts (The Village 45, Tiamo 105, Assembly 12). Not for Pho Thin, whose
-- two counts may be the same seats, or Peppers, whose curated row is unchanged.
-- No pin moves, so no shade needs rebuilding.
--
-- The import queue rows become 'duplicate' of the kept venue, so a later
-- promote can't bring them back.
--
-- Guards: a pair is merged only while both rows still have the names and seat
-- counts checked on 2 January 2027; otherwise it is left alone with a warning.
-- A rerun changes nothing. Read-only checks that day: none of these rows has
-- outdoor points, and there are no triggers on venues. A retired row's
-- microclimate profile cascades. No schema, policy or grant changes.
-- ============================================================

do $$
declare
  pair record;
  spare_seats integer;
begin
  for pair in
    select * from (values
      (1, 'dv-melb-stay-06',      'Peppers Southern Cross Melbourne', 'clue-2024-630705-293', 'Peppers Docklands Hotel', 16, false),
      (2, 'clue-2024-106195-861', 'Sea Salt Kitchen',                 'clue-2024-106196-522', 'Sea Salt Kitchen',        22, true),
      (3, 'clue-2024-106143-513', 'Tiamo',                            'clue-2024-106144-514', 'Tiamo',                   45, true),
      (4, 'clue-2024-106143-513', 'Tiamo',                            'clue-2024-106145-855', 'Tiamo',                   30, true),
      (5, 'clue-2024-107557-891', 'Assembly',                         'clue-2024-107558-176', 'Assembly Store',           6, true),
      (6, 'clue-2024-105706-90',  'Pho Thin',                         'clue-2024-105707-793', 'Pho Thin 13 Lo Duc',      20, false)
    ) as p(n, keep_id, keep_name, retire_id, retire_name, retire_seats, add_seats)
    order by n
  loop
    select spare.outdoor_seats into spare_seats
      from public.venues as spare
      join public.venues as keep on keep.id = pair.keep_id and keep."venueName" = pair.keep_name
     where spare.id = pair.retire_id
       and spare."venueName" = pair.retire_name
       and spare.outdoor_seats = pair.retire_seats;

    if not found then
      raise warning 'venue merge: % and % are not as checked, left alone', pair.keep_id, pair.retire_id;
      continue;
    end if;

    if pair.add_seats then
      update public.venues
         set outdoor_seats = coalesce(outdoor_seats, 0) + spare_seats,
             updated_at = now()
       where id = pair.keep_id;
    end if;

    if pair.keep_id = 'clue-2024-106195-861' then
      update public.venues
         set "venueName" = 'The Village Carlton',
             address = '362-364 Lygon Street Carlton VIC 3053',
             official_website_url = coalesce(official_website_url, 'https://www.thevillagecarlton.com.au/')
       where id = pair.keep_id;
    elsif pair.keep_id = 'clue-2024-107557-891' then
      update public.venues
         set address = '60-62 Pelham Street Carlton VIC 3053'
       where id = pair.keep_id;
    end if;

    update public.venue_import_candidates
       set status = 'duplicate', existing_venue_id = pair.keep_id
     where id = pair.retire_id;

    delete from public.venues
     where id = pair.retire_id and "venueName" = pair.retire_name;
  end loop;
end $$;
