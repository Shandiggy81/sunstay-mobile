# Wind section (build step 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each card tells the wind once. A new "Wind here today" section has a sky-blue chart with one column per hour, good times to sit outside, and how windy the spot gets. It replaces the four wind parts the card shows today.

**Architecture:**
- New pure helpers in `src/utils/windToday.js` take the card's day model (`outsideToday`) and the day's wind (`venueDayWind`). They return the chart, the sentence, the good times and the shelter figures.
- A new `WindToday` component draws them:
  - venue cards: in the sun block, under the tiles;
  - stay cards: in "More weather detail";
  - the partner Sun tab: under its hill.
- These go:
  - the hill's wind bars;
  - OutsideToday's shelter and good-times blocks;
  - Wind & comfort's day graph and "Best for wind and temperature".

**Tech Stack:** React 19, Vite 7, plain CSS (`ss-` BEM classes), `node --test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-clay-sun-wind-look-design.md`. This plan covers §3 "Wind: one section", build step 1, and "Testing → Wind". The board is WindLook (`https://claude.ai/artifact/9W8DbsnL2Bbu35EMah9QxV#artboard-WindLook`).

**Who does what:**
- Branch `codex/wind-today`, from `origin/main` (b11b4c7).
- Claude: Tasks 1–6.
- Codex: Task 7.
- Claude: Task 8, the review and the PR.
- Shannon merges.

## Global Constraints

- **Colour.** Wind is sky blue: bars `#0284c7`, gusts `#bae6fd`, readout circle `#e0f2fe`, text `#075985`. Gold (`#f59e0b`) is for sun only.
- **The rest of the look.** Amber and slate, with cream tiles (`#fbf6ec`) and Plus Jakarta Sans. Small text is `#475569` on cream; `#64748b` is allowed only on white. No text under 12px.
- **Access.**
  - Touch targets are at least 44×44.
  - axe 4.14 reports 0 violations, including Label in Name (see AGENTS.md).
  - Inside a control, keep a `{' '}` between sibling text elements.
- **Motion.** Nothing moves except in answer to the time control. Under reduced motion there are no transitions.
- **Widths.** 390×844, 320 and desktop.
- **One card time.** The chart's control and the hour pills set the app's `todMinutes` through `pickHour`, as in #337.
- **Data stays honest.**
  - Hours with no wind forecast stay gaps, as #338 made them.
  - Estimates read as estimates.
  - Illustrative shelter profiles are paled and labelled.
- **Keep what the card shows today:** gusts, wind direction, the shelter source with its illustrative note, and the tunnel warning.
- **Out of scope.** No new dependency. No Supabase, Edge Function or weather-request change. The map lifecycle is untouched.
- **Checks.** Run `npm test`, `npm run build` and `npm run test:smoke`, then a deploy-preview check.
- **Repository rules.**
  - Never commit `.env` or any `launch.json`.
  - Never force-push.
  - Never put the skip-Netlify marker in a commit message or the PR title.
  - End every commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Calls this plan makes (the spec leaves these open, or the code differs from it)

1. **Good times run to the end of the day.**
   - The spec says the day model's slots run "from now to the end of the day". In the code, `outdoorVerdict` stops them at six hours.
   - Task 1 lifts that limit for the card's model only, so "Best today" can see the whole day.
2. **The old wind graph is deleted in this PR.**
   - This PR removes the only user of `windDay.js`, its test and `WindDayChart.jsx`.
   - So they go here, instead of in build step 5.
3. **The chart's scale keeps #337's 45 km/h floor.**
   - A calm day stays low.
   - From 45 km/h up, the strongest gust fills the chart.
4. **The sun strip reads the hourly lanes until stage 2 lands.**
   - The pale hatch covers `lane.share`, the share of the hour with clear-sky sun on the spot.
   - The gold covers the same share when the hour's state is `sun` or `part`. Otherwise there is no gold.
   - In build step 3, stage 2's `forecastShare` replaces the gold.
5. **The shelter figures are for now.**
   - The tiles say "In the open now" and "Here now", because the share sentence uses now's wind direction.
   - The readout above them follows the chosen hour.
6. **Wind & comfort keeps only what the section doesn't repeat.**
   - With the section on the card, the panel drops its wind verdict, its "Wind here" stat and its shelter block.
   - It keeps its heading, Feels like, the comfort scale and the noise tiles.
   - With no day model, the panel stays as it is today, minus two parts. The day graph and "Best for wind and temperature" go from every card.
7. **The best-time card uses the board's words:** "Sunny and light wind, gusts to 29 km/h. Feels like 15–16°."
8. **The chart's control is `DayChartSlider`, labelled "Wind hour".**
   - It's one control, already 44px tall and keyboard-operable.
   - It sits under the columns, as in #337. It may instead lie over the columns, as on the board, as long as it stays that one input, with the same name and value text, at least 44px tall.
9. **The section's styles go in `src/components/WindToday.css`.**
   - The spec says `index.css`.
   - The wind parts this section replaces keep their styles in their own files (`OutsideToday.css` and `WindComfortPanel.css`). The new section does the same.
10. **Good times need some wind to judge by.** If no hour of the day has a wind forecast, the good-times block doesn't show, and the sentence says the forecast is unavailable.

## Review Focus

These five risks aren't covered by the spec's examples. Each now has a test in the task that owns it.

1. **Now's wind word.**
   - The sentence's "… here now" word must match the wind tile and the score's wind word.
   - The lanes hold the forecast, but now is the live reading.
   - Tests: Task 3, "takes now's column from the live reading". Task 6's e2e checks that the sentence starts with the tile's word.
2. **A chosen hour with no wind forecast.**
   - The readout and the control's value text say "no wind forecast for this hour".
   - The hour's column is a gap.
   - The sentence's trend skips gaps.
   - Tests: Task 3, test 4, and Task 4, `windTodayLine` test 4.
3. **No gusts in the forecast.**
   - No gust ghosts and no "Gusts" in the legend.
   - No gusts in the readout, the best-time card or the sentence.
   - Tests: Task 3, test 5; Task 4, `windTodayLine` test 3 and `goodTimes` test 5.
4. **After dark.**
   - No best-time card. Only the Now pill shows, with the "nothing left today" sentence.
   - Tests: Task 4's 9pm pipeline test, and the after-dark e2e test in Task 6.
5. **320 wide.**
   - The pills wrap.
   - Labels and arrows stay on screen.
   - Text is at least 12px, and targets at least 44px.
   - Test: Task 6, `forecast-accessibility.spec.js` at 320.

---

## File map

| File | Change |
|---|---|
| `src/utils/outdoorVerdict.js` (+ test) | a `slotLimit` option (default 6) |
| `src/utils/outsideToday.js` (+ test) | the card's slots go to the end of the day; `venueDayWind` adds `gustKmh` and `warning` |
| `src/utils/windComfortView.js` (+ test) | `windFactorView` adds `position` and `illustrative` |
| `src/utils/windToday.js` (new, + test) | `windTodayChart`, `windTodayLine`, `goodTimes`, `windTodayInputs` |
| `src/utils/partnerSun.js` (+ test) | `partnerDayModel` also returns `wind` |
| `src/components/WindToday.jsx`, `WindToday.css` (new) | the section |
| `src/components/VenueCard.jsx` | both placements, and `MoreWeatherDetail`'s props |
| `src/components/OwnerDashboard.jsx` | the section under the partner preview's hill |
| `src/components/OutsideToday.jsx`, `.css` | drop the wind bars, shelter block and good-times block |
| `src/components/WindComfortPanel.jsx`, `.css` | drop the day graph, the best time and the repeated parts |
| `src/utils/windDay.js`, `windDay.test.js`, `src/components/WindDayChart.jsx` | deleted |
| `e2e/outside-today.spec.js`, `forecast-accessibility.spec.js`, `label-in-name.spec.js`, `partner-preview.spec.js` | move their checks to the new section |

---

### Task 1: Good times run to the end of the day

**Files:**
- Modify: `src/utils/outdoorVerdict.js`: `outdoorVerdict`, where it slices the slots (`remaining.slice(0, 6)`)
- Modify: `src/utils/outsideToday.js:211-215`: the `fromNow` call
- Test: `src/utils/outdoorVerdict.test.js` (`describe('outdoorVerdict slots')`) and `src/utils/outsideToday.test.js` (`describe('outsideToday')`)

**Interfaces:**
- Produces:
  - `outdoorVerdict({ hours, index, slotLimit = 6 })`.
  - `outsideToday(...).slots` covers every hour from now to the end of the local day. Dark hours, dawn hours and unknown skies are still filtered out.

- [ ] **Step 1: Set up the branch.**
  - `git fetch origin && git worktree add ../wind-today -b codex/wind-today origin/main`
  - In that worktree, cherry-pick the spec commits (`5085a23`, `fe5f294`) and the commit that adds this plan, so the PR carries the design.
  - Check that `gh pr list --head codex/wind-today --state all` lists nothing.
  - Run `npm ci`, then `npm test`. It passes.

- [ ] **Step 2: Write the failing tests**

```js
// outdoorVerdict.test.js, in describe('outdoorVerdict slots')
it('keeps six slots unless asked for the rest of the day', () => {
    const index = FIXTURE_A.findIndex(entry => entry.hour === 8);
    const six = outdoorVerdict({ hours: FIXTURE_A, index }).slots;
    const all = outdoorVerdict({ hours: FIXTURE_A, index, slotLimit: Infinity }).slots;
    assert.equal(six.length, 6);
    assert.ok(all.length > 6);
    assert.deepEqual(all.slice(0, 6), six);
});

// outsideToday.test.js, in describe('outsideToday')
it('offers good times from now to the end of the day, not just six hours', () => {
    const hourly = hourlyBlock({ wind: () => 8 });
    const model = outsideToday({ forecast: forecastAt(8, hourly), windRows: rowsFor(hourly) });
    assert.equal(model.slots[0].label, 'Now');
    assert.ok(model.slots.at(-1).hour >= 19, `last slot ${model.slots.at(-1).label}`);
});
```

- [ ] **Step 3: Run the tests and watch them fail.** Run `node --test src/utils/outdoorVerdict.test.js src/utils/outsideToday.test.js`. Expected: both new tests fail, with six slots.
- [ ] **Step 4: Implement.**
  - `outdoorVerdict` takes `slotLimit = 6` and uses `remaining.slice(0, slotLimit)`.
  - `outsideToday` passes `slotLimit: Infinity` for `fromNow`.
  - Update the `slots` JSDoc to "from now to the end of the day".
- [ ] **Step 5: Run `npm test`.** Expected: everything passes.
  - Until Task 7, OutsideToday's good-times block lists every remaining hour. That's expected.
- [ ] **Step 6: Commit:** `feat: let the card's good times run to the end of the day`.

### Task 2: Now's gust, the wind warning and the shelter dot

**Files:**
- Modify: `src/utils/outsideToday.js`: `venueDayWind`
- Modify: `src/utils/windComfortView.js:38-59`: `windFactorView`
- Test: `src/utils/outsideToday.test.js` (`describe('venueDayWind')`) and `src/utils/windComfortView.test.js`

**Interfaces:**
- Produces:
  - `venueDayWind(...)` also returns:
    - `gustKmh: number|null`. This is the gust at the venue now: `exposure.effectiveGustMs × 3.6`, rounded. It's null when that value isn't above 0.
    - `warning`. This is `getWindWarning(windMs, venue, direction, gustMs, measured)`, so `{ level: 'green'|'yellow'|'orange'|'red'|'unknown', advice: string, … }`.
  - `windFactorView(...)` also returns `position: number` (0–100, where the shelter dot sits) and `illustrative: boolean`.
    - `position` runs in straight lines between these points (factor → position): (0, 0), (0.34, 25), (0.67, 50), (1.05, 75), (1.5, 100).
    - It's clamped to 0–100 and rounded to a whole number.
    - So the dot always sits in the quarter of the scale that `step` names.

- [ ] **Step 1: Write the failing tests**

```js
// outsideToday.test.js, in describe('venueDayWind')
it('carries now’s gust at the venue and the wind warning', () => {
    const day = venueDayWind({ weather: weatherFor(hourlyBlock()), venue: VENUE, dayKey: DAY, timeZone: TZ });
    const gustMs = day.exposure.effectiveGustMs;
    assert.equal(day.gustKmh, gustMs > 0 ? Math.round(gustMs * 3.6) : null);
    assert.ok(['green', 'yellow', 'orange', 'red'].includes(day.warning.level));
    assert.equal(typeof day.warning.advice, 'string');
    const still = venueDayWind({ weather: { ...weatherFor(hourlyBlock()), windGusts: null }, venue: VENUE, dayKey: DAY, timeZone: TZ });
    assert.equal(still.gustKmh, null);
});

// windComfortView.test.js
it('places the shelter dot in the quarter its word names, and flags illustrative profiles', () => {
    const at = factor => windFactorView({ factor, source: 'measured' }).position;
    assert.deepEqual([0, 0.34, 0.67, 1.05, 1.5, 3].map(at), [0, 25, 50, 75, 100, 100]);
    assert.equal(at(0.85), 62);
    for (const factor of [0.1, 0.5, 0.85, 1.3]) {
        const view = windFactorView({ factor, source: 'measured' });
        assert.equal(Math.floor(view.position / 25), view.step);
    }
    assert.equal(windFactorView({ factor: 0.8, source: 'profile', illustrative: true }).illustrative, true);
    assert.equal(windFactorView({ factor: 0.8, source: 'measured' }).illustrative, false);
});
```

- [ ] **Step 2: Run the tests and watch them fail.** Run `node --test src/utils/outsideToday.test.js src/utils/windComfortView.test.js`. Expected: the two new tests fail.
- [ ] **Step 3: Implement both changes.** `venueDayWind` imports `getWindWarning` from `../data/windIntelligence.js`.
- [ ] **Step 4: Run `npm test`.** Expected: everything passes.
- [ ] **Step 5: Commit:** `feat: carry now's gust, the wind warning and the shelter dot`.

### Task 3: The chart model

**Files:**
- Create: `src/utils/windToday.js`, `src/utils/windToday.test.js`

**Interfaces:**
- Consumes:
  - from `outsideToday()`'s model: `lanes`, `nowHour`, `selectedHour`, `isNow`;
  - `venueDayWind().rows`;
  - `dayAxis` and `dayTicks` (`dayChart.js`);
  - `windBand` and `windWord` (`venueConditionChips.js`);
  - `compassPoint` (`comfortDisplay.js`);
  - `directionName` (`roomProfiles.js`);
  - `formatHour` (`sunForecastState.js`).
- Produces:

```
windTodayChart(model, { rows = [], now = null, showSun = false } = {}) → null | {
  scaleKmh: number,
  columns: Array<{
    hour: number, label: string,
    kmh: number|null, gustKmh: number|null,       // a gust only when it's above the wind
    level: number, gustLevel: number,             // 0–1 of scaleKmh, to 3 decimals; 0 for a gap
    from: string|null, towards: number|null,      // compass letters; the bearing the wind blows towards
    feelsLike: number|null,
    estimated: boolean, pattern: boolean,         // pattern: from the usual daily pattern (row.source === 'estimate')
    past: boolean, night: boolean, chosen: boolean,
    sun: null | { clear: number, forecast: number },   // 0–1 of the hour; null unless showSun
  }>,
  ticks: Array<{ hour: number, label: string, at: number }>,   // the hill's labelled hours; at = 0–1 across the width
  readout: { hour, when, kmh, gustKmh, from, fromText, towards, word, feelsLike, estimated, detail, sentence },
  legend: Array<{ key: 'wind'|'gust'|'sun', label: 'Wind here'|'Gusts'|'Sun' }>,
  estimates: { pattern: boolean, shelter: boolean },
}
```

`now` is the live reading, `{ kmh, gustKmh, direction, feelsLike }`. When `now.kmh` is a number, it replaces the current hour's figures, as `windDayChart` does today. The function returns null when there's no model or no hour with a known wind.

**Rules**, carried over from `windDayChart` unless marked as new:
- **Per-hour figures.** The gust comes from `row.windExposure.effectiveGustMs`, the direction from `row.windDirection`, and feels-like from `row.feelsLike`.
- **Scale.** `scaleKmh = max(45, every known gust and wind)`.
- **Column flags.**
  - `night` is `lane.sky === 'night'`.
  - `past` is `hour < nowHour`.
  - `chosen` is `hour === selectedHour`.
  - `estimated` is `lane.estimated`, except for the live hour.
- **Sun strip** (new; call 4). `sun.clear = lane.share`. `sun.forecast = lane.share` when `lane.sun` is `sun` or `part`; otherwise it's 0.

**The readout's words:**
- **`when`.** `Now · 11am` when `model.isNow`; otherwise the hour's label, such as `3pm`.
- **`fromText`.** `from the south-west`, from `directionName(direction).toLowerCase()`. Null when there's no direction.
- **`word`.** `windWord(kmh)`.
- **`detail`.** `Gusts 29 km/h · feels like 15°`, each part only when it's known. An empty string when neither is.
- **`sentence`**, which is the control's value text:
  - normally `3pm: 12 km/h here from the south-west, gusts 20 km/h. Light wind.`;
  - for an estimate, ` (estimate)` goes just before the final full stop;
  - for a gap hour, `3pm: no wind forecast for this hour.`

**Test fixtures.** Copy `hourlyBlock({ wind, gusts, direction })` and `dayFor({ hour, hourly, selectedMinutes })` from `windDay.test.js` (Task 7 deletes that file). Add `cloud = () => 10` to `hourlyBlock`. Define `round3 = x => Math.round(x * 1000) / 1000`.

- [ ] **Step 1: Write the failing tests**, in `describe('windTodayChart')`:
  1. **'draws one column per hour of the card’s range, each with its own arrow'.** `chart.columns.map(c => c.hour)` deep-equals `model.lanes.map(l => l.hour)`. With `direction: () => 225`, every column with a known wind has `towards === 45` and `from === 'SW'`.
  2. **'scales bars and gust ghosts to the day’s strongest gust, with a 45 km/h floor'.**
     - A gale (`wind: () => 70, gusts: () => 120`): the largest `gustLevel` is 1, and every column has `level === round3(kmh / scaleKmh)`.
     - A calm day (`wind: () => 5`): `scaleKmh === 45`.
  3. **'takes now’s column from the live reading'.** With `now: { kmh: 7, gustKmh: 19, direction: 180, feelsLike: 17 }` at 11am, the 11am column has `kmh 7`, `gustKmh 19`, `towards 0`, `feelsLike 17` and `estimated false`.
  4. **'leaves hours without a wind forecast as gaps, and says so when one is chosen'.** With `wind: h => (h >= 15 ? null : 20)`, `gusts: h => (h >= 15 ? null : 32)` and `selectedMinutes: 16 * 60`:
     - every column from 3pm on has `kmh null`, `level 0`, `gustLevel 0` and `towards null`;
     - `readout.sentence === '4pm: no wind forecast for this hour.'`.
  5. **'leaves the gusts out when the forecast has none'.** With `gusts: null`:
     - every `gustKmh` is null;
     - the legend keys are `['wind']`;
     - `readout.detail` doesn't match `/Gusts/`, and `readout.sentence` doesn't match `/gusts/`.
  6. **'reads the chosen hour out in words'.**
     - With `selectedMinutes: 15 * 60` and `direction: () => 225`: `readout.when === '3pm'`, and `readout.sentence` matches `/^3pm: \d+ km\/h here from the south-west, gusts \d+ km\/h\. (Calm|Light wind|Breezy)\.$/`.
     - With no selection: `readout.when === 'Now · 11am'`.
  7. **'draws the sun strip on venue cards only'.**
     - `showSun: false`: every `sun` is null, and there's no `sun` legend key.
     - `showSun: true` on a clear day:
       - every column whose lane is `sun` has `sun.clear === sun.forecast === lane.share`;
       - night columns have `{ clear: 0, forecast: 0 }`;
       - the legend ends with `sun`.
     - With `cloud: () => 95`: every `sun.forecast` is 0.
  8. **'labels the same hours as the hill'.** `chart.ticks.map(t => [t.hour, t.label])` deep-equals `outsideHill(model, { sky }).ticks.map(t => [t.hour, t.label])`.
  9. **'returns null without a model or any wind'.** `windTodayChart(null)` is null, and so is a day where every wind is null.
- [ ] **Step 2: Run the tests and watch them fail.** Run `node --test src/utils/windToday.test.js`. Expected: it fails, because the module doesn't exist yet.
- [ ] **Step 3: Implement `windTodayChart`** in `src/utils/windToday.js`.
- [ ] **Step 4: Run the tests.** Run `node --test src/utils/windToday.test.js`. Expected: they pass.
- [ ] **Step 5: Commit:** `feat: model the wind section's hour chart`.

### Task 4: The sentence and good times

**Files:**
- Modify: `src/utils/windToday.js`
- Test: `src/utils/windToday.test.js`

**Interfaces:**
- Consumes: `windTodayChart()`'s `columns`; the model's `nowHour`, `isNow`, `selectedHour` and `slots`.
- Produces:

```
windTodayLine(model, chart, warning = null) → string
goodTimes(model, chart) → null | {        // null when chart is null: no wind to judge by (call 10)
  best: null | { start: number, end: number, range: string, why: string },   // end = the last good hour + 1
  pills: Array<{ hour: number, label: string, kmh: number|null, best: boolean, pressed: boolean }>,
  empty: string|null,
}
```

**The sentence:**
1. If now's column is unknown, or there's no chart, the whole sentence is `Wind forecast unavailable here now.`
2. Otherwise it starts `${windWord(kmh)} here now.` A trend follows, judged only from later hours with a known wind (call `windBand(kmh)` its band):
   - the first later hour in a higher band: `It picks up from 1pm`;
   - otherwise, the first in a lower band: `It eases from 4pm`;
   - otherwise, if any later hour is known: `It stays much the same`;
   - if none is known, there's no trend.
3. **Gusts.** Take the highest gust from now on. If it's 20 km/h or more, round it to the nearest 5:
   - after a trend, add `, with gusts near 30 km/h`;
   - with no trend, add it as its own sentence: `Gusts near 30 km/h.`
4. **Advice.** Add `warning.advice` when `warning.level` is `orange` or `red`.

**Good times:**
- **Good hours** are the `model.slots` marked `good`. A run is a stretch of consecutive good hours.
- **The best stretch** is the longest run; if two tie, the earlier one.
- **`range`.** `${start === nowHour ? 'Now' : formatHour(start)} – ${formatHour(end)}`.
- **`why`**, in this order:
  - `Sunny and ${windWord(the run's strongest wind).toLowerCase()}`;
  - `, gusts to ${g} km/h`, when the run's strongest gust is known and stronger than its strongest wind;
  - a full stop;
  - ` Feels like ${lo}–${hi}°.` (or ` Feels like ${lo}°.` when they're equal), when any feels-like is known.
- **Pills.**
  - First: `{ hour: nowHour, label: 'Now', kmh, best: whether now is in the best stretch, pressed: model.isNow }`.
  - Then one for each good hour after now: `{ hour, label: formatHour(hour), kmh, best, pressed: !model.isNow && hour === selectedHour }`.
- **`empty`** is `No more hours in today’s forecast are sunny and not too windy.` when no slot is good. Otherwise it's null.

**Test helpers.**
- `columns([[hour, kmh, gust, feels], …])` builds `{ columns }`: each column gets `label: formatHour(hour)`, and every other field is null.
- Models are `{ nowHour: 11, isNow: true, selectedHour: 11, slots }`.
- `slot(hour, good)` builds `{ hour, label: hour === 11 ? 'Now' : formatHour(hour), words: '', good }`.

- [ ] **Step 1: Write the failing tests.**

  `describe('windTodayLine')`:
  1. **'says now’s wind and when it picks up'.** `[[11,8,12],[12,9,14],[13,22,28]]` gives `Light wind here now. It picks up from 1pm, with gusts near 30 km/h.`
  2. **'says when it eases, and leaves small gusts out'.** `[[11,25,18],[12,24,18],[13,15,17]]` gives `Breezy here now. It eases from 1pm.`
  3. **'says when it stays the same'.** `[[11,8,null],[12,9,null],[13,10,null]]` gives `Light wind here now. It stays much the same.`
  4. **'skips hours without a forecast, and gives the gusts a sentence of their own'.** `[[11,8,23],[12,null,null]]` gives `Light wind here now. Gusts near 25 km/h.`
  5. **'admits when now has no wind forecast'.** `[[11,null,null],[12,9,null]]` gives `Wind forecast unavailable here now.`, and so does `windTodayLine(model, null)`.
  6. **'adds strong-wind advice only when it applies'.**
     - `[[11,35,50]]` with `{ level: 'orange', advice: 'Hold on to hats and menus. Sheltered or indoor tables are the better pick.' }` gives `Windy here now. Gusts near 50 km/h. Hold on to hats and menus. Sheltered or indoor tables are the better pick.`
     - With `{ level: 'yellow', advice: 'x' }`, there's no advice.

  `describe('goodTimes')`:
  1. **'picks the longest run of good hours'.** Slots run 11 to 17, good at 12, 13, 15, 16 and 17:
     - `best.range === '3pm – 6pm'`;
     - the pill labels are `['Now', '12pm', '1pm', '3pm', '4pm', '5pm']`;
     - their `best` flags are `[false, false, false, true, true, true]`.
  2. **'takes the earlier of two equal runs'.** Good at 12, 13, 15 and 16 gives `'12pm – 2pm'`.
  3. **'says so when no hour is good, and keeps the Now pill'.** With no good hour and `columns([[11, 4]])`:
     - `best === null`;
     - the pills are `[{ hour: 11, label: 'Now', kmh: 4, best: false, pressed: true }]`;
     - `empty === 'No more hours in today’s forecast are sunny and not too windy.'`
  4. **'runs from now when every hour is good'.** All of 11 to 17 good gives `'Now – 6pm'`, and every pill has `best: true`.
  5. **'says why the best stretch is best'.** Good at 14, 15 and 16:
     - with columns `[[14,8,20,15],[15,9,29,16],[16,12,25,16]]`: `why === 'Sunny and light wind, gusts to 29 km/h. Feels like 15–16°.'`;
     - with the same columns but no gusts: `why === 'Sunny and light wind. Feels like 15–16°.'`
  6. **'presses the chosen hour, or Now'.** With `isNow: false, selectedHour: 15`, only the 3pm pill is pressed. With `isNow: true`, only Now is.
  7. **'has nothing to judge without wind'.** `goodTimes(model, null) === null`.
  8. **'offers no good time after dark'** (through the real pipeline). With `dayFor({ hour: 21 })`, `goodTimes(model, windTodayChart(model, { rows }))` has one pill, and `empty` is set.
  9. **'looks past six hours for the best stretch'** (through the real pipeline). With `dayFor({ hour: 8, hourly: hourlyBlock({ wind: () => 8 }) })`, the last pill's hour is at least 15.
- [ ] **Step 2: Run the tests and watch them fail.** Run `node --test src/utils/windToday.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement `windTodayLine` and `goodTimes`.**
- [ ] **Step 4: Run the tests.** Expected: they pass.
- [ ] **Step 5: Commit:** `feat: say the day's wind in a sentence and find the best time to sit outside`.

### Task 5: One set of inputs for the card and the partner preview

**Files:**
- Modify: `src/utils/windToday.js` and `src/utils/partnerSun.js`
- Test: `src/utils/windToday.test.js` and `src/utils/partnerSun.test.js`

**Interfaces:**
- Consumes:
  - `venueDayWind()`, with Task 2's `gustKmh` and `warning`;
  - the result of `windChip()`;
  - the card's feels-like;
  - `windFactorView` (from Task 2), `getWindProfile` and `describeWindExposure`.
- Produces:

```
windTodayInputs({ dayWind, windNow = null, feelsLike = null, venue = null }) → null | {
  rows: object[],
  now: { kmh: number|null, gustKmh: number|null, direction: number|null, feelsLike: number|null },
  shelter: null | (windFactorView() & { openKmh: number|null, hereKmh: number|null, tunnel: string|null }),
  warning: object|null,
}
partnerDayModel(...) → { model, sky, summary, forecast, wind }   // wind = windTodayInputs(...), or null
```

**How `shelter` is built.** Exactly as VenueCard builds `outsideShelter` today:
- `note` is `dayWind.factor.note ?? getWindProfile(venue).venueNote`;
- `illustrative` is `Boolean(venue?.comfortProfilesIllustrative)`;
- `tunnel` comes from `describeWindExposure(dayWind.exposure, 'now')` when `dayWind.exposure.tunnel` is set.

One change: `openKmh: dayWind.openAirKmh` and `hereKmh: windNow?.kmh ?? null` replace `example`.

- [ ] **Step 1: Write the failing tests.** Build `weather` the way `outsideToday.test.js`'s `weatherFor` does.
  1. **'hands the section the day’s rows, now’s reading and the shelter'** (in `windToday.test.js`). Use `dayWind = venueDayWind(...)`, `windNow = { kmh: 6 }` and `feelsLike = 18`. Then:
     - `inputs.rows === dayWind.rows`;
     - `inputs.now` deep-equals `{ kmh: 6, gustKmh: dayWind.gustKmh, direction: dayWind.direction, feelsLike: 18 }`;
     - `inputs.shelter.openKmh === dayWind.openAirKmh` and `inputs.shelter.hereKmh === 6`;
     - `inputs.shelter.share` matches `/open-air wind/`;
     - `inputs.warning === dayWind.warning`.
  2. **'has no shelter without a factor, and nothing without the day’s wind'.**
     - `windTodayInputs({ dayWind: null })` is null.
     - `windTodayInputs({ dayWind: { ...dayWind, factor: null } }).shelter` is null.
  3. **'pales an illustrative profile'.** With venue `{ ...VENUE, comfortProfilesIllustrative: true }`, `inputs.shelter.illustrative === true`.
  4. **'hands the wind section the guest card’s inputs'** (in `partnerSun.test.js`, `describe('partnerDayModel')`).
     - With `{ venue: VENUE, weather: CLEAR, horizon: OPEN, now: at(11) }`: `day.wind.rows.length > 0`, and `day.wind.now.kmh` is a number.
     - With `weather: null`: `day.wind === null`.
- [ ] **Step 2: Run the tests and watch them fail.** Run `node --test src/utils/windToday.test.js src/utils/partnerSun.test.js`.
- [ ] **Step 3: Implement** `windTodayInputs`, and add `wind` to `partnerDayModel`'s return value.
- [ ] **Step 4: Run `npm test`.** Expected: everything passes.
- [ ] **Step 5: Commit:** `feat: one set of wind-section inputs for the card and the partner preview`.

### Task 6: Browser checks for the section (they fail until Task 7)

**Files:** Modify `e2e/outside-today.spec.js`, `e2e/forecast-accessibility.spec.js`, `e2e/label-in-name.spec.js` and `e2e/partner-preview.spec.js`.

**The page structure these tests rely on.** Task 7 builds to it.

| Selector | What it is |
|---|---|
| `section[data-wind-today]`, labelled by its `h3` "Wind here today" | the section |
| `[data-wind-today-line]` | the sentence |
| `[data-wind-readout]`, containing `[data-wind-when]` and `[data-wind-speed]` | the readout |
| `[data-wind-chart]` (`aria-hidden`), containing `[data-wind-col="<hour>"]` | the chart |
| in each column: `[data-wind-bar]`, `[data-wind-gust]` and `[data-wind-arrow]` when known, plus `[data-wind-sun]` on venue cards | the column's parts |
| `[data-chosen]` and `[data-estimated]` on a column, when true | column flags |
| `[data-wind-ticks] > span` | the hour labels |
| the slider named "Wind hour" | the chart's control |
| `[data-wind-legend]` | the legend |
| `[data-wind-times]`, with its `h4` "Good times to sit outside" | good times |
| `[data-wind-best]`, or `[data-wind-times-empty]` | the best-time card, or the "nothing left today" sentence |
| a list named by that `h4`, holding buttons with `aria-pressed` (and `data-best` on the best ones) | the hour pills |
| `[data-wind-shelter]`, with its `h4` "How windy this spot gets" | the shelter block |

The pills have no `aria-label`. Each pill's name is its own text, such as "2pm 4 km/h" or "Now 4 km/h".

**Changes:**
- **`outside-today.spec.js`:**
  - **'one verdict for sun and wind…'**
    - `const wind = card.locator('[data-wind-today]')`.
    - Its sentence matches `` new RegExp(`^${windWord} here now\\.`) ``, which checks the tile's word.
    - The section has more than 10 `[data-wind-col]` and at least one `[data-wind-sun]`.
    - The "Good times to sit outside" list now sits inside `wind`. Click the first pill after Now (`times.getByRole('button').nth(1)`) and read its hour. The verdict reads `At <that hour>`, and the pill is pressed.
    - Turn the shared `evaluate` in `expectPhoneReady` into a helper, `phoneReport(block)`. Run it on `[data-outside-today]` and on `[data-wind-today]`.
  - **Rain, the gale and after dark.**
    - Replace `[data-outside-times] button.is-good` with this: `[data-wind-best]` has count 0, and `[data-wind-times-empty]` is visible.
    - The gale test also checks that `[data-wind-today-line]` matches `/Hold on to hats and menus|Too gusty to sit outside comfortably/`.
  - **Missing wind.**
    - `[data-wind-today-line]` has the text `Wind forecast unavailable here now.`
    - `[data-wind-chart]` and `[data-wind-times]` both have count 0.
    - Inside Wind & comfort: `.ss-wind__best` has count 0, and so do "Ideal for sitting outside" and "Wind forecast unavailable here now." (the section says it once).
  - **The stay test at 320.** Rename it 'a stay shows the wind section in More weather detail, and it fits'.
    - Open "UV, air quality and wind comfort", then check:
      - `[data-wind-today]` is visible, and `[data-wind-sun]` has count 0;
      - `[data-wind-when]` reads `Now · 11am`;
      - "Wind hour" is at 11.
    - Fill "Wind hour" with 15. Then `[data-wind-when]` reads `3pm`, and the value text matches `/^3pm: \d+ km\/h here/`.
    - Finish with `expectStayPhoneReady`.
- **`forecast-accessibility.spec.js`**, at 320 and 390, on dv-14. The section is in the main block, so no "More weather detail" click is needed.
  - The section has more than 10 columns. The first `[data-wind-gust]` and the first `[data-wind-arrow]` are visible.
  - `[data-wind-when]` reads `Now · 11am`. "Wind hour" is at 11, with value text `/^Now · 11am: \d+ km\/h here/`.
  - Press ArrowRight. Both sliders go to 12, `[data-wind-when]` reads `12pm`, and the value text is `/^12pm: \d+ km\/h here/`.
  - Fill "Time of day" with 15. "Wind hour" goes to 15, and `[data-wind-when]` reads `3pm`.
  - Click the `/^Now/` pill. Both sliders go back to 11, and that pill has `aria-pressed="true"`.
  - Fit:
    - text in the section is at least 12px;
    - `[data-wind-arrow]` and `[data-wind-ticks] > span` stay on screen;
    - the pills and "Wind hour" are at least 44px tall;
    - there's no horizontal scroll.
- **`label-in-name.spec.js`.** Add a new test, 'wind section: hour pills are named by the words they show'. On `/?venue=dv-14`, each pill:
  - has no `aria-label`;
  - has an accessible name matching `/^(Now|\d{1,2}(am|pm)) \d+ km\/h$/`.

  Both "Wind hour" and "Time of day" are found by those names.
- **`partner-preview.spec.js`**, after line 187. In the Sun tab, `[data-wind-today]` is visible, and so is the slider named "Wind hour".

- [ ] **Step 1: Edit the four specs as above.**
- [ ] **Step 2: Run them and watch them fail.** Run `npm run test:smoke -- e2e/outside-today.spec.js e2e/forecast-accessibility.spec.js e2e/label-in-name.spec.js e2e/partner-preview.spec.js`. Expected: only the changed tests fail, because `[data-wind-today]` doesn't exist yet. No other test fails.
- [ ] **Step 3: Commit and push.**
  - Commit: `test: move the wind browser checks to the wind section`.
  - Push: `git push -u origin codex/wind-today`.

### Task 7: The section on screen (Codex)

Send Codex this task as one plain fenced prompt, with the Global Constraints, the calls and the board link. Codex commits on `codex/wind-today` and opens no PR.

**Files:**
- Create: `src/components/WindToday.jsx` and `src/components/WindToday.css`
- Modify:
  - `src/components/VenueCard.jsx`: lines 626–661; the sun block near line 793; `MoreWeatherDetail` near line 201, and where it's called near line 896
  - `src/components/OwnerDashboard.jsx:430`
  - `src/components/OutsideToday.jsx`, `.css`
  - `src/components/WindComfortPanel.jsx`, `.css`
- Delete: `src/components/WindDayChart.jsx`, `src/utils/windDay.js` and `src/utils/windDay.test.js`

**Interfaces:**
- Consumes:
  - `windTodayChart`, `windTodayLine`, `goodTimes` and `windTodayInputs` (Tasks 3–5);
  - `DayChartSlider` and `pickHour` (`DayChart.jsx`).
- Produces: `WindToday({ model, rows, now, shelter, warning, showSun = false, onSelectMinutes })`, as the default export. It renders nothing without a `model`. It memoises the helper calls on their inputs.

**Requirements:**
1. **`WindToday`**, from the top, following the board and Task 6's page structure:
   - **Heading and sentence.** The `h3` "Wind here today", then the sentence from `windTodayLine(model, chart, warning)`.
   - **Readout**, when there's a chart:
     - `[data-wind-when]`;
     - `[data-wind-speed]` in big type, then "km/h";
     - an arrow turned to `towards`, inside a `#e0f2fe` circle, with `fromText` beside it;
     - `detail` below that.

     A gap hour shows "No wind forecast" in place of the speed.
   - **Chart**, when there's one (`aria-hidden`):
     - **Columns.** Equal-width columns. The bar's height is `level`; a ghost behind it reaches `gustLevel`. An arrow sits over each column with a known wind. Gaps stay as empty columns.
     - **Sun strip** (with `showSun`), under the columns: a pale hatch covering `sun.clear` of the column's width, and gold covering `sun.forecast`, both centred.
     - **Marks.** The chosen column gets a `#eef2f7` fill and a 2px `#0f172a` inset ring. `past` and `night` columns are at 0.6 opacity, and `estimated` columns at 0.45.
     - **Gridlines** at 10, 20, 30 km/h and so on, below `scaleKmh`, as on the board. These are optional.
     - **Hour labels:** `[data-wind-ticks]`, placed at each tick's `at`.
   - **Control.** `DayChartSlider` with `label="Wind hour"` and `valueText={chart.readout.sentence}`, directly under the columns.
   - **Legend** from `chart.legend`: a sky-blue swatch, a pale-blue swatch and a gold swatch.
   - **Estimates note.** When `chart.estimates.pattern` or `.shelter` is set, show the matching sentence Wind & comfort shows today:
     - "Faded hours follow the usual daily pattern because the forecast does not reach them."
     - "Paler hours use estimated shelter for a different wind direction."
   - **Good times** (`goodTimes(model, chart)`; nothing when it's null):
     - the `h4` "Good times to sit outside";
     - **the best-time card** on `#fef3c7`: "Best today", then `range` in large type, then `why`. Or the `empty` sentence when there's no best time.
     - **The pills:** `<button aria-pressed data-best>` holding `<strong>{label}</strong>{' '}<span>{kmh} km/h</span>`.
       - Leave out the span when `kmh` is null.
       - `onClick={() => pickHour(model, onSelectMinutes, pill.hour)}`.
       - Best pills are `#fef3c7` with a `#fcd34d` border; the pressed pill has a `#0f172a` border.
       - The pills wrap onto more lines when needed.
     - the note "Gold marks the best stretch. Tap an hour to see its wind.", only when there's a best stretch.
   - **Shelter** (when `shelter` is set):
     - the `h4` "How windy this spot gets";
     - two cream tiles, "In the open now" with `openKmh` km/h, then "Here now" with `hereKmh` km/h. Show them only when both figures are known.
     - `${shelter.share}.`;
     - a smooth track from sheltered to funnels, with a dot at `position`% and the dot labelled with `headline`:
       - `role="img"`;
       - `` aria-label={`Wind exposure: ${shelter.headline}, on a scale from sheltered to funnels wind.`} ``;
       - ends labelled "Sheltered" and "Funnels wind".
     - `note`, `tunnel` and `sourceLabel` in small text;
     - the whole block paled when `illustrative`.
2. **VenueCard:**
   - **Build the props.**
     - `const windInputs = windTodayInputs({ dayWind, windNow, feelsLike, venue })`.
     - `const windSection = dayModel && windInputs ? { model: dayModel, ...windInputs, showSun: !showStay, onSelectMinutes: selectOutsideMinutes } : null`.
   - **Venue cards.** When `outside && windSection`, render `<ForecastErrorBoundary><WindToday {...windSection} /></ForecastErrorBoundary>` straight after the OutsideToday boundary.
   - **Stay cards.** `MoreWeatherDetail`:
     - takes `windSection={showStay ? windSection : null}`;
     - takes `windSectionShown={Boolean(windSection)}` in place of `shelterShownAbove`;
     - keeps `windDay` and `windRows` for the noise tile;
     - drops `onSelectMinutes`;
     - renders `WindToday` in its own `ForecastErrorBoundary`, after `WindComfortPanel`.
   - **Remove** `outsideFactor`, `outsideShelter`, OutsideToday's `shelter` prop, and any import nothing uses.
3. **OwnerDashboard.** Under the partner preview's `OutsideToday`, add `<WindToday model={day.model} {...day.wind} showSun onSelectMinutes={selectMinutes} />`.
4. **OutsideToday.**
   - Remove the wind bars: `barHeight`, `BAR_MAX_PX`, the `.ss-outside__wind` lane, and the `lanes` and `hasWind` props.
   - Remove the `shelter` prop and its block, and the good-times block.
   - The note shows only "The buildings around this venue are not mapped yet, so the hill shows the sky only.", and only when `!model.shadeSource`.
5. **WindComfortPanel.**
   - Its props become `{ venue, microclimate, windSectionShown = false, day, dayRows }`.
   - Remove:
     - the day block;
     - "Best for wind and temperature";
     - the uses of `windDayChart`, `WindDayChart`, `DayChartSlider`, `DayChartFoot`, `getOptimalBookingTime` and `getWindTrend`.
   - When `windSectionShown`, show no verdict line, no "Wind here" stat and no shelter block. Otherwise everything stays as it is today.
6. **CSS.**
   - `WindToday.css` holds the `.ss-wind-today*` classes.
   - Remove rules that nothing uses any more. Check each with `grep -rn` before removing it.
     - In `OutsideToday.css`: `.ss-outside__wind*`, `__block`, `__steps`, `__ends`, `__times*`, `__strong`, `__text`, the `[data-wind-legend]` swatches, and `.ss-outside__dirs*`.
     - In `WindComfortPanel.css`: `.ss-wind__best*`, `__hours-head` and `__when`.
   - Under reduced motion, no transitions.
7. **Delete** `WindDayChart.jsx`, `windDay.js` and `windDay.test.js`.
8. **Run `npm test` and `npm run build`**, then Task 6's four specs if Codex can run Playwright. Commit with the Co-Authored-By line for the model that wrote it.

- [ ] **Step 1: Send Codex the prompt**, as one fenced code block.
- [ ] **Step 2: When Codex reports back, `git pull`** in the worktree and read the whole diff.

### Task 8: Review, verify, preview, PR

- [ ] **Step 1: Review the diff** against:
  - spec §3 and this plan's calls;
  - `docs/agents/pr-review-checklist.md`;
  - these points:
    - one wind chart per card;
    - gold only on sun;
    - `{' '}` in the pills, and no `aria-label` on them;
    - 44px targets, and no text under 12px;
    - every removed CSS rule really had no users;
    - no new dependency.

  Fix what's wrong, or send it back to Codex.
- [ ] **Step 2: Run `npm test`.** Expected: everything passes. The windDay tests are gone, and the windToday tests are in.
- [ ] **Step 3: Run `npm run build`.** Expected: a clean build, apart from the known advisories about the large `map`, `mapsgl` and `index` chunks.
- [ ] **Step 4: Run `npm run test:smoke`.** Expected: everything passes.
- [ ] **Step 5: Open the PR.**
  - Check that `gh pr list --head codex/wind-today --state all` is still empty, then push.
  - Open the PR against `main`, titled "Wind here today: one wind section per card".
  - The body covers what changed, the calls above, the test results and the preview checklist. It ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- [ ] **Step 6: Check the deploy preview** at `https://deploy-preview-<PR>--sunstayglobal30.netlify.app`, with Playwright.
  - **Sizes:** 390×844, 320 and desktop.
  - **Venues:**
    - Industry Beans (dv-14);
    - Corner Hotel (dv-18);
    - Lancemore Crossley St (dv-17);
    - The Espy;
    - Pullman's stay card;
    - the partner Sun tab.
  - **Times:** morning, midday, rain and night.
    - For rain, use the preview weather mock: mock the Supabase weather function's route, not api.open-meteo.com.
  - **Evidence:** before and after screenshots, and axe 4.14.1 with 0 violations.
  - Report to Shannon. Shannon merges.
- [ ] **Step 7: Record the PR** in the `sunstay-sun-look` memory and the session notes file.
