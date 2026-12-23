# After Dark: event coverage and sources

What After Dark lists, how complete that is, and which second sources could fill the gaps. Read this
before adding an event source, widening the reach or changing `supabase/functions/events-tonight`.

## What the list shows today

- **One source: Ticketmaster's Discovery API v2**, through the Supabase Edge Function
  `supabase/functions/events-tonight`. The key (`TICKETMASTER_API_KEY`) stays on the server; the
  browser never calls Ticketmaster. The Discovery API returns Ticketmaster, Universe, FrontGate and
  Ticketmaster Resale listings by default ([Discovery API docs](https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/)).
- **Reach:** Nearby (3 km) is the default on every load. Wider Melbourne (10 km) is opt-in, under the
  list. 10 km is the function's own cap (`MAX_RADIUS_KM` in `request.js`), so a larger reach needs a
  function change, which is a production deploy on merge.
- **Centre:** Flinders St Station, unless the map is zoomed in to 14 or closer inside Melbourne (the map
  centre) or the guest used Near me (`afterDarkOrigin` in `src/utils/afterDarkHome.js`). The list never
  needs the map: it works when Mapbox fails, and the browser tests run with no Mapbox token.
- **Kept:** live music, comedy, theatre and family shows. **Dropped:** sport, film and other categories,
  cancelled or postponed shows, shows without a set time, and shows without a venue location.
- **Never invented:** there is no demo fallback. An empty feed shows "No shows listed near here
  tonight." and an error shows Retry.
- **One row per show:** `dedupeEvents` merges listings that start within 30 minutes and 150 m of each
  other with matching titles. Within one source the shorter title's words must all appear in the longer
  one ("The Murlocs" and "The Murlocs (VIP Upgrade)"), so two different shows in one room stay two rows.
  A plain listing wins over an add-on (VIP, package, upgrade, platinum, hospitality, parking), and an
  add-on's price never becomes the show's "From" price.

## Measured coverage

Recorded figures, not re-measured since:

- **22–24 Oct 2026:** the live feed had 4–11 CBD events a night, none at pubs
  (`docs/design/venue-accounts-proposal.md`).
- **About 24 Nov 2026:** the #322 deploy preview listed two real shows, both at the Athenaeum.
- **22 Dec 2026:** not re-measured. The cloud session could not reach app.ticketmaster.com or the
  Supabase function, and the Ticketmaster connector failed to connect.

Ticketmaster covers ticketed theatres and the larger rooms well. Most small live music and comedy sells
through Moshtix, Oztix, Humanitix, venue websites or the door, so it is missing. The opt-in wider reach
adds more Ticketmaster rooms but does not change that.

Another limit: the function asks for at most 100 events per request, sorted by start time, before it
drops sport and film. A very busy night at 10 km could cut off late shows. No recorded night has come
close.

### Re-measuring (read-only, for the owner)

From a machine that can reach the project. Use the public anon key, never a service-role key.
`date -d` is GNU date; on macOS use `date -u -v+12H +%Y-%m-%dT%H:00:00Z`.

```bash
START=$(date -u +%Y-%m-%dT%H:00:00Z); END=$(date -u -d '+12 hours' +%Y-%m-%dT%H:00:00Z)
curl -s "$SUPABASE_URL/functions/v1/events-tonight?lat=-37.8183&lng=144.9671&radius=10&start=$START&end=$END" \
  -H "apikey: $ANON_KEY" -H "Authorization: Bearer $ANON_KEY" \
  | jq '[._embedded.events[] | {name, venue: ._embedded.venues[0].name, start: .dates.start.dateTime}]'
```

Run it with `radius=3` too, on a Friday and a quiet weeknight. Count the rows the app would keep:
music, comedy, theatre and family, not cancelled. The function allows 20 requests a minute per address.

## What the function keeps

`trimDiscoveryBody` in `supabase/functions/events-tonight/request.js` keeps only what the list reads:
the event's id, name, link, start, time zone, status, classifications and price ranges, and the
venue's name and location. Since #373 it also keeps:

| Field | Shown as | Cap |
|---|---|---|
| venue `city.name` | the suburb after the venue name ("Corner Hotel, Richmond") | 80 characters |
| event `accessibility.info`, else venue `accessibleSeatingDetail` | an "Access:" line, in the listing's own words | 1,000 characters each |
| event `ageRestrictions.legalAgeEnforced` | the 18+ badge (titles like "(18+ Event)" already set it) | true or false only |

Everything else is dropped, including addresses, postcodes, phone numbers, box-office details, images,
promotional text and ticket limits. `normaliseTicketmasterEvent` reads the kept fields when they are
present and shows nothing when they are not. `src/utils/eventsTonightFunction.test.js` checks that a
trimmed sample reply normalises exactly like the full one.

Access text is shown word for word (markup removed, cut at 200 characters). SunStay doesn't check it
and never infers access from a venue's name, type or photos.

## Second sources

None is enabled. Each needs the owner's approval for cost and licence before any code reads it.

| Source | What it would add | Access | Next step |
|---|---|---|---|
| **Venues entering their own events** | Pub gigs, trivia, comedy nights, DJs | No outside permission. `src/utils/venueEvents.js` validates and lists them (in review by default), but nothing in the app uses it yet. Needs venue accounts and publishing (#314) | **Recommended first.** Show as "From the venue" |
| **Moshtix** | Small and mid-size live music and comedy | Moshtix is part of Ticketmaster's suite ([Ticketmaster Business](https://business.ticketmaster.com.au/?p=4515)). Its own API keys cover an account holder's own events only ([Audience Republic help](https://intercom.help/audiencerepublic/en/articles/11175318-how-to-connect-moshtix)) | Ask Ticketmaster whether Moshtix events can come through the Discovery API under the existing key. Unverified |
| **Eventfinda** (AU) | Broad community listings, including gigs and comedy | Developer API on application ([overview](https://www.eventfinda.co.nz/api/v2/overview), [usage](https://www.eventfinda.co.nz/api/v1.0/usage)). Its terms bar commercial use without written permission | Ask for written permission and pricing |
| **Oztix** | Independent live music | Partner API, on approval ([summary](https://www.sportsfirst.net/sportsapi/oztix-api)) | Ask Oztix |
| **ATDW Atlas** | Festivals and tourism-grade events | Distributor licence and key; ATDW sets the price; cached data must be refreshed at least twice a week ([licence](https://support.atdw.com.au/en/articles/44011-distribution-licence-agreement), [API guide](https://support.atdw.com.au/en/articles/43995-api-guide)) | Only if festivals matter more than gigs |
| **What's On Melbourne** (City of Melbourne) | Council and major events | No published API or licence for the listings ([site notes](https://whatson.melbourne.vic.gov.au/llms.txt)). The open data portal's [live music venues dataset](https://data.gov.au/data/dataset/melbourne-live-music-venues) lists venues, not events | Ask the council's open data team |
| **Eventbrite** | — | Public event search API shut down on 12 Dec 2019, with no replacement ([announcement](https://groups.google.com/g/eventbrite-api/c/FT2MsDswdrA)) | Not viable |
| **Scraping** gig guides or venue sites | — | Not permitted without permission, and brittle | Don't |

### Before mixing sources in one list

- Ticketmaster's terms bar apps that replicate Ticketmaster's own experience, and set branding and
  linking rules ([terms of use](https://developer.ticketmaster.com/support/terms-of-use/)). A December
  2026 read found no explicit rule against listing other sellers' events beside Ticketmaster's, but get
  a legal read before launching a mixed list. This is open question 5 in `docs/design/venue-accounts-proposal.md`.
- Each row names its seller: the Tickets link's accessible name ends "on Ticketmaster", or the seller's
  site name for other links (`ticketSiteName`). Keep the footer's source line accurate when a source is
  added.

## Adding a source (once approved)

1. Normalise it to the event shape at the top of `src/utils/afterDarkEvents.js`, with its own `source`
   and an id prefix (`tm:`, `venue:`).
2. Keep facts only: no images or promotional copy, and suburb or access text only from the source.
3. Make sure `dedupeEvents` merges its twins with Ticketmaster rows (start time, place and title), and
   add tests in `src/utils/afterDarkEvents.test.js` or `venueEvents.test.js`.
4. Update the footer line in `AfterDarkPanel.jsx` and the browser test in `e2e/after-dark-panel.spec.js`.

## Optional Live Music Locator pilot (22 December 2026)

[Live Music Locator](https://www.livemusiclocator.com.au/about/how-to-use-livemusiclocator)
describes a free open API for displaying geolocated live music in existing products.
[API docs](https://www.livemusiclocator.com.au/docs) request attribution. The direct
Melbourne sample for 22–28 December returned 217 listings, of which 204 had confirmed
status, explicit time and coordinates after validation. 152 had start times at or
after 5 pm and were within 10 km of Flinders Street Station. These are source listings,
not independently verified shows or an incremental count over Ticketmaster. One
23 December Toff event was checked against the venue's calendar.

The code remains disabled unless the **server** environment variable
`LIVE_MUSIC_LOCATOR_ENABLED=true` is deliberately set. Confirm commercial reuse
terms, mixed-feed compliance and attribution with the relevant providers before
activation. No production secret, migration, key or deployment is part of this PR.

- A fixed Melbourne date-range query shares one 15-minute city snapshot per warm
  edge instance across origins and radii; concurrent requests coalesce. Failure
  backoff is one minute per instance. This is not a global hard quota.
- The provider never receives visitor coordinates. The edge filters by the existing
  window and rounded radius with a rounding cushion, and the app applies the exact
  scope and existing evening/deduplication logic.
- Each source is labelled; one surviving source can still be displayed during an
  outage. No promotional text, photos, guessed accessibility, assumed indoor/outdoor
  setting, guessed suburb, or fabricated admission price. Free only from explicit
  free tags or zero prices. LML details link if there is no HTTPS ticket link.
- After the owner approves enabling it, validate the real function in a separate
  test environment and check cancellation, attribution and mixed-source rows
  before any production activation. Disable the server flag to roll back the feed.

## Optional One Ticket comedy pilot (22 December 2026)

[One Ticket's docs](https://business.oneticket.com.au/developers) publish a no-key,
read-only event search. A Melbourne comedy query for 23–29 December returned four
listings (Bar Humbug Comedy, Comedy Therapy, Mirage Comedy open mic, Working it out).
Keep the original One Ticket booking page. No purchase or real booking is performed.
No commercial-reuse terms have been separately confirmed.

This small pilot handles only explicitly comedy-related listings at a reviewed venue
AND exact street address. Match the source name and normalized Melbourne VIC 3000
address (street abbreviations only); changed or unknown addresses are excluded, not
guessed. The three building coordinates are from City of Melbourne
[CLUE café/restaurant/bistro seats](https://data.melbourne.vic.gov.au/explore/dataset/cafes-and-restaurants-with-seating-capacity/)
(CC BY; metadata verified). Latest 2025 rows support 586 Little Bourke Street
(Bar Humbug) and 25 Bank Place (Marrakech). Earlier 2019 rows identify the
313–315 Flinders Lane building; the current
[Miranda Bar](https://whatson.melbourne.vic.gov.au/eat-and-drink/miranda-bar) and
[Underground Comedy](https://whatson.melbourne.vic.gov.au/things-to-do/underground-comedy)
list the exact 313 address. Building coordinates do NOT verify step-free access,
actual seating, or show status. The city also lists
[Bar Humbug Comedy](https://whatson.melbourne.vic.gov.au/things-to-do/bar-humbug-comedy)
on 23 December. Do not infer admission prices from promotional descriptions; for
example, the API returned free=false and an absent price on several shows.

Server-only `ONE_TICKET_ENABLED=true` is disabled by default; independent of the LML
switch. Each warm edge instance shares the Melbourne date range cache across guests,
two pages max per refresh, 15-minute TTL and short failure backoff. If the page cap
is hit the guest sees a partial-list label. No visitor coordinates sent upstream, no
geocoding requests. Keep the radius/time, cancellation, dedupe and source-credit
checks. No scraping or paid APIs.

Before enabling, confirm feed terms, the accuracy/freshness of the live source and
an approved test environment. More venues require reviewed address mappings, not
fuzzy geocoding. The limited pilot is not a comprehensive directory. Do not merge or
deploy it merely to make a preview show the feed.
