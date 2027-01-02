-- ============================================================
-- Move 18 venues to their real location, and rename the Great Britain Hotel.
--
-- Why: hand-entered pins sat 39 m to 732 m from the venue, so their building
-- shade and sun hours were worked out for the wrong spot.
--
-- Sources, checked 2 January 2027:
--   O = OpenStreetMap, V = Vicmap Address (State of Victoria, CC BY 4.0),
--   T = the venue's Visit Victoria listing.
--   df-02       Lion and Wombat    O node at 107 Grey St; V agrees within 15 m
--   df-09       Morning Star       V 3 Electra St (not in O); T and Broadsheet give that address
--   df-11       Three Crowns       O 365 Victoria St; the council row for the pub is 11 m away
--   dv-01       Wonderland         O node 10718125506; V agrees within 5 m
--   dv-03       The Vineyard       O way 45316832; V agrees within 15 m
--   dv-09       CQ                 V 113 Queen St; the council row for the bar is 12 m away
--   dv-12       Railway Hotel      O node 5479139340 (29 Chapel St); V agrees within 15 m
--   dv-15       Boatbuilders Yard  O node 3072718452; T gives the same point
--   dv-20       Mr Tulk            O node 1427579135; T agrees within 20 m
--   dv-21       The Espy           O node 302753749; V agrees within 25 m
--   dv-22       Arbory Afloat      O node 6176046759; T is about 35 m away
--   dv-27       Transport Hotel    O building centre, Federation Square; not confirmed by V or T
--   dv-nat-02   Donovans           O node 577493638; T agrees within 20 m (V has one point for the whole foreshore)
--   dv-nat-03   Stomping Ground    O way 1061274292; V agrees within 15 m
--   dv-stay-03  The Retreat        O node 2097525260; V agrees within 5 m
--   dv-stay-06  Cookie             O node 2447744024; V agrees within 10 m
--   dv-stay-07  Harlow             O node 6919672588; V agrees within 10 m
--   dv-stay-09  Grace Darling      O node 389387822; V agrees within 5 m
--
-- seed_venue_morphology() then rebuilds each moved venue's building shade. Its
-- weather columns refresh on the next 20-minute enrich run.
--
-- Guards: a venue moves only while it still has the old point, and is reseeded
-- only if it moved, so a later hand edit is never overwritten and a rerun
-- changes nothing. Read-only checks that day: every guard matched one row.
-- Data only: no schema, policy or grant changes, and nothing is deleted.
-- ============================================================

do $$
declare
  pin record;
begin
  for pin in
    select * from (values
      ('df-02',      -37.8592::float8,  144.9778::float8, -37.863852::float8,  144.9812596::float8),
      ('df-09',      -37.8577,          144.8994,         -37.864291,          144.899022),
      ('df-11',      -37.8068,          144.9556,         -37.8053926,         144.949472),
      ('dv-01',      -37.8546,          144.9925,         -37.8558325,         144.992456),
      ('dv-03',      -37.8679,          144.979,          -37.8675445,         144.9784891),
      ('dv-09',      -37.81525,         144.9626,         -37.815745,          144.960783),
      ('dv-12',      -37.8558,          144.9924,         -37.8566666,         144.9923085),
      ('dv-15',      -37.8245,          144.9528,         -37.82414,           144.9529795),
      ('dv-20',      -37.8099,          144.9645,         -37.8095603,         144.9646236),
      ('dv-21',      -37.8624,          144.9734,         -37.8640582,         144.973013),
      ('dv-22',      -37.819,           144.965,          -37.8191383,         144.9662685),
      ('dv-27',      -37.8177,          144.968,          -37.8184083,         144.9683766),
      ('dv-nat-02',  -37.8678,          144.9748,         -37.8685652,         144.9750841),
      ('dv-nat-03',  -37.8048,          144.9868,         -37.8046011,         144.9907955),
      ('dv-stay-03', -37.7708,          144.9608,         -37.7711432,         144.9615882),
      ('dv-stay-06', -37.8115,          144.9638,         -37.8120225,         144.9651607),
      ('dv-stay-07', -37.8268,          144.9975,         -37.8268118,         144.9980054),
      ('dv-stay-09', -37.806,           144.9835,         -37.804851,          144.983442)
    ) as p(id, old_lat, old_lng, new_lat, new_lng)
  loop
    update public.venues
       set lat = pin.new_lat, lng = pin.new_lng, updated_at = now()
     where id = pin.id and lat = pin.old_lat and lng = pin.old_lng;
    if found then
      perform public.seed_venue_morphology(pin.id);
    else
      raise warning 'venue pins: % is not at its old point, left alone', pin.id;
    end if;
  end loop;
end $$;

-- The Great Britain Hotel, 447 Church Street, Richmond, is now Harlow.
-- Source: https://harlowbar.com.au/ and its FAQ page (dogs in outdoor areas
-- only), read 2 January 2027. Cleared because Harlow doesn't confirm them: the
-- old photo, outdoor heating, and the craft beer, live music and afternoon sun tags.
update public.venues
   set "companyName" = 'Harlow',
       "venueName" = 'Harlow',
       tags = '["Beer Garden", "Rooftop", "Pet Friendly", "Dogs Outside Only"]'::jsonb,
       heating = null,
       "hasCozy" = false,
       opening_hours = 'Mon–Wed 11:30am–11pm; Thu 11:30am–midnight; Fri 11:30am–2am; Sat 11:30am–3am; Sun 11:30am–midnight.',
       "hoursVerifiedAt" = '2027-01-02',
       "hoursSourceUrl" = 'https://harlowbar.com.au/',
       venue_description = 'A Church Street pub with a beer garden, a rooftop with city views and a basement bar.',
       official_website_url = 'https://harlowbar.com.au/',
       contact_phone = '(03) 9810 0082',
       notes = 'Formerly The Great Britain Hotel.',
       image_url = null,
       updated_at = now()
 where id = 'dv-stay-07'
   and "venueName" = 'The Great Britain Hotel';
