# Wind map: short design

16 Dec 2026 · approved by Shannon the same day ("Build it") · plan: `docs/superpowers/plans/2026-12-16-wind-map.md`

## Why

Shannon, 16 Dec 2026: "what about my rain radar [...] also need a seperate wind map". Shown two options as
pictures of the live app, they picked **moving wind**.

My reading of why, to correct if it's wrong: someone choosing where to sit outside wants to see at a glance which
way the wind is blowing and how strong it is, the way the radar shows rain.

## What people see

```
┌───────────────────────────────┐
│ SunStay    22°  Clear sky     │
│            Light breeze 9 km/h│
│            [ Rain ] [ Wind ]  │  Wind is on
│ Find a sunny spot...          │
│                               │
│   ╱   ╱    ╱     ╱    ╱       │  long blue streaks drift across
│     ╱    ╱   (1082)  ╱   ╱    │  the city the way the wind blows
│                               │
│ ╭──────────────────────╮      │
│ │ ↗ Light breeze now   │ Ask  │  a small key
│ │ 9 km/h from the south│ Sunny│
│ ╰──────────────────────╯      │
└───────────────────────────────┘
```

## Approaches

| | A. Moving wind | B. Wind at each venue |
|---|---|---|
| Shows | Streaks moving with the wind across the city | One dot per venue: sheltered, breezy or exposed |
| Good at | Direction and strength at a glance | Comparing two venues |
| Costs | Uses the Xweather allowance, and redraws the map all the time it's on | No Xweather use |
| Weak at | Says nothing about one street or courtyard | At the opening zoom 1,082 of 1,087 venues share one circle, so there's nothing to compare |

**Picked: A, by Shannon.** It looks like a wind map straight away. Each venue's card already has a wind section for
the spot itself.

## Design

1. **Two switches in the header.** "Rain radar" becomes **Rain** and **Wind**, side by side, 44 px tall. When on,
   both turn the same pale blue, because gold means sun. The map's layers menu gets "Wind map" under "Rain radar".
   The two places share one setting, so they always agree. Both start off. The extra row pushed the top of that menu
   behind the header on a 13 mini, so on short phones it opens lower, and where it still doesn't fit it scrolls.
   Left open there, it hides while a venue card is open. The layers button's name says how many are on, as its badge does.
2. **One at a time.** Turning Wind on turns Rain off, and the other way round.
3. **Streaks.** Long, thin and sparse, with fading tails. Short dashes looked like rain. They use the wind blues
   from the venue card, darker where it's stronger, and paler blues on the After Dark map.
4. **Windy days.** Streaks move faster with the wind up to about 20 km/h, then hold that speed and only get darker.
   Any faster and the lines break into dots.
5. **Up close they fade out,** from zoom 11.5 and gone by 13, which is about when the city centre fills the screen.
   The wind data describes the city, not the gap between two buildings.
6. **A small key beside Ask Sunny.**
   - Wind: "Light breeze now", "9 km/h from the south" and an arrow. The words and number are the header's own, so
     the two can't disagree. Zoomed in close, the second line becomes "Zoom out to see it." While the header says
     "Calm" (under 6 km/h) there's no direction or arrow: the header and the streaks use different weather services,
     and on the first evening with the real key one had 3 km/h from the west and the other a drift from the south-east.
   - Rain: a light-to-heavy colour bar and "No colour means no rain." That explains an empty map without claiming
     it's dry, which could be wrong because the radar and the header use different weather sources.
   - If a layer can't load, the key says so. Today the radar just stays blank.
   - It sits to the left of Ask Sunny, or above it at 320 px. The second line is 12 px, because "18 km/h from the
     south-west" doesn't fit beside Ask Sunny on a 390 px phone at 13.
   - Where there isn't room between the header and the sheet, such as an iPhone SE in Safari with a venue card open,
     the key steps aside first, then Ask Sunny, until there is. Today Ask Sunny sits on the search box and Filters
     there and takes their taps. The header's menus open over both. On a phone on its side, both keep to the right of
     the header, and "Search this area" moves to the top so the key doesn't cover it.
   - While the map is paused after a crash there's no key. The map's own message says what happened, and on a 320 px
     phone the key would sit on its "Resume map" button.
7. **Always the wind now.** The time control doesn't change it.
8. **Reduced motion.** Phones set to reduce motion get still arrows instead.
9. **It stops when the map is covered** by the list, a venue card or Filters, and starts again afterwards.
10. **After "Resume map", Wind comes back off.** The app allows one resume per visit, and a second failure locks the
    map. Wind is the only layer that draws non-stop, so leaving it off makes a second failure less likely. Turned on
    again after that, it shows the still arrows: the library can't draw streaks on a second map in the same visit.

## Not included

Wind dots on venues, wind later today, and gusts (both are on the venue card). No change to scores, pins or the list.

## Limits

- **Xweather allowance.** Five minutes with Rain or Wind on uses 150 map accesses. The free plan has 15,000 a month,
  about 100 uses across everyone, and then the maps pause. Fine for testing, not for launch.
- **iPhone.** Not tested on one yet. On a laptop with basic built-in graphics the map ran at 60 frames a second with
  the wind on, and zooming never paused for more than 50 ms, the same as without it. A slower phone still draws every
  streak: the library works out how far behind it is but never uses the answer.

## Left to the builder

- Update `@xweather/mapsgl` from 1.9.4 to 1.11.0 first, then check the radar still works. Its release notes list fixes
  for crashes and memory growth when animated layers are removed. Hide the layer when it's off. Take it out and put it
  back only to bring it up to date or to recover from a failure.
- Reuse the radar's controller. "Resume map" stays manual, with no automatic retries.
- Starting values that looked right: density 32, size 2, speed factor 5, trail fade 0.99. The speed factor times the
  wind should not exceed what 20 km/h gives. See "What the live checks changed" for density and speed.

## What the live checks changed

The look Shannon approved is the same. Checked on the live app with 1.11.0 and the real key, 16 Dec 2026:

- **Density follows the zoom,** between 16 and 32. A fixed 32 covered 4% of the map at one zoom and 19% at another. The
  approved picture was about 5%. Since 23 Dec 2026 it is only ever 16 or 32, because the values between them thinned the
  wind and scattered dark red specks over the map.
- **Speed allows for sharp screens.** The library runs streaks 1.5 times faster on an iPhone than on the screen the
  look was approved on, so the speed is scaled back to match.
- **Layers wait for the map.** The library never starts if the map is still loading when it's created, so a layer
  tapped early stayed blank with no message. The live radar does this today on a slow connection. The app now waits
  for the map first.
- **Wind and rain stay current.** Left alone, a layer keeps the weather from when it was switched on. Rain is brought
  up to date after 10 minutes and wind after 30. The library's own refresh makes the streaks vanish, so the layer is
  taken out and put back instead.
- **Speed follows the wind data on screen** (17 Dec 2026). The header's reading comes from another forecast. That
  night it said 16 km/h while the wind data on screen ran to 29, so the fastest streaks broke into dots. The speed now
  goes by the fastest wind in the data on screen, read when it arrives and whenever the map comes to rest. It holds
  from 18 km/h, as fast as the approved calm look's fastest streaks went. With no data to read, the header's reading
  is used, as before.

## Order of work

1. Library update, with the radar checked on the preview.
2. Claude: small tested functions for which layer is on, the fade, the speed limit and the key's words.
3. Claude connects the layer to the map, because Codex has no weather key and couldn't see it. Codex was going to
   build the switches and the key. Claude had already built a version to test the checks with, and Shannon chose that.
4. Claude checks the preview at 320 and 390 px, by day and After Dark. Shannon checks an iPhone: smooth, not hot, and
   fine after switching apps.
