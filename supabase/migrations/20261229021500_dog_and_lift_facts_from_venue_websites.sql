-- ============================================================
-- Dogs and lifts, from the venues' own websites.
--
-- Why: only 18 of 1,087 venues were tagged dog friendly and only one had lift
-- details, while these pubs answer both on their FAQ pages. Each page was read
-- on 29 Dec 2026, and its address matches the row. Dates below are when the
-- venue last updated the page.
--
-- Dogs ('Pet Friendly' shows as "Dog friendly"). All four allow dogs outside
-- only, which the tag cannot say yet:
--   dv-21                 The Espy          hotelesplanade.com.au/faqs (27 Nov 2026)
--     "welcome in the front beer garden, we just ask that they remain on leash"
--   clue-2024-110326-265  Hopscotch         hopscotchmelbourne.com.au/faqs (1 May 2026)
--     "welcome in our side terrace area, on a walk-in basis"
--   clue-2024-623559-621  Melbourne Public  melbournepublic.com.au/faq (1 May 2024)
--     "welcome, but permitted only in the outdoor Terrace"
--   clue-2024-101238-774  Imperial Hotel    bourkestreetimperial.com/faq (8 Nov 2023)
--     "permitted on street tables out the front of the venue"
--
-- Lifts and accessible toilets:
--   stk-prince-bandroom   Prince Bandroom   theprince.com.au/faq (12 Nov 2026)
--     "let our door staff know if you require assistance. Our team will escort
--     you via the lift or ramp"; "an accessible toilet at the rear of the venue"
--   clue-2024-101238-774  Imperial Hotel    (as above)
--     "access to all three levels via lift". The page places its bathrooms but
--     does not call them accessible, so the toilet stays not known.
--   dv-06                 Garden State      gardenstatehotel.com.au/faqs (22 Apr 2024)
--     "limited access to our Beer Garden tiers. Our Rose Garden and private
--     function spaces can be reached via our lift". No toilet answer.
--   clue-2024-104021-680  Duke of Wellington dukeofwellington.com.au/faq (5 May 2025)
--     Asked "Is there wheelchair access?": "Elevator access to all levels with
--     designated bathrooms on the Ground Floor and Level One"
--
-- access_lift means "reaches every guest area", so it is true only where the
-- page says all levels; the others name where the lift goes and leave it NULL.
-- access_verified_at is the page's own date, not the day we read it: the card
-- shows it as "Confirmed by the venue, Nov 2023".
--
-- Guards: the tag is added only where it is missing, and access facts are
-- written only while a row has none, so later edits are never overwritten and
-- a rerun changes nothing. Data only: no schema, policy or grant changes.
-- ============================================================

update public.venues
   set tags = coalesce(tags, '[]'::jsonb) || '["Pet Friendly"]'::jsonb,
       updated_at = now()
 where id in ('dv-21', 'clue-2024-110326-265', 'clue-2024-623559-621', 'clue-2024-101238-774')
   and not coalesce(tags, '[]'::jsonb) @> '["Pet Friendly"]'::jsonb;

update public.venues as v
   set access_lift = f.lift,
       access_lift_floors = f.lift_to,
       access_accessible_toilet = f.toilet,
       access_accessible_toilet_floor = f.toilet_at,
       access_source = 'venue',
       access_verified_at = f.page_updated,
       updated_at = now()
  from (values
    ('stk-prince-bandroom', null::boolean, 'the Bandroom (ask the door staff)',
      true, 'at the rear of the venue', timestamptz '2026-11-11 22:49:54+00'),
    ('clue-2024-101238-774', true, 'all three levels',
      null, null, timestamptz '2023-11-08 04:20:18+00'),
    ('dv-06', null, 'the Rose Garden and function spaces (limited access to the beer garden tiers)',
      null, null, timestamptz '2024-04-22 00:00:10+00'),
    ('clue-2024-104021-680', true, 'all levels',
      true, 'ground floor and level one', timestamptz '2025-05-04 23:26:48+00')
  ) as f(id, lift, lift_to, toilet, toilet_at, page_updated)
 where v.id = f.id
   and num_nonnulls(v.access_step_free_entry, v.access_entry_steps, v.access_lift,
         v.access_lift_floors, v.access_stairs_only_areas, v.access_accessible_toilet,
         v.access_accessible_toilet_floor, v.access_toilet_level, v.access_toilet_distance_m,
         v.access_source, v.access_verified_at) = 0;
