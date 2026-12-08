# Clay scene look for sun and wind on the venue card

8 Dec 2026 · for Shannon's approval

Boards, on the canvas row "Sun and wind look" (version 1796694700-d428):
- [ClayTop](https://claude.ai/artifact/9W8DbsnL2Bbu35EMah9QxV#artboard-ClayTop): the top of the card
- [ClaySides](https://claude.ai/artifact/9W8DbsnL2Bbu35EMah9QxV#artboard-ClaySides): the sides of a hotel
- [WindLook](https://claude.ai/artifact/9W8DbsnL2Bbu35EMah9QxV#artboard-WindLook): wind, good times and shelter
- [LookNow](https://claude.ai/artifact/9W8DbsnL2Bbu35EMah9QxV#artboard-LookNow) and
  [LookRefs](https://claude.ai/artifact/9W8DbsnL2Bbu35EMah9QxV#artboard-LookRefs): the live card today and the
  Mobbin references

## Why

Shannon, 8 Dec 2026:
- the wind graphs are terrible;
- "sun by side of the building" and "each side of the building" are worse, and don't match the rest of the app;
- the top of the venue card ("Sun until") shows nothing like a graph, or the sun shining on an outdoor space or
  a building;
- "how windy this spot gets" and "good times to sit outside" look visually unappealing.

She asked for Mobbin to guide the look, then picked option A, the clay scene: the card draws the place itself
(a clay courtyard, or a hotel seen from above) with the sun moving over it as you drag the time.

PRODUCT.md puts punters first: someone deciding where to sit in the sun. The picture should answer "will I be
in the sun there, and when?" before any words are read.

## Goals

1. Every non-stay card opens on a clay scene of its spot under today's sun path. The gold stretch is when the
   sun reaches the spot. Dragging the time moves the sun, and the scene shows sun, part sun, shade, rain or
   night for that hour.
2. Stay cards and the sun report show the building from above: the sun on a ring, lit walls glowing gold, a
   cast shadow, and one card per side.
3. Wind is told once per card: one chart, one good-times block and one shelter block.
4. All of it is built from the app's own parts (clay icons, cream tiles, Plus Jakarta Sans, the dark time
   pill), so it looks like the rest of SunStay.
5. Every picture says what the words beside it say: the verdict, the sentence, the tiles and the sun moments.

## Non-goals

- **Data.** No Supabase change, no Edge Function change and no new weather request. The scene and the building
  use data the card already has.
- **Elsewhere in the app.** The score ring, list rows (including the list-row strip, `OutsideMiniStrip`), map
  pins and Sunny.
- **Parts Shannon chose earlier and didn't raise.** In the sun report: "Best side at each time", "Through the
  year" and "Summer and winter". On the stay card: `RoomSunCard`. In the partner preview: the hotel room-type
  and short-stay lanes (`PartnerStay`).
- **The rest of the card.** The sun moments, `CafeSunSection` and the caption under them stay as they are.
- **Animation for its own sake.** The sun moves when the time moves, and only then.

## Anti-goals (a failure even if it works)

- **A picture that disagrees with the words.** Sun in the scene when the verdict says shade or rain, a lit wall
  the side card calls shaded, a best time the hour pills don't mark.
- **Two times for one day.** The scene, the wind chart and the good-times pills move one card time, as #337
  made the hill and the wind graph do. (A stay card showing another date keeps its own time for that date.)
- **Gold on anything but sun.** Wind never borrows gold.
- **A made-up place passed off as mapped.** The buildings in the scene and the building's shape are drawings.
  Only the sun's path, the sun times and the sides' bearings are this venue's.
- **A longer first screen.** At 390×844 the venue's name, the verdict and the scene show without scrolling.
- **Losing what the card shows today.** Gusts, wind direction, the shelter source and its "illustrative"
  note, the tunnel warning, the clear-sky labels and the forecast sentence all stay.

## Constraints

- **Look.** Amber and slate, with the clay icons, cream tiles (#fbf6ec) and Plus Jakarta Sans. Small text is
  #475569 on cream (#64748b only on white). No text under 12px.
- **Access.**
  - 44×44 touch targets.
  - axe 4.14 at 0 violations, including Label in Name (see AGENTS.md).
  - Every picture has a text alternative that says what the verdict says.
  - Every time control has a value text, such as "2pm, in the sun until 7:26pm".
- **Motion.** Nothing moves except in answer to the time control. Under reduced motion, no transitions at all.
- **Widths.** 390×844, 320 and desktop. The scene and the building scale with the card's width.
- **Honest data.** Estimates read as estimates, as today: "Clear-sky estimate …", and illustrative shelter
  profiles are paled and labelled.
- **Stack.** SVG drawn in React, plus the clay WebP art. No new dependency: no canvas, Lottie or 3D. Styles are
  `ss-` BEM classes in `src/index.css`; search that file, never read it whole.
- **Art.** The clay WebP files are 256×256. Drawn at about 172px, they upscale on 2× and 3× phones.
- **Process.**
  - Pure logic goes in `src/utils`, with `node --test`.
  - Codex builds the UI from prompts, and Claude reviews.
  - One PR per build step. Each runs `npm test`, `npm run build` and `npm run test:smoke`, then gets a
    deploy-preview check.
  - Shannon merges.
  - The map lifecycle is untouched.

## Approaches

| | What it is | Trade-off |
|---|---|---|
| **A, clay scene (Shannon's pick)** | A clay courtyard under the day's sun path at the top. For stays, the building from above with the sun on a ring. | The most literal answer to "show the sun shining on an outdoor space or building". The most drawing work. |
| **B, arcs** | A big "Until 7:26pm" with the sun on an arc at the top. One small dome arc per side. | Cleaner and cheaper, but abstract: no space or building in sight. |
| **Polish today's hill and lanes** | Restyle what's there. | The least work, but these are the parts Shannon called terrible. |

The wind board (a sky-blue chart, a best time with hour pills, and open-versus-here shelter) goes with either.

## Decided by Shannon

- **8 Dec 2026:** option A, the clay scene, for the top of the card and for the sides.
- **Still standing from earlier:**
  - 2 Dec: "Through the year" stays the hill-shaped area, and `RoomSunCard` stays as it is.
  - 3 Dec: the partner Sun tab shows what guests see ("Hill, same as guests").
  - Graph spec stage 2: three layers of sun (daylight, clear-sky sun here, forecast sun), the "gold sinks"
    look, today's skyline for the building shade, and no Supabase change. Its design is kept outside the repo,
    in the Claude session notes folder `local_f9048574-c9a7-479d-9ba6-91011df26758`, as
    `2026-12-08-hill-three-layers-design.md`.
- **Open:** whether the scene replaces the hill. This design assumes it does; see "Question for Shannon".

## Design

### 1. The top of the card: the clay scene

Board ClayTop. The scene needs the card's day model (`outside`). Stay cards, and any card without one (no
hourly forecast yet), keep today's top: `VenueSunNow`, the sentence and the weather tiles.

On every other card, inside `ss-venue-sun-block`, from the top:

1. **Header**, as today: the icon tile, name, subtitle, and the score ring with its wind word.
2. **Verdict**, as today: `OutsideVerdict` ("Right now" or "At 2pm", then the headline).
3. **The scene.** A rounded picture the card's width: 358 × 272 at 390 wide.
   - **Sky** coloured by the hour: peach at dawn, warm cream by day, apricot in the evening, navy with stars at
     night.
   - **Day path.** A dotted arc from sunrise to sunset, its height following the sun's altitude. Summer arcs
     ride high and winter arcs low.
   - **Sun stretch.** The part of the path when sun reaches this spot today, in gold, with its start and end
     times at either end ("12:01pm", "7:26pm").
     - With today's windows (`outdoorDay.windows`), the stretch runs to the minute.
     - With only the year-round curve, it covers the hours lit at least `PART_SUN_FRACTION` (0.4), and the end
       labels are whole hours.
     - With no shade source, the whole daylight path is the stretch, and the existing "not mapped yet"
       sentence stays.
     - A day with two or more windows (Lancemore Crossley St: 9am–2pm and 5–7pm) draws one stretch each.
       Every stretch gets its end labels when they fit; when they'd collide, only the first start and the last
       end are labelled.
   - **Forecast on the stretch (from stage 2).** The approved "gold sinks" look, carried onto a line:
     - under the whole stretch, a pale hatched line for the clear-sky sun the buildings let in;
     - over it, gold covering each hour's `forecastShare` of that hour's length, centred in the hour.

     A sunny hour is solid gold, so a day the card calls sunny is one unbroken gold stretch, as on the board. A
     cloudy hour shows a shorter gold dash with pale either side. A rain hour has no gold.
   - **The sun.** The clay `sun` sits on the path at the chosen hour. The state table below says which sky
     icons join or replace it.
   - **Buildings.** Generic cream clay blocks left and right, with windows, on a ground band. They're never this
     venue's real skyline.
   - **The spot.** A clay icon of about 172px on the ground in the middle:

     | `venueSunCardType(venue)` | Icon |
     |---|---|
     | `rooftop` | `rooftop-terrace` |
     | `beer-garden` | `beer-garden` |
     | `courtyard` | `courtyard-terrace` |
     | `cafe` | `balcony-coffee` |
     | null (no known outdoor space) | the venue's own clay icon (`venueIconName`) |

   - **The hour's state** is the verdict's own state for that hour (`outdoorVerdict`, through the model), so
     the picture can't disagree with the words:

     | State | Sky icons | Light on the spot |
     |---|---|---|
     | `sun` | sun | A soft beam from the sun to the spot, and a gold pool on the ground |
     | `part` (buildings let sun in for part of the hour) | sun | Beam and pool at half strength |
     | `shade` (buildings block it) | sun | A slate shadow under the spot, which is drawn muted |
     | `cloud` (the sky blocks it) | `cloud` in front of the sun | No beam or pool, and no building shadow |
     | `rain` | `rain` | No beam or pool; the spot is drawn muted |
     | `dawn` (before sunrise) | the `night` moon, low | The scene dims; the sky warms at the horizon |
     | `dark` | the `night` moon | The whole scene dims, with stars |
   - **Text alternative.** The scene is `role="img"`, labelled with the hour, its state and today's sun times.
     For example: "The courtyard at 2pm: in the sun until 7:26pm. Sun reaches it from 12:01pm to 7:26pm today."
     When no outdoor space is known, it says "This spot" instead of naming one.
4. **Under the scene:** the dark time pill ("Now" or "2pm"), then a bold title for that hour and one sentence.
   - **The title** follows the hour's state. The times come from today's windows; the rain words follow #328
     ("Raining" only for rain falling now, "Rain likely" for forecast rain):

     | State | Title |
     |---|---|
     | `sun` | In the sun until 7:26pm |
     | `part` | Part sun until 7:26pm |
     | `shade` | In shade · sun from 12:01pm, or "In shade for the rest of the day" when no window is left |
     | `cloud` | Cloudy · sun from 3pm, or "Cloudy" when no sunny hour is left |
     | `rain` | Raining, or Rain likely |
     | `dawn` | Before sunrise · sunrise 5:52am |
     | `dark` | After dark |

     It comes from a new helper, tested so that it never disagrees with `outside.verdict` for the same hour.
   - **The sentence** is today's `outsideSentence`, unchanged.
   - Together they replace `VenueSunNow` ("Sun until …") and the separate `ss-venue-sun-sentence`.
5. **The time control, "Time of day".** Today's `DayChartSlider` behaviour stays: hourly steps over
   `model.range`, setting the app's `todMinutes`, so the map stays in step. Its look follows the board:
   - a track coloured by the day: slate for night, cream for daylight, gold for sun, pale gold for part sun;
   - a 30px thumb inside a 44px-tall control;
   - hour labels under it.
6. **The stage-2 key**, under the time control. It has the rows and rules of the stage-2 design: "Daylight ·
   5:52am – 8:31pm", then "Clear-sky sun" and "Forecast sun" (or "Direct sun") with totals, and the totals
   show only when the shade source is today's skyline.
7. **Tiles.** Wind (with its direction), Feels like and Rain, restyled as the board's cream tiles with clay
   icons. They follow the chosen hour, as today.

**Goes, wherever the scene shows:** the hill (`OutsideHillChart` with its icons and legend), `VenueSunNow` and
the separate sun sentence. (The hill's wind bars go earlier, in build step 1.)

**Stays:** `OutsideVerdict`, the tiles' data, and everything below them on the card today: the sun moments,
the café section and the caption.

### 2. Stay card and sun report: the building from above

Board ClaySides. It replaces the lanes: `SunCompass` on the stay card, and `SunSideLane` with `SunLaneTicks` in
the report's "Each side of the building".

**The plan view**, about 358 × 300 at 390 wide:
- **The building**: a cream clay block seen from above, turned so each wall faces its side's bearing
  (`sunCompassView().buildingRotation`).
- **The ring**: a thin ring around it for today's sun path, from the sunrise bearing to the sunset bearing
  (through the north, in Melbourne), with an N mark.
- **The sun**: the clay sun on the ring at the chosen time's bearing. It comes from SunCalc, as `sunCompassView`
  already does for now.
- **The shadow**: a soft shadow cast away from the sun, longer when the sun is low.
- **Lit walls**: walls in direct sun glow gold (#f59e0b). Each wall carries a side pill, gold when lit and white
  otherwise.
- **Under a sky that blocks the sun**: lit walls turn pale gold and the words say "clear-sky", as the existing
  `display` value does today.
- **Text alternative**: the plan is `role="img"`, labelled with the time, where the sun is and the title. For
  example: "The hotel from above at 2pm, with the sun to the north-west. Sun on the north and west sides."

**Under the plan:**
- **Words.** The time pill, a title and a sentence, such as "Sun on the north side" and "North until 7:25pm.
  Nearby buildings shade the east side." The night and no-sun wording follows the board.
- **Time control, "Time of day".** Hourly steps, like the scene's.
  - On the stay card, while the stay's date is today, it sets the card time (the app's `todMinutes`) over the
    day model's range, as the scene's control does on venue cards.
  - On another date, it keeps its own time for that date's daylight hours, starting at the current clock hour.
  - In the report, it belongs to the report.
- **Side cards**, two to a row. Each card shows:
  - the side's name, and "Most sun" on the sunniest;
  - the day's hours of sun, in big type;
  - the window, such as "11:05am – 7:25pm", or "No direct sun";
  - a badge for the chosen time: "Sun now", "Sun from 9:41am", "Sun ended 1:37pm" or "Shade all day".

  Lit cards get a gold border and a gold badge.
- **Wind line**: `sidesWindLine` as today, with the clay windsock, under the cards.
- **Caption**: "Clear-sky estimate at level N, from the sun's path and the buildings around it."

**In the report**:
- Each side stays a full-width row that opens into "Through the year" and "Summer and winter".
- The row is styled like a side card: name, hours, window and badge. Its lane goes.
- The plan view and its time control sit under the section heading.
- When printed, the plan shows the chosen time and the control is hidden.

### 3. Wind: one section

Board WindLook. One section, "Wind here today", on every card, where wind sits on that card today:
- on non-stay cards, in the main block under the tiles, where the shelter and good-times blocks are now;
- on stay cards, in "More weather detail", where the Wind & comfort chart is now.

It reads the card's day model (`dayModel` in `VenueCard`; `outside` is null on stay cards) and the day's wind
(`dayWind`: rows, factor and exposure).

It replaces:
- the wind bars under the hill;
- the Wind & comfort panel's "Today's wind" chart, with its "Wind hour" slider and readout;
- the panel's second "How windy this spot gets" block (`showFactor`);
- "Best for wind and temperature" (`getOptimalBookingTime`).

Its contents, from the top:

1. **Heading and sentence.** "Wind here today", then one line, such as "Light wind here now. It picks up from
   1pm, with gusts near 30 km/h." The strong-wind advice the Wind & comfort verdict shows today is added to
   the line when it applies.
2. **Readout** for the chosen hour:
   - the speed here, in big type, with "km/h";
   - the gusts;
   - an arrow showing where the wind blows, with its compass letters ("from the south").
3. **Chart.** One column per hour across the card's range:
   - a sky-blue bar for the wind here (#0284c7);
   - a pale ghost up to the gust height (#bae6fd);
   - a small direction arrow over each column;
   - on venue cards, a thin strip under the hours that have sun on the spot, drawn like the scene's stretch
     (pale hatched, with gold for the forecast's share);
   - a mark on the chosen hour.

   Hours with no wind forecast stay gaps, as #338 made them. Tapping or dragging across the chart sets the card
   time. It's one labelled control ("Wind hour", 44px tall, keyboard operable), as in #337.
4. **Legend**: Wind here, Gusts and Sun.
5. **Good times to sit outside.**
   - **The best card** names the time and why, such as "Best today: 2pm – 5pm" with "Sun, 15°, light wind".
   - **Hour pills** follow: Now, then each good hour, with `aria-pressed`. Tapping one sets the card time.
   - **Where it comes from**: the day model's `slots` alone (from now to the end of the day). A slot is good
     when its hour is in full sun with a comfortable wind (`outdoorVerdict`). The best time is the longest run
     of good slots, the earliest if two runs tie. With no good slot, the card says so and shows only the Now
     pill.
6. **How windy this spot gets.**
   - "In the open 7 km/h → Here 6 km/h".
   - "About 85% of the open-air wind reaches here."
   - A smooth scale from sheltered to exposed, with a dot and its word ("Open to the wind").
   - The source label, the illustrative note and the tunnel warning stay, in small text.

The rest of the Wind & comfort panel (the windsock verdict, the comfort scale and `OutdoorComfortTiles`) stays
in "More weather detail" only where it shows something this section doesn't. Without a day model (no hourly
forecast yet) the section doesn't show, and the panel's current-wind parts stay as they are today.

**Colour.** Wind is sky blue: bars #0284c7, gusts #bae6fd, readout circle #e0f2fe, text #075985. The list rows'
wind chips already use it (`.ss-vlc-chip--breezy`: #075985 on #e0f2fe). Gold stays sun-only.

### 4. Partner preview

The partner Sun tab renders the guest card's parts (`OutsideToday` with `partnerDayModel`), so it shows the
scene too, as Shannon's "same as guests" asks. It shows the parts of the wind section its model supports
(the chart and good times; the shelter block only if it has the wind factor). The partner Today tab keeps its
one sun line in words.

## Edge cases

| Case | What shows |
|---|---|
| No hourly forecast yet | Today's top (`VenueSunNow`, the sentence, the tiles); no scene and no wind section |
| No shade source | The whole daylight path is the stretch; the "not mapped yet" sentence stays |
| Shade all day (an empty window list) | The dotted path only, no stretch; the title reads "In shade for the rest of the day" |
| Rain all day | The pale hatched stretch with no gold, and the rain icon |
| Night now | The night scene, with the time control at its end as today |
| Two or more windows | One stretch each (see the scene) |
| Stay on another date | The building on that date with its own time; the wind section stays on today |
| Hotel with two sides | A box with walls only those two sides can light; the other walls stay plain |
| No outdoor space known | The venue's own clay icon, and "This spot" in the text alternative |
| 320 wide | The scene and plan scale down; end labels follow the collision rule; the tiles stay three across |

## Build order

One PR for each step, in this order. Each step goes:
1. logic in `src/utils`, with tests;
2. a Codex prompt;
3. review;
4. the PR;
5. a deploy-preview check;
6. Shannon merges.

| Step | What | Notes |
|---|---|---|
| 1 | The wind section | Needs nothing else. The hill loses its wind bars here, so the card never shows two wind charts. |
| 2 | Stage-2 logic | `forecastShare`, `forecastSunMinutes` and windows-first `shadeByHour`, from the stage-2 design, without its hill drawing. Branch `claude/hill-three-layers` has no commits yet. Start it after step 1 merges: both touch `VenueCard.jsx`. |
| 3 | The scene at the top | Replaces the hill and draws stage 2's layers. |
| 4 | The building from above | On the stay card and in the report. |
| 5 | Clean-up | Remove parts and CSS that nothing uses any more (`OutsideHillChart`, `SunCompass`, `WindDayChart`). `SunSideLane` stays for `PartnerStay`. Check the partner Sun tab. |

After that, stage 2's follow-up, "today's skyline everywhere" (an Edge Function change, Fable 5.2), with
Shannon's OK.

## Testing

**Unit tests** (`node --test`, one helper file per step):
- **Scene:**
  - the sun's place on the path at sunrise, noon and sunset;
  - the stretch from windows, from the curve and from no source;
  - for every hour of three fixture days (clear, cloudy, rain), the hour's state (sun, part sun, shade, rain,
    night) matches `outside.verdict`;
  - the titles and the text alternative.
- **Building:**
  - a wall is lit only inside its side's window;
  - the shadow falls opposite the sun;
  - the ring's ends sit at the sunrise and sunset bearings;
  - badges before, inside and after a window, and "Shade all day";
  - titles for one lit side, two, and none;
  - the wording under a sky that blocks the sun.
- **Wind:**
  - bars and gust ghosts scaled to the day's highest gust;
  - arrows follow the direction;
  - missing hours stay gaps;
  - the best time from slots: a tie, no good hour, and all hours good;
  - the shelter dot from the factor's share;
  - the illustrative flag.

**Browser:**
- **e2e.** Move `outside-today.spec.js`, `sun-report.spec.js` and `venue-sun-consistency.spec.js` to the new
  parts. Add Label in Name checks for the time controls, the pills and the chart control.
- **Deploy preview.**
  - Sizes: 390×844, 320 and desktop.
  - Venues: Industry Beans (dv-14), Corner Hotel (dv-18), Lancemore Crossley St (dv-17), The Espy, and Pullman's
    stay card and report.
  - Times: morning shade, sun, part sun, rain (through the preview weather mock) and night.
  - Before and after screenshots, and axe 4.14.1 at 0.
- **iPhone (needs Shannon's phone, can't be automated):** how dragging the time feels, how sharp the art looks
  at 3×, and reduced motion.

## Left to the builder

- Helper, component and class names, and how props reach the parts.
- The scene's geometry at widths other than 390, the sky colours and the building shapes. The board's values
  are a starting point.
- The spot icon's size, if the 256px art looks soft at 3×: shrink it to about 128px, or ask for 512px art.
- How to draw a building whose sides don't fit a box, so long as each lit wall faces its side's bearing and no
  wall carries a side the building doesn't have.
- Which Wind & comfort parts stay in "More weather detail" (drop only the repeats).
- The chart's control: a range input or buttons, so long as it's one labelled, keyboard-operable control.
- Rounding: one path, so the pictures and the words print the same times.

## Calls I made (please check)

1. **One wind section** on every card replaces four wind parts. It sits where wind sits today: the main block on
   venue cards, "More weather detail" on stay cards. Wind & comfort keeps only what isn't repeated.
2. **Sky blue for wind.** It's already the list chips' wind colour. Blue appears only for wind, so the app
   stays amber and slate everywhere else, and gold stays sun-only.
3. **The best time comes from the good-times slots** (full sun and a comfortable wind), so the best card and
   the pills always agree. "Best for wind and temperature" goes: it ranked wind and warmth but ignored sun.
4. **The spot** is the venue type's clay space, or the venue's own clay icon when no outdoor space is known. The
   buildings are generic.
5. **The third tile stays Rain.** The board showed Sunset, which the caption already gives.
6. **The time control keeps today's hourly steps and range**, so the map's time stays in step. The board moved
   in 15-minute steps.
7. **Stage-2 logic lands before the scene**, and the scene draws its layers. Stage 2's hill drawing is
   dropped. Its "gold sinks" becomes gold covering each hour's forecast share of the sun stretch, over a pale
   hatched line.
8. **The report keeps full-width side rows**, because they open into the year chart. They're styled like the
   side cards, and the lanes go.
9. **The building follows the card time** when the stay is today, and keeps its own time on another date.
10. **The partner Sun tab follows the guest card.** The partner's hotel room and short-stay lanes stay.

## Question for Shannon

Should the clay scene replace the "Today outside" hill?
- **Yes (recommended):** one picture and one time control. The hill's layers move into the scene: the dotted
  path is daylight, the gold stretch is the sun on the spot, and the sky icons show the forecast.
- **No:** the scene sits on top and the hill stays under it as the detailed graph. The card gets longer, with
  two pictures of the same day.

The 7 Dec graph spec said "keep the approved hill exactly", so it's her call.
