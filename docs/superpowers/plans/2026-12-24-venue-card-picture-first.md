# Venue Card, Picture First: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A venue's card opens on its own picture, says each answer once, and puts the time slider right under the headline.

**Architecture:** The picture and the buttons over it are one new block (`VenuePicture`) at the top of the card's scroller. The headline, the sun line and the slider are one block (`VenueAnswer`) used by pubs, cafés and stays, fed by pure helpers. What they replace goes; the sun graph and its sentence move into the sun section.

**Tech Stack:** React 19, Vite 7, Tailwind v4 tokens, hand-written `ss-` CSS with container units, `node --test`, Playwright.

**Spec:** [`docs/superpowers/specs/2026-12-18-one-look-design.md`](../specs/2026-12-18-one-look-design.md), section 2, "Refreshed 24 December 2026", and its two pictures.

## Global Constraints

- Order, pubs and cafés: "picture behind the buttons · name · headline · "Now" and the sun line · slider · best weather outside · tonight · hours · wind, feels like and rain for the chosen hour · warmth and shelter, specials · wind · sun moments · the rest as now". Live updates from the venue stay above "best weather outside".
- Slider: "Gold for direct sun, hatched where cloud or rain hides it, blue-grey after dark." Track 8 px: `#f59e0b`, `repeating-linear-gradient(135deg, #fbefd7 0 4px, #bfae94 4px 6px)`, `#94a3c4`. Shade from buildings keeps the plain track, `#e2e8f0`.
- "The picture is about two fifths of the card's height": `min(83cqw, 42cqh)` of the scroller. The white panel overlaps it by 24 px with a 28 px corner.
- "The sun and moon never touch the buttons, at any hour." "The headline and slider show before scrolling down to 320×568."
- "No sun path for a venue means its picture on the plain backdrop. Never an invented path."
- Words approved in the pictures: "No more sun today", "The sun has set", "Sun on the east and north sides", "East until 1:48pm, north until 5:19pm", "How sheltered is this spot?".
- Not touched: the manager's Sun tab, the hotel sun report, "Good times to sit outside" inside a stay's "UV, air quality and wind comfort", the computer layout (step 3), how sun and wind are worked out.
- Text at 22/17/14/13/12 px, targets at least 44 px, no new dependency. CSS files keep CRLF line ends. `src/index.css`, `App.jsx` and `VenueMap.jsx` are never read whole.

## Review Focus

1. **Scrolling.** The buttons used to scroll away just before the header slid in. Under a tall picture that leaves a long stretch with no way to close the card. (Task 3)
2. **Midsummer on a small phone.** The drawing was made for October. In December the sun rides highest, closest to the buttons. (Task 3)
3. **Sliding.** The headline and sun line are above the slider now, so words that wrap push the slider out from under the finger. (Task 4)
4. **Missing facts.** No wind means no headline, so the sun line must keep its full words. No hourly weather means no path and no slider. Unknown later hours must not become "No more sun today". (Tasks 2, 3)
5. **The Espy on Christmas Day** (tomorrow). Its closing time is unknown, and the only words saying so are in the block that goes. (Task 2)

---

### Task 1: The slider's colours

**Files:** Create `src/utils/sunSlider.js`, `src/utils/sunSlider.test.js`, `src/components/SunSlider.jsx`, `src/components/SunSlider.css`.

**Interfaces:**
- `sliderTrack({ start, end }, { stretches, sunrise, sunset, skyAt })` → `[{ from, to, tone: 'sun'|'hidden'|'shade'|'night' }]`, 0–1 along the slider, joined up, no gaps. Hours are local decimals; `skyAt(hour)` → `'sun'|'cloud'|'rain'|'unknown'|'night'`.
- `modelSky(model)` → that `skyAt` for a day model's lanes; an edge hour that is mostly night reads the daylight hour beside it.
- `sideStretches(day)` → a stay's hours with sun on any modelled side, joined up.
- `sliderHours({ start, end })` → `[{ hour, at, label }]`: every third hour, plus the last when it is 2 or more after the last label.
- `<SunSlider range track hours value valueText onHour inputRef />`: `input[type=range]` named "Time of day" on `.ss-outside__slider`, the colours in `--ss-slider-track`, hour labels hidden from screen readers.

- [ ] Write the failing unit tests: gold runs 6:52am to 7:36pm between two night stretches; a rain hour is `hidden` only where the buildings let the sun in; shade between two windows is `shade`; no sun times gives no night; an unknown sky stays `sun` as in the sun graph; two sides that overlap join into one stretch; labels for 6–20 are 6am, 9am, 12pm, 3pm, 6pm, 8pm and for 6–19 stop at 6pm; a one-hour range gives a track and no division by zero.
- [ ] Run `node --test src/utils/sunSlider.test.js`: FAIL (no module). Implement. Run again: PASS.
- [ ] Commit "Colour the time slider by the day's sun".

### Task 2: The words

**Files:** Create `src/utils/venueAnswer.js`, `src/utils/venueAnswer.test.js`. Modify `src/utils/venueGlance.js`, `src/utils/venueGlance.test.js`, `src/utils/clayScene.js`, `src/utils/clayScene.test.js`.

**Interfaces:**
- `sunLine(model, condition)` → string. The condition's own words, the ones on the list row and in the header. Only when they are the bare state under a headline that already says it: "The sun has set" (dark), "Some sun through the cloud until 6pm" when the hour's own sentence says so, otherwise "No more sun today", and the bare words again when a later daylight hour has no forecast. No headline keeps the condition as it is. An hour with no forecast: "The forecast does not cover this hour yet".
- `stayAnswer({ day, plan, now, forecast, sky, dateLabel })` → `{ when, headline, line }` from `buildingSunView` (Task 6). Sky first: a cloudy, rainy or dark hour leads with the sky.
- `sidesHeadline(names)` → "Sun on the east and north sides"; "Sun on the east side"; names that don't end in "side" are listed as they are.
- `bestGlance(times, { hoursChecked, closingUnknown })`: with no best time and an unknown closing time → `{ tone: 'none', value: 'Check today’s hours', note: 'Holiday closing time isn’t confirmed' }`. `sunGlance` goes.
- `plainScene(venue, { night })` → a `ClayScene` scene with the venue's spot, no path, no sun, `label: ''`; at night the night sky and moon.

- [ ] Failing unit tests for each line above, then implement, then `npm test`.
- [ ] Commit "Say the sun line once, and lead a stay with its sides".

### Task 3: The picture behind the buttons

**Files:** Create `src/components/VenuePicture.jsx`, `src/components/VenuePicture.css`, `e2e/venue-card-picture.spec.js`. Modify `ClayScene.jsx/.css` (`cover`), `VenueCardSections.jsx` (`VenueHero` → `VenueToolbar`, `VenueInfoHeader` without the small picture), `VenueCard.jsx`, `VenueCard.css`.

**Interfaces:**
- `<VenuePicture dark picture>{toolbar}</VenuePicture>`: `data-venue-picture`; `picture` inside its own error boundary whose fallback is the plain backdrop.
- `.ss-venue-toolbar` is sticky at the top of the scroller with no height of its own, hidden while the compact header shows. The drag area stays 44 px high under the buttons.
- `compactHeaderAt(picture)` in `VenueCard.jsx`: the picture's height minus 80 px, so the header takes over as the white panel reaches the buttons.

- [ ] Failing browser tests at 390×844: `the picture is behind the buttons and the card starts with it`; `a way to close the card is always on screen` (at every 40 px of scrolling exactly one Close button is visible and reachable); `the matching side is in view when a stay opens from Stays`; `the sun and the moon stay clear of the buttons all year` (every hour of 21 Jun, 19 Oct and 21 Dec at 390×844, 375×553 and 320×568, 4 px or more between circles); `no hourly weather: the venue's picture on a plain backdrop, with no path`.
- [ ] Run them: FAIL. Implement. Run them with `investor-polish`: PASS.
- [ ] Commit "Open a venue's card on its picture".

### Task 4: Pubs and cafés, each answer once

**Files:** Create `src/components/VenueAnswer.jsx/.css`, `src/components/DaySun.jsx`. Modify `VenueCard.jsx`, `VenueGlance.jsx/.css`, `OutsideToday.jsx/.css`, `SunMomentsPanel.jsx`, `CafeSunSection.jsx`. Tests: `venue-card-picture`, `outside-today`, `venue-sun-consistency`, `home-sheet-clause`.

**Interfaces:**
- `<VenueAnswer when spokenWhen headline state line onNow slider />`: h3 `[data-outside-verdict]` with the time for screen readers only, `[data-scene-pill]`, `[data-scene-title]`, "Back to now" only when `onNow` is given. The row is 44 px high with one line, two lines or the button, so sliding doesn't move the slider. "Back to now" sends focus to the slider.
- `<DaySun sun sentence note />`: `[data-day-sun]`, the shared sun graph, its sentence `[data-scene-sentence]` and the shade note. `SunMomentsPanel` and `CafeSunSection` take it as `children`. A venue with no mapped buildings gets a "Today's sun" section holding it.

- [ ] Failing browser tests: `the first screen has the name, headline, sun line and slider` at 390×844, 390×664, 375×553 and 320×568; `each answer is said once`; `sliding doesn't move the slider`; `Back to now returns focus to the slider`; `the sun graph sits with the sun moments` (mapped, unmapped, café).
- [ ] Implement, update the older specs to the new places, run all four specs: PASS.
- [ ] Commit "Say each answer on the card once".

### Task 5: The wind, shorter

**Files:** Modify `src/components/WindToday.jsx/.css`, `VenueCard.jsx`. Tests: `venue-card-picture`, `outside-today`, `label-in-name`, `forecast-accessibility`.

**Interfaces:** `<WindToday brief />` leaves out "Good times to sit outside" and folds the shelter into one 56 px row, a button with `aria-expanded` that opens to the share, the bars, the note and the estimate. Without `brief` nothing changes.

- [ ] Failing browser tests: `the shelter row opens to the bars and where the estimate comes from`; `a stay and the manager keep Good times`. Implement, move the older checks to the strip at the top, run the four specs: PASS.
- [ ] Commit "Shorten the wind on the venue card".

### Task 6: Hotels and short stays

**Files:** Modify `src/utils/buildingSunPlan.js` and its test, `BuildingSunPlan.jsx/.css` (`BuildingPicture` with `cover`, `SideCards` exported), `StayBuildingSun.jsx`, `VenueCard.jsx`. Tests: `venue-card-picture`, `outside-today`, `experience-finder`, `sun-report`.

**Interfaces:** `buildingSunView({ day, now, range, picked, shared, forecast, sky })` → `{ time, hour, observed, pale, kind, view }`, used by the report's `BuildingSunPlan` and by the card, so the two can't disagree. The card holds the picked hour: the app's time for today, its own for another date.

- [ ] Failing unit test for `buildingSunView`, then browser tests: `a stay opens on its building, and its sides are the headline`; `with another date picked, the picture, headline and sides show that date`; the rain, before-sunrise and after-sunset words; the sun clear of the buttons on a stay at every hour and size.
- [ ] Implement, run the specs: PASS.
- [ ] Commit "Lead a stay's card with its building".

### Task 7: Every size, and the write-up

- [ ] `npm test`, `npm run build`, the whole browser suite in parts.
- [ ] Compare with the approved pictures at 390×844, 390×664, 375×553, 320×568 and 1280×800 in sun, rain, night and for a hotel. Accessibility scan at each: 0 problems.
- [ ] Update `docs/agents/graphs.md` (the slider's track, `DaySun`, the card's top) and the design doc's status.
- [ ] Review the whole diff against the spec and the checklist, fix, then push and open the pull request with before-and-after pictures.
