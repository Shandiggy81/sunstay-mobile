# Public beta readiness and running costs

Checked 26 December 2026 against `main` at `6217106`. The launch foundations and blockers were updated on 2 January 2027.
It updates the status in [`beta-readiness-audit.md`](beta-readiness-audit.md), which keeps the detailed evidence.

## Where the twelve priorities stand

"Shipped" means it is on main with an automated test. None of this replaces a check on a real iPhone.

| Priority | Status |
| --- | --- |
| Demo bookings | Hotels, short stays and properties shipped (#366, #369). Sunny and fireside tables shipped (#389) |
| Weather order can be switched off | Shipped (#383). It only ever reorders; it hides nothing |
| The Espy's hours | Shipped (#359). App, database and the venue's contact page agree. 45 of 1,087 venues have an hours-checked date; the rest have not been checked |
| Extreme heat | Venue cards shipped (#361). Home list and Ask Sunny shipped (#389) |
| Evening slider | Tested: 8pm stays a preview until "Back to now", and an app left open past sunset turns to Night |
| One sun graph, one wind graph | Shipped (#382), rules in `docs/agents/graphs.md` |
| Glowing map pins | Shipped (#382). They glow for all guests only once venues can publish (see blockers) |
| Red heavy rain and a legend | Shipped (#382, #385) |
| Partner live preview | Shipped (#372), on the partner's own phone only |
| Stay dates | Real stays shipped (#343). The demo now opens on today (#389) |
| Analytics and feedback | "Something wrong?" on the venue card opens an email. Analytics isn't built; recommendation below |
| Running costs | Below |

## Launch foundations, 2 January 2027

Built together on one branch, with tests. They go live when it is merged.

| Area | What changed |
| --- | --- |
| Pages | Privacy, terms with the data credits, and a real "page not found". Unknown addresses used to open the home page |
| Security | Every page is sent with a content security policy and the other standard headers |
| Releases | A tab left open across a release reloads itself, and a dropped download is tried again |
| Credits | Mapbox, OpenStreetMap, Xweather and Open-Meteo are shown and linked where their licences ask |
| Ask Sunny | Knows the time in Melbourne, and says it is AI and for people 18 and over |
| Venue photos | None are loaded from other websites; those venues show SunStay's own art |
| Error reports | No IP address, referring site or typed search |
| Home screen | Proper iPhone and Android icons, and the name SunStay |
| Short phones | With Safari's bars showing, a tapped pin, the map's buttons and its credits stay in view. They used to be cut off |
| Phone on its side | The header takes less room, the list shows a whole venue, and After Dark scrolls to its events. Before, no event could be reached |
| Sun report | A shared report stays on screen while fresh details load. It used to blank for about two seconds |
| Search engines | A sitemap. Each venue doesn't have its own page yet, so Google lists one page for all of them |
| Paid weather | Both server functions use the paid Open-Meteo service once its key is saved |

## What is real, and what is a demonstration

- **Real:** 1,078 venues (2 January 2027), the map, sun and shade from building models, forecast, wind, UV, air quality, rain radar,
  search, filters, After Dark events, Ask Sunny.
- **Demonstration, labelled as such:** every booking, the example properties, and all partner updates
  (heaters lit, sunshine now, areas, menus). Partner updates never leave the phone they were made on.
- **Does not exist:** guest accounts, payments, table or room availability, push notifications.

## Launch blockers

1. **Weather licence.** Open-Meteo's free service is non-commercial. Move to a paid plan first, then save its key in
   Supabase as the secret `OPEN_METEO_API_KEY`.
2. **Rain and wind maps.** The free Xweather plan covers about 100 five-minute looks a month and isn't for commercial use. Its
   [pay-as-you-go plan](https://www.xweather.com/pricing/weather-api-pay-as-you-go) is for the US and Canada only, so get a quote.
3. **Venue facts are thin.** Of 1,087 live venues, 7 are tagged Shaded and 2 covered or indoor seating. 12 record
   a fireplace and 27 heated outdoor seating, counting both tags and the `heating` field the app also reads. None records
   air con. "Shade first" and "Cosy first" can only be as good as that. For the launch venues, confirm shade,
   cover, fireplace, heaters, air con and opening hours with each venue.
4. **Partners cannot publish.** Sign-in and a server-side write path are proposed in #314 and
   `docs/proposals/venue-area-reports.sql`, not live. Without them no guest sees "fireplace lit".
5. **Real iPhone pass.** Map recovery, sheet drag, safe areas, VoiceOver.
6. **Dashboard checks** listed in `docs/agents/known-risks.md`: Mapbox URL restriction, rotation of old keys.
7. **Ask Sunny's terms.** Google's Gemini terms rule out apps likely to be used by under-18s, and an unpaid key lets Google
   use what people type. Confirm the key is on a billed project, and get advice on the age rule.
8. **Backups.** Supabase's free plan has none. Move to Pro, or export the database on a schedule.
9. **Name and address.** Choose the public domain, and put the legal business name on the privacy and terms pages.

Known limits to say out loud in the beta: sun is modelled, not measured; local wind is an estimate; the forecast covers
today and tomorrow. New Year's Day hours at The Espy follow its normal week and have not been checked.

## Running costs

Costs follow visits, not venues. The visit numbers are **assumptions** (300 a month per venue), to be replaced by real
ones. US dollars a month. Nothing was purchased or changed.

| | 10 venues, 3,000 visits | 50 venues, 15,000 visits | 100 venues, 30,000 visits |
| --- | --- | --- | --- |
| Open-Meteo, 1M calls | 29 | 29 | 29 |
| Supabase Pro | 25 | 25 | 25 |
| Netlify Pro, 3,000 credits | 20 | 20 | 20 |
| Mapbox, 50,000 free map loads | 0 | 0 | 0 |
| Gemini for Ask Sunny, at most | 25 | 25 | 25 |
| **Without the rain and wind maps** | **about 100** | **about 100** | **about 100** |
| Xweather Flex, 1M accesses | about 300 | about 300 | about 300 |
| **Everything** | **about 400** | **about 400** | **about 400** |
| Per venue | about 40 | about 8 | about 4 |

How it was worked out:

- **Open-Meteo.** The 20-minute job reads 10 map cells for all 1,087 venues: 10 × 72 × 30 = 21,600 locations a month,
  whatever the traffic. A visit that opens two cards makes up to 5 reads, before the shared 10-minute cache. That is
  172,000 at 30,000 visits. Open-Meteo can count a request with many variables as several calls, so check usage early.
- **Netlify.** At about 2 MB a visit and 20 credits a GB, 30,000 visits use 1,200 credits. Each production deploy uses 15,
  so 50 merges a month cost 750: batching merges saves more than trimming images.
- **Gemini.** The app's own cap is 500 asks a day. 15,000 a month at an assumed 3,000 tokens in and 300 out is about $25.
- **Xweather.** 150 accesses per five minutes. If one visit in ten opens a layer, that is 45,000, 225,000 and 450,000.
  This is the one cost worth a decision: it is three quarters of the bill.

**Confidence.** Netlify and Supabase prices came from 2026 pages. Open-Meteo's $29 is its 2024 announcement. Xweather shows
its price only at sign-up, and $300 is a third-party listing. Gemini's rates ($0.30 in, $2.50 out per million tokens) are also
third-party. Get those three confirmed before quoting a venue. Excludes GST, domains, email, support time and payment fees.

Sources: [Open-Meteo terms](https://open-meteo.com/en/terms) and [price announcement](https://openmeteo.substack.com/p/api-subscriptions-for-commercial),
[Supabase](https://supabase.com/pricing), [Netlify tiers](https://www.netlify.com/changelog/2026-07-14-pro-plan-credit-tiers/) and
[credits](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/),
[Mapbox](https://www.mapbox.com/pricing/), [Xweather Flex](https://www.xweather.com/pricing-pages/pricing-api-flex) and
[third-party price](https://www.trustradius.com/products/xweather-api/pricing),
[Gemini rates](https://www.getmaxim.ai/bifrost/llm-cost-calculator/model/gemini-3.5-flash-lite).

## Analytics and feedback: recommendation

There is no product analytics today; Sentry only reports faults. Start with a small first-party counter in Supabase:
one row per event name per day, with no cookies, user ID, search text or location. Enough to answer the beta's questions:

`venue_opened`, `sun_time_moved`, `stay_compared`, `property_compared`, `demo_booking_confirmed`, `directions_tapped`

It cannot measure retention, because that needs an identifier and so a consent decision. It needs approval for a
production table. Feedback now comes by email, from "Something wrong?" on each venue card.
