# iPhone walkthrough: integration handoff

Scope: behaviour, shared data and tests, not icon design, pin styling or graph layout.
Coordinate changes to App.jsx, VenueMap.jsx, VenueCard.jsx, VenueCardSections.jsx,
PartnerRightNow.jsx, OwnerDashboard.jsx, FilterSheet.jsx and BookingPreview.jsx
before merging concurrent visual work. No CSS or artwork is required by this change.

## Results and ranking

- The automatic sort used to be derived unconditionally from weather, so resetting
  activeFilters reinstated it. It was a ranking, not a filter. The cosy count
  under the venue total describes a subset, not the number of results.
- App's autoWeather switch lasts for this app mount. Clear resets search, explicit
  filters and map bounds and dismisses an applicable weather order, even when
  temporarily masked by Stays or Sunny now. Filters can opt back in. Rain itself
  is still reported. listVenues supplies marker IDs and the displayed count.
- live-* filters require ALL selected updates, across the venue's areas. They do
  not stand in for static amenities, forecast sun or a particular room's view.
  Wet promotes active shelter, cold promotes active heat, windy promotes lowered
  blinds. Umbrellas and heaters alone are not proof of a dry seat. Within tiers,
  preserve existing ordering. Sort and count both use comfortTier.

## Pin and card contract for Claude Code

Use useVenueFeatures().liveVenueFeatures[String(venue.id)] at render time.
An absent entry means **no current confirmation**, not a negative observation.

| Field | Meaning |
| --- | --- |
| source | preview (device only) OR venue_staff (authenticated server path) |
| activeKinds | unique strings; no priority, no mutually exclusive state |
| areaUpdates | newest first: areaId, area, areaKind, kind, updatedAt, expiresAt |
| heatersOn, fireplaceOn | compatibility flags for the current flame treatment only; firepit counts as warmth |

Area kind is open, covered or inside. Area name identifies actual seating,
e.g. Outdoor seating, Courtyard or Rooftop; add the named areas under Listing.
Kinds are sunshine, shelter, umbrellas, heaters, aircon, fireplace, blinds and
firepit. UPDATE_KINDS in areaUpdates.js defines labels, icons and compatibility.
Sun must be reconfirmed after 30 minutes. Other updates expire after 30, 60,
120 or 240 minutes. Off removes just that area/kind. UTC ISO timestamps; display
in venue time. Never read seed sunshineNow, heatersOn, hasFireplace or tags
as reports. Preview data is not imported when publishing is enabled.

On individual Mapbox marker roots read data-active-kinds (space-separated;
use token selectors, not equality) and data-update-source. For example,
[data-active-kinds~="sunshine"][data-active-kinds~="heaters"] can match a pin
which ALSO has umbrellas. liveAreaNote supplies the pin name/title and list text;
the card and dashboard break down each area and time. Preserve all these names
and accessible labels, selection and the Mapbox-owned marker transform. Clusters
represent counts, not a report by every venue.
The glow is drawn from the same areaUpdates by pinFeatures.js, mapPins.js and
featureGlow.css; PIN_FEATURES sets which one leads. Sunshine shares
the golden sun with the pin's own reading, except after dark or while it rains,
when the pin only names the report. Build every pin view with venuePinView
(VenueMap.jsx), so a repaint on tap or hover keeps the sky and the reports.
A report does not override a building model or a regional rain forecast.

## Graph inputs, not a new engine

- Geometry (venues, stays, property examples, partner and booking): use
  cardSunWindows(engineDay) -> { date, timezone, windows: [{start,end}],
  sunrise, sunset }. Local YYYY-MM-DD, IANA zone and absolute UTC epoch ms.
  Minute-aligned, ordered, merged windows; null = no usable model, [] = model
  supplied no direct sun. Use layoutSunWindows for clipping and visible totals.
  Sunrise/sunset are astronomical bounds, not views or guaranteed balcony sun.
- Sky: deriveSunForecast supplies the venue date/timezone, local-hour slots,
  forecastShare (0..1, null for unknown) and skyNow/rainAt. Keep clear-day sun,
  obstacle shade, forecast and staff reports separate. Open-Meteo is a forecast,
  not an on-site sensor. No new weather fetches. Reject future/stale microclimate
  rows; preserve building-specific exposure and the existing partial-cloud model.
- Wind: venueDayWind -> outsideToday -> windTodayChart. Chart date/timezone
  follow the forecast. Column timestamp is the forecast row's epoch ms or null.
  kmh and gustKmh refer to the venue, regionalKmh to the upstream open air,
  feelsLike is Celsius. From is meteorological direction; towards is the arrow.
  Null is not calm. Never interpolate unknown wind. The existing wall-hour
  view cannot display a repeated DST hour as two distinct labels.
- Booking compares fixed room/orientation combinations only. A selection is not
  a promise that a hotel has inventory. Confirmation keeps the reviewed day's
  graph data in memory; no storage, checkout or transaction API. This demo
  has no numerical sun score. Keep the same window and duration, not a second
  invented score. Long-range dates link to BOM monthly climate averages.
- The shipped 1,758 National Public Toilet Map rows were filtered Accessible=true
  at import. The loader marks only that extract. General feeds need an explicit
  boolean seventh field or access remains unknown. Directions use facility
  coordinates, not the venue; distance is straight-line, not a wheelchair route.
  There is no ordinary-only public facility feed bundled.

## Publishing is NOT enabled

No real OTP, grants, production requests or publishing are required to test this.
See docs/proposals/venue-area-reports.sql and its disposable test, not migrations.
Default device-only previews remain labelled. VITE_VENUE_REPORTS=1 is only
for an approved pilot build with the reviewed backend and existing manager
accounts. Never enable against an unprepared project. The server, not the
dashboard, restricts allowed areas/kinds and membership. No self-enrolment.
One guest snapshot per visible minute plus foreground and post-write refresh;
no per-venue polling. On read failure the snapshot is withdrawn. After a
confirmed write other devices can lag by the poll interval. No push alerts.

Before approval: review proposal with #314 and the Supabase owner, plan audit
retention and load limits, verify OTP delivery and membership provisioning,
and test on staging with separate manager/guest sessions. Leave the flag unset
until then. Tests: npm test, npm run build, npm run test:smoke and separately
npm run test:smoke -- --config=playwright.reports.config.js (fake client only).
For the SQL contract use a disposable PostgreSQL with anon/authenticated roles,
auth.users(id uuid primary key), public.venues(id text primary key), and a stub
auth.uid() reading current_setting('request.jwt.claim.sub', true)::uuid.
Never run the fixture on a real project.

Rollback: close the draft, or revert its commit on a new branch. No migration
rollback or data backfill is needed. An approved future pilot can independently
disable the flag; that alone does not revoke server permissions.
