# Partner publishing: what the backend PR needs

See [the iPhone walkthrough handoff](iphone-reliability.md) for the disabled
area-report pilot and its unapplied SQL proposal. It supersedes the report
notes below only. Staff sunlight is a separate, expiring area report, never
an override for the model. No other partner data is published by that pilot.

The partner preview (`src/components/OwnerDashboard.jsx`) is a labelled demo. Everything a manager
sets stays on their phone, and nothing reaches Supabase. This file lists what a separate backend PR
has to add before guests can see any of it. Nothing here is applied. That PR is a production change
(migrations and grants), so it needs the owner's explicit approval, as do its merge and deploy.

## What the preview stores today (device-local)

| What | Where | Guest-facing label now |
| --- | --- | --- |
| Right now area updates ("Heaters on · Covered terrace", 30 min to 4 h) | `useVenueFeatures`, localStorage `ss-partner-live-preview` | "Partner preview on this device" |
| Areas: name, inside / covered / open, way in to the seating, dog, pram and kids rules | `usePartnerTools`, localStorage `ss-partner-tools` (`areas`) | "From the partner preview on this device" |
| Menu options and allergen handling | `usePartnerTools` (`menu`) | same, plus the allergy caveat |
| Hotel room types: side, floors, balcony or window, confirmation | localStorage `ss-partner-stay` (stays inside the panel) | Guest preview only: "Confirmed by the hotel" |

The helpers are pure and tested: `src/utils/areaUpdates.js`, `partnerTools.js` (`sanitiseAreas`,
`sanitiseMenu`), `partnerStay.js` (`roomConfirmGaps`, `editRoomType`, `stayGuestVenue`).

## Reuse PR #314 (Codex venue heaters pilot), don't start again

Draft PR #314 already proposes most of the plumbing in `docs/proposals/venue-area-heaters.sql` and
`docs/operations/venue-heaters-pilot-handoff.md`: private tables for manager memberships, named guest
areas and expiring reports; sign-in with an emailed one-time code, only for accounts that already
exist; RPCs `get_managed_venue_areas`, `publish_venue_area_heaters`, `get_venue_area_heaters` and
`get_venue_guest_areas`; report lengths of 30, 60, 120 and 240 minutes (default 2 hours); source
`venue_staff`; at most 12 reports a minute from each manager; and 15-second polling. The preview's lengths and default
match it on purpose. Its memberships start inactive and record how the manager was verified: in
person, or through the venue's published phone number.

Differences to settle in the backend PR:
- **Report kinds.** #314 publishes heaters only. The preview has air con, fireplace, heaters, café
  blinds, umbrellas and fire pit (`UPDATE_KINDS`). Generalise the publish RPC to a checked kind.
- **Area kinds.** #314 uses terrace, courtyard, beer garden, indoor and other. The preview needs
  shelter (inside, covered, open) to decide which updates fit an area. Store both, or map one to the other.
- **Area names.** #314 allows 80 characters; the preview allows 40 so a name fits a phone row.
- **Conflicts.** #314 changes `src/utils/venueFeaturePin.js`, `VenueCard.jsx`, `App.jsx` and
  `VenueMap.jsx`, and already conflicts with `main`. Rebuild its client parts on the current
  helpers rather than merging it as it stands.

## What the backend PR needs

1. **Who may post.** Partner sign-in, and a verified link between a person and a venue. Who
   approves a claim is a product decision; #314's answer (verified in person or through the venue's
   published phone number, then switched on by SunStay) is a starting point. Reports, areas, menus
   and room confirmations are written only by a verified member of that venue, through SECURITY
   DEFINER RPCs that check membership.
2. **Tables.** RLS on every new table. Expiring area reports (venue, area, kind, set at, ends at,
   set by). Venue areas (name, kind, shelter, step-free, steps, dogs, prams, kids). Venue menu
   (options, allergen handling from a fixed list: no free text). Room type facts (`room_facade` and
   `floor_range` at `hotel_confirmed`, with who confirmed, when, and an expiry), which is the shape
   `roomTypeEvidence` in `src/utils/stayRoomTypes.js` already reads.
3. **Grants.** Revoke from `public, anon, authenticated` by name on every new function and table,
   then grant only what guests read. `npm test` enforces this (`src/utils/migrationGrants.test.js`).
4. **Reads.** One guest read per venue card (running reports and areas), and the map's warmth
   flags from running reports in `venues_in_bbox` or a sibling RPC. Polling every 15 seconds per
   open card is #314's choice; check the request volume and Supabase plan limits before keeping it.
5. **Guest wording once published.** Replace "Partner preview on this device" with the venue as
   source and the time posted, for example "Posted by the venue · 5:05pm". Keep the end time on every
   update, and never show an ended one.
6. **Allergens.** Keep the fixed wording and the caveat that menu labels aren't an allergy guarantee.
   Get a legal check before guests see staff-confirmed allergen handling.
7. **Abuse and corrections.** A venue can end or correct its own report; SunStay can remove one.
   Keep an audit trail of who posted what.

## Not part of this

The manual "Sun on the terrace" switch was removed from the preview and should not come back as a
report: staff can't override the modelled sun. Venue booking, deposits and notifications stay out.
