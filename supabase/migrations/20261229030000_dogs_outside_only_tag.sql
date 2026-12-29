-- ============================================================
-- Four dog friendly pubs that allow dogs outside only.
--
-- Why: "Dog friendly" can't say where, so someone could plan to sit inside
-- with their dog. The card, map preview and Ask Sunny now show "Dogs outside
-- only" for a venue that also has this tag.
--
-- Sources, quotes and page dates: 20261229021500_dog_and_lift_facts_from_
-- venue_websites.sql. In short, each pub's own FAQ page allows dogs only in:
--   dv-21                 The Espy          the front beer garden
--   clue-2024-110326-265  Hopscotch         the side terrace
--   clue-2024-623559-621  Melbourne Public  the outdoor terrace
--   clue-2024-101238-774  Imperial Hotel    the street tables out the front
--
-- "Pet Friendly" stays, so the filter still finds them. Guards: the tag is
-- added only to a venue still tagged dog friendly, and only where it is
-- missing, so a rerun changes nothing. Data only: no schema, policy or grant
-- changes.
-- ============================================================

update public.venues
   set tags = tags || '["Dogs Outside Only"]'::jsonb,
       updated_at = now()
 where id in ('dv-21', 'clue-2024-110326-265', 'clue-2024-623559-621', 'clue-2024-101238-774')
   and tags @> '["Pet Friendly"]'::jsonb
   and not tags @> '["Dogs Outside Only"]'::jsonb;
