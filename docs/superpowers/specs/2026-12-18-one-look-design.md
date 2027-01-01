# One look across SunStay: design

20 Dec 2026 · approved by Shannon the same day ("Start building") · pictures of every pick are in [`2026-12-18-one-look/`](2026-12-18-one-look/)

## Why

Shannon, 18 Dec 2026: "Make everything consistent, make everything look the same, use the same styles, make sure the
venue cards look amazing [...] owner or venue manager of this app cards are amazing [...] nightlife style tab looks a
bit better [...] update everything about what's live weather." And: "Everything else needs to stay the same as I like
it." Shown pictures of three ways to do each area, they answered **"B for everything"**.

My reading of why, to correct if it's wrong: someone choosing where to sit, or a manager about to set up tables, should
get the answer on the first screen, and every screen should feel like one app.

**It fails if** a small phone's first screen shows a picture and no answer, a card loses something Shannon already
approved, or two screens still show "this one is on" in different ways.

## Approaches

| Area | A | **B, picked** | C |
|---|---|---|---|
| Venue card | Tidied, same order and length | **Picture first.** The answer sooner, about a fifth shorter | Tabs: shortest, but most of it is a tap away |
| Manager cards | Tidied rows | **Service board.** The day's answer, then the jobs | Six-hour timeline: more to read |
| After Dark | Tidied, dark header | **Night scene.** The next show up top | Grouped by hour: good for planning, slower at a glance |
| Live weather | Same drop-down, clearer | **Sheet from the bottom.** Adds the next six hours | Always in the header: takes a strip off the map |

The shared styles in part 1 belong to every pick, so they go in first.

## What changes that Shannon approved before

| Approved | What B does to it |
|---|---|
| Wind section: the hour chips, and the shelter scale always showing | The chips go, because the slider already picks an hour. The scale sits behind one row that opens |
| After Dark's plain list | A night strip and an "Up next" card go on top of it |
| Manager preview: black tabs and a gold Edit button | Both become the cream switch |
| Hotel cards: words under the building picture | The same words become the headline, so they're said once |

The rest stays: the sun's path, wind graph, sun moments, "Through the year", room sun, list rows, badges, mascots, Filters,
the Sunny chat, and the Rain and Wind switches.

## 1. One look everywhere

| Part | Look |
|---|---|
| Choice chip | 44 px pill, 14 px semi-bold, white with one warm edge. On: soft gold, gold edge, gold-brown words |
| Switch or tabs | Cream track, white pill on the chosen one. After Dark keeps its gold pill |
| Main button | Black pill |
| Second button | White pill with the warm edge |
| Small action | Gold-brown words, still 44 px to tap |
| Tile | One cream, no outline |
| Between rows / sections | One thin warm line / one cream band |

- Changes: the home switch on computers, the time menu, the chips on home, the list and Stays, the manager tabs, and the
  square buttons in Filters, Sunny chat and "Visit property website".
- "After Dark" fits inside its switch on phones. Stays' choices take one row less.
- "Cosy" everywhere a person reads it. Typing "cozy" in search still works.
- The hotel sun report gets these styles and nothing else.
- Same order, words and places as now.

"On a computer" below always means 1024 px and wider, where the app already puts the list beside the map.

## 2. Venue card

```
┌─────────────────────────────┐
│ (x)                 (↑) (♡) │  the sun's path over the venue,
│       ☀ ╱╲   guitar         │  edge to edge behind the buttons
│ 6:08am ╱  ╲          8:35pm │
├─────────────────────────────┤
│ The Corner Hotel       (48) │  the ring says "Sun score"
│ Live Music Pub · Richmond   │
│ Sunny, a bit breezy         │
│ [Now] In the sun until 8:35 │
│ ──────────────●───────      │
│ ▒ Best time to sit outside ▒│  gold strip
│ ▒ Now – 8pm                ▒│
│ Wind  ·  Feels like  ·  Rain│
│ ... wind, sun moments, hours, good to know
└─────────────────────────────┘
```

1. **First screen.** Picture, name, score, verdict, until when. On a short phone the picture shrinks so the verdict still
   shows above the buttons (checked at 375×553 and 320×568).
2. **Gold strip.** The "best today" answer the wind section works out now, moved up and said once. It keeps to opening
   hours where the app has checked them (today, the Espy). It's about the rest of today, so it doesn't move with the
   slider. With no good stretch left it turns cream and says why. After sunset, or with no wind forecast, it goes.
3. **Wind.** Number, graph, slider and key stay. "How sheltered is this spot?" is one row that opens to the two speeds,
   the scale and where the estimate comes from.
4. **Rain and night.** Rain: cloud on the path, Rain badge, the blue-grey rain row. Night: dark scene, moon, Night badge.
5. **Hotels and short stays.** The building from above fills the top, then "Sun on the north side / Until 7:25pm today",
   the slider, the sides, and the rest as now. No score. The headline follows the slider and puts the time first
   ("3pm: sun on the west side"). With another stay date picked, the picture, headline and sides all show that date.
6. **No sun path** for a venue means its picture on the plain backdrop. Never an invented path.
7. Sun moments, "Through the year", hour by hour, good to know and the bottom buttons keep their content and order.

**On a computer** the card is a 452 px panel between the list and the map. Both stay usable: pick another venue and the
panel changes. Escape or the cross closes it. Under 1200 px wide it covers the list instead, so the map keeps its room.
Shannon approved the picture on 1 January 2027 ([computer-card.webp](2026-12-18-one-look/computer-card.webp)).

### Refreshed 24 December 2026: approved the same day ("Build it")

Built on `claude/venue-card-picture-first`. While it was being built, #393 replaced the wind bars, the hour chips and the
shelter's bars with words. The card keeps those: the shelter row opens to one sentence, not bars, and each sun moment gives
one short answer. Stays and the partner preview keep the new "Good times" block.

The card changed after the picture above was picked: the sun score went (#368), and the sun, best-time and tonight answers
moved to the top (#382). Where this part and the list above differ, this part wins. Pictures:
`2026-12-18-one-look/card-refresh-first-screen.webp` and `card-refresh-further-down.webp`.

**Order, pubs and cafés:** picture behind the buttons · name · headline · "Now" and the sun line · slider · best weather
outside · tonight · hours · wind, feels like and rain for the chosen hour · warmth and shelter, specials · wind · sun
moments · the rest as now.

1. **Slider under the headline**, so the sun moves in the picture above it. Gold for direct sun, hatched where cloud or rain
   hides it, blue-grey after dark.
2. **Said once.** The "Sun now" box goes, because the sun line says it. "Best weather outside" takes the full width. The
   small picture beside the name goes. A sun line that only repeats the headline says the next useful thing instead.
3. **Sun graph.** It moves down to Sun moments with its sentence. The daylight and direct-sun totals beside it go, because
   that section already gives both.
4. **Wind.** "Good times to sit outside" and its hour chips go: the best time is at the top and the slider picks the hour.
   Shelter becomes one row that opens to the bars, the note and where the estimate comes from.
5. **Hotels and short stays.** The building fills the top, its words become the headline ("Sun on the east and north
   sides"), then the slider, tonight and the sides.
6. **Fit.** The picture is about two fifths of the card's height, so the headline and slider show before scrolling down to
   320×568. The sun and moon never touch the buttons, at any hour. "Back to now" shows beside the sun line once another
   hour is picked.

The pub's card in the pictures goes from 4,844 to 4,132 px. The computer panel is still step 3.

## 3. Manager cards

Still no sign-in, still saved on this device, still three tabs.
Shannon approved the picture on 1 January 2027 ([manager-cards.webp](2026-12-18-one-look/manager-cards.webp)).

1. **Top.** The venue's own scene with an "Open now · until late" tag. Hotels get the building from above.
   The tag uses the hours the board uses today: hours from an unconfirmed listing keep their "not yet confirmed" note, and
   with no hours set there's no tag and the board still asks for them.
2. **Today, pubs and cafés.** Date, the service headline, three facts, "Best time to seat people outside" (the guest
   card's stretch, kept inside the venue's hours today), What's on, then "Before service" with a "0 of 3 done" bar.
   The facts: the outdoor area ("Beer garden, sun to 8:35pm"), feels like, gusts. A venue with no outdoor area gets the
   chance of rain as its first fact and no seating strip.
3. **Today, hotels.** "North rooms have the sun / Until 7:25pm", three facts (sunniest side, feels like, wind), each
   side's sun through the day, then "Before you host". Short stays use the same board with their "Your home" words.
4. **Sun** keeps matching the guest card, so it takes that card's new order. **Listing** gets the shared styles only.

## 4. After Dark

1. The header and search turn dark while After Dark is showing.
2. "Tonight", then a moon-and-city strip with the forecast line the list has now, and the sunset time.
3. **Up next:** the first show still to start, with a gold Tickets button. "Starts in 14 min" inside the last hour,
   otherwise its time.
4. **Later tonight:** the rest, with the time on its own line of words, so "6:30pm" stops touching its icon.
5. Walk times, 18+, price, heaters nearby, "bring a jacket", and the loading, empty and error messages all stay.
6. On a computer the same panel gets the strip and the Up next card. It stays in the left column.

## 5. Live weather

1. Tapping the weather opens "Melbourne right now" from the bottom, like the other sheets: temperature, feels like, the
   next six hours, wind, rain, UV, sunrise and sunset. On a computer it drops down where it does now.
2. **Wind is numbers only** ("22 km/h from the south, gusts 54"). The wording for gusty days belongs to another chat.
3. A fact the forecast doesn't have is left out, not shown as zero.
4. **One way to say how old it is:** "updated 2 min ago", here, on the venue card and on the manager board. It replaces
   "Forecast · just now" and the live and forecast badges. "Modelled", "Estimated" and "Demo" stay: they say where a
   number comes from, not how old it is.

## My calls, approved with the rest

1. **The weather refreshes itself.** Today it loads once, so an app left open since morning still shows the morning. I'd
   load it again every 30 minutes while the app is on screen, and on coming back to it after that long. If that fails,
   the old reading stays and says its age.
2. **Hotels in the ordinary list** show their sunny side and no score, like their card. They keep their place in the
   order. Today the Pullman's row says "Sunny until 8:41pm" beside a 0.
3. **Tapping the shelter row** opens the old details, so nothing is lost.

## Not included

Gusty-day wind words. Rain and Wind layers. How the sun or the score is worked out. Map recovery. Supabase and Netlify
settings. Venue photos. Sign-in. The ideas from the options page: a Saved list, explaining the score, fewer chips, a
wider After Dark on computers, other nights.

## Left to the builder

- Where this page doesn't say, follow the pictures. Their numbers and venue names are from 18 Dec, only examples.
- Reuse what exists: `.ss-chip` and `.ss-action--*` in `src/styles/primitives.css`, `ClayScene`, `BuildingSunPlan`,
  `goodTimes()` with its `visitHours`, `partnerServiceHours()`, `eveningForecast()`, the 390 px side panels. No new
  dependency and no new `backdrop-filter`.
- Text stays at 22/17/14/13/12 px, touch targets at 44 px, gold for sun and sky blue for wind.
- The slider keeps its rule: no time picked means now and follows the clock, a picked time stays put until "Back to now".
- On a computer the panel isn't a pop-up: keyboard focus isn't trapped, and the map centres the venue in the part that shows.
- The 30-minute refresh matches how long the app already keeps a forecast, so it adds at most two requests an hour.
- Browser tests that describe the old layout change in the same pull request as the layout.

## Order of work

The fixes went first and are live since 20 Dec
([PR 358](https://github.com/Shandiggy81/sunstay-mobile/pull/358)): Night after summer sunsets, one sun time on hotel
cards, and a "Now" that follows the clock. Then one pull request each, for Shannon to merge, with the live site checked
after every one:

1. Shared styles
2. Venue card on phones
3. Venue card beside the map on computers
4. Manager cards
5. After Dark
6. Live weather, with the refresh

Each is checked on its preview at 390×844, 375×553, 320×568 and 1280×800 with replayed weather: no page errors, no
accessibility violations, 44 px targets. Only an iPhone can show sheet dragging and the safe areas.
