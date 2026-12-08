# Clay Scene (Restyle Step 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the venue card's "Today outside" hill with the clay scene. The scene shows the day's sun path over a clay outdoor space, with the sun stretch and stage 2's forecast layers drawn on it. Under the picture come a title for the chosen hour, the restyled time control, the stage-2 key and the cream weather tiles. The partner Sun tab shows the same scene.

**Architecture:** Every decision the scene makes lives in pure helpers in a new `src/utils/clayScene.js`. They read the card's existing day model (`outsideToday`), which gains the per-hour states the verdict uses. `clayScene()` returns one plain object: points in 0–1 coordinates, texts and flags. A new `ClayScene.jsx` draws that object as SVG plus clay WebP art. VenueCard and the partner preview build the object the same way.

**Tech Stack:** React 19, SVG drawn in React, clay WebP through `ClayIcon`, `node --test`, and Playwright (`npm run test:smoke`). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-08-clay-sun-wind-look-design.md`. This plan implements these parts of it:
- §1, "The top of the card: the clay scene";
- §4, "Partner preview";
- Edge cases;
- Build order step 3;
- Testing.

The key's rows come from the stage-2 design, §5. That design is `2026-12-08-hill-three-layers-design.md` in the session notes folder `C:\Users\user\AppData\Roaming\Claude\side-session-notes\local_f9048574-c9a7-479d-9ba6-91011df26758`.

**Who does what:**
- Claude does Tasks 1–6 and 8 on branch `codex/clay-scene`.
- Codex builds the screens in Task 7, from the prompt in that task.
- Shannon merges.

## Global Constraints

- **Look:**
  - Amber and slate, the clay icons, cream tiles (#fbf6ec), Plus Jakarta Sans.
  - Small text is #475569 on cream (#64748b only on white).
  - No text under 12px, at 320 wide too.
- **Gold is for sun only.** Wind never borrows gold.
- **Touch and checks:** 44×44 touch targets. axe 4.14 at 0 violations, including Label in Name.
- **Words for pictures and controls:** every picture has a text alternative that says what the verdict says. Every time control has a value text.
- **Motion:** nothing moves except in answer to the time control. Under reduced motion, no transitions at all.
- **Widths:** 390×844, 320 and desktop. The scene scales with the card's width.
- **First screen:** at 390×844 the venue's name, the verdict and the scene show without scrolling.
- **Rain words, kept from #328:** "Raining" only for rain falling now, "Rain likely" for forecast rain.
- **Honest data:**
  - The buildings are generic drawings. Only the sun's path, the sun times and the stretch are this venue's.
  - Estimates read as estimates.
- **Stack:**
  - SVG drawn in React, plus the clay WebP art as ES-module imports through `ClayIcon`.
  - No new dependency: no canvas, Lottie or 3D.
- **Unchanged areas:**
  - Stay cards, and cards without a day model, keep today's top: `VenueSunNow`, the sentence and the tiles.
  - Don't touch `VenueListCard`, the map lifecycle or Supabase.
- **Before the PR:** `npm test`, `npm run build` and `npm run test:smoke` pass. Then comes a deploy-preview check. Shannon merges.

## Calls this plan makes (please check while reading)

1. **Where the state comes from.** The scene's state is `model.hourStates[selectedHour]`: the same per-hour states the verdict uses (`outdoorHourStates` over the card's live hours), worked out without wind. So a missing wind forecast (#338) still hides the verdict's headline, but no longer blanks the picture.
2. **Title times.**
   - They follow those states.
   - They sharpen to a window's exact minute only when the buildings, not cloud, set the time.
   - They never run past sunset.
   - When cloud ends the sun first, the title says so ("In the sun until 4pm"). The sentence under it is unchanged, per the design, so it still gives the window ("Direct sun here until 7:26pm").
3. **"In shade" on its own.** The title reads just "In shade" when a window is still to come but cloud covers every later sunny hour.
4. **The pill.**
   - It says only "Now" or "2pm". "Raining" and "Rain likely" move into the title.
   - "Raining" needs the card's reading for now (`live.rain`) to say rain is falling.
5. **The heading.** "Today outside" stays for screen readers only, so the region keeps its name. The time label beside it goes.
6. **The time control** keeps `model.spoken` ("2pm: Sunny and calm") as its value text.
7. **Curve stretches** end on whole hours, except where they meet sunrise or sunset.
8. **The sun's place.** The sun sits at the middle of the chosen hour, so it shows in exactly the hours the card calls daylight.
9. **The key's numbers** are the moments panel's own (`clearSkyTotal` with `outdoorDay.totalMinutes`). So "Direct sun" or "Clear-sky sun" agrees with that panel's "on a clear day". With no shade source, the swatches follow the curve's rule, without the year note.
10. **Spot names** in the text alternative:
    - "The rooftop", "The beer garden", "The courtyard";
    - "The outdoor tables" for cafés;
    - "This spot" when no outdoor space is known.

    On the curve the text says "usually". On an unmapped venue it gives the daylight instead.
11. **The wind tile** puts the compass point after the speed: "Wind · 12 km/h SW".
12. **The not-mapped note** says "picture" in place of "hill".
13. **Styles** go in `ClayScene.css` and `OutsideToday.css`. That follows the repo's component-CSS pattern (as `WindToday.css` did in step 1), not the design's `src/index.css`.
14. **Left for step 5's clean-up:** `outsideHill.js`, its test and the hill-only `DayChart` parts stay for now.

## Review Focus

These are the cases most likely to break for a real guest. Each one is pinned by a test in the task that owns it.

1. **Live now against the hour's average.**
   - The case: in a window at 2:10pm, in an hour that averages part sun.
   - Expected: the scene, the title, the track and the verdict all say sun.
   - Pinned by: Task 1, "now follows the card's live reading", and Task 5, "gives now the card's live reading".
2. **One minute for one moment.**
   - Expected: the title, the end labels and the text alternative print the same minute as the sentence under the scene (`venueHour`, seconds dropped).
   - Pinned by: Task 2, "prints the same minute as the sun sentence".
3. **Before sunrise and after dark.**
   - Expected: no sun on the path, and the moon shows. The title names sunrise or says "After dark". The track's ends are slate.
   - Pinned by: Tasks 4 and 5.
4. **Two windows at 320.**
   - Expected: end labels never overlap, and none goes under 12px.
   - Pinned by: Task 2's collision rule, and Task 8's preview check of Lancemore (dv-17) at 320.
5. **No sun times.**
   - Expected: no path, stretch, labels or daylight row, and nothing throws. The spot, state and title still show.
   - Pinned by: Task 2 (no arc), Task 3 (no daylight row) and Task 5 (`clayScene` survives).

---

## Files

- Modify `src/utils/outsideToday.js` and `src/utils/outsideToday.test.js` (Task 1).
- Create `src/utils/clayScene.js` and `src/utils/clayScene.test.js` (Tasks 2–5).
- Modify `src/utils/partnerSun.js` and `src/utils/partnerSun.test.js` (Task 5).
- Modify `e2e/outside-today.spec.js`, `e2e/venue-sun-consistency.spec.js` and `e2e/partner-preview.spec.js` (Task 6).
- Codex (Task 7):
  - create `src/components/ClayScene.jsx` and `src/components/ClayScene.css`;
  - modify `src/components/OutsideToday.jsx`, `OutsideToday.css`, `VenueCard.jsx`, `VenueCardSections.jsx` and `OwnerDashboard.jsx`.

### Test fixtures for `clayScene.test.js`

Copy these from `src/utils/outsideToday.test.js` lines 9–29: `OFFSET`, `DAY` ('2026-11-12'), `TZ`, `at`, `VENUE`, `hourlyBlock`, `forecastAt` and `rowsFor`. The fixture's sunrise is 6:02am and its sunset 8:05pm. Then add:

```js
const MELBOURNE = { lat: -37.8136, lng: 144.9631, timeZone: TZ };
const WINDOWS = [{ start: at(9, 15), end: at(13, 40) }, { start: at(15, 5), end: at(19, 26) }];
const DAYS = {
    clear: hourlyBlock(),
    cloudy: hourlyBlock({ cloud: hour => (hour >= 11 && hour < 16 ? 70 : 10) }),
    rain: hourlyBlock({ rainChance: hour => (hour >= 12 && hour < 17 ? 90 : 5) }),
};
const dayModel = ({ now = 14, pick = null, windows = null, live = null, cloud, rainChance, hourly = hourlyBlock({ cloud, rainChance }) } = {}) =>
    outsideToday({ forecast: forecastAt(now, hourly), shade: shadeByHour({ windows, timeZone: TZ }), windRows: rowsFor(hourly), live,
        selectedMinutes: pick == null ? null : pick * 60 });
// A bare model for helpers that read only a few fields.
const model = (overrides = {}) => ({ shadeSource: 'windows', sunriseHour: 6 + 2 / 60, sunsetHour: 20 + 5 / 60, selectedHour: 14,
    isNow: true, timeLabel: '2pm', lanes: [], hourStates: Array(24).fill(null), raining: false, ...overrides });
const round = spans => spans.map(([a, b]) => [+a.toFixed(4), +b.toFixed(4)]);
```

---

### Task 1: The day model carries the scene's per-hour facts

**Files:**
- Modify: `src/utils/outsideToday.js`, the `outsideToday` result and its JSDoc, plus a new export.
- Test: `src/utils/outsideToday.test.js`.

**Interfaces:**
- **Produces** these model fields:
  - `hourStates: Array<'sun'|'part'|'shade'|'cloud'|'rain'|'dawn'|'dark'|null>`: 24 entries, indexed by local hour.
  - `raining: boolean`.
  - `readout.windFrom: number|null` (degrees).
  - `readout.windPoint: string|null` (for example 'SW').
- **Produces** `cardSunSentence(model, nowSentence) → string`.
- `lanes[].sun` is unchanged. It stays the forecast-only state that the list strip uses.

- [ ] **Step 1: Write the failing tests.** Add a `describe('the hour states the scene draws')` block. Use the file's own fixtures, and define `WINDOWS` and `DAYS` at the top of the block, copied from "Test fixtures for `clayScene.test.js`" above.

```js
it('hourStates matches the verdict for every hour of a clear, a cloudy and a rain day', () => {
    for (const [name, hourly] of Object.entries(DAYS)) for (let hour = 0; hour < 24; hour += 1) {
        const model = outsideToday({ forecast: forecastAt(5, hourly), shade: shadeByHour({ windows: WINDOWS, timeZone: TZ }),
            windRows: rowsFor(hourly), selectedMinutes: hour * 60 });
        if (model.verdict) assert.equal(model.hourStates[hour], model.verdict.state, `${name} ${hour}`);
    }
});
it("now follows the card's live reading, while the lane keeps the hour's average", () => {
    const model = outsideToday({ forecast: forecastAt(14, hourlyBlock()), windRows: rowsFor(hourlyBlock()), live: { sunKind: 'sun' },
        shade: shadeByHour({ windows: [{ start: at(12, 1), end: at(14, 30) }], timeZone: TZ }) });
    assert.equal(lane(model, 14).sun, 'part');
    assert.equal(model.hourStates[14], 'sun');
    assert.equal(model.verdict.state, 'sun');
});
it('a missing wind forecast leaves the verdict out but keeps the hour state', () => {
    const model = outsideToday({ forecast: forecastAt(14, hourlyBlock()), windRows: [], selectedMinutes: 15 * 60,
        shade: shadeByHour({ windows: WINDOWS, timeZone: TZ }) });
    assert.equal(model.verdict, null);
    assert.equal(model.hourStates[15], 'sun');
});
it('raining is only rain falling in the reading now', () => {
    const hourly = hourlyBlock({ rainChance: hour => (hour === 11 || hour === 13 ? 95 : 5) });
    const make = (live, pick = null) => outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live, selectedMinutes: pick });
    assert.equal(make({ sunKind: 'rain', rain: 'raining' }).raining, true);
    assert.equal(make({ sunKind: 'rain', rain: 'likely' }).raining, false);
    assert.equal(make(null).raining, false);
    assert.equal(make({ sunKind: 'rain', rain: 'raining' }, 13 * 60).raining, false);
});
it('the readout says where the wind comes from', () => {
    const hourly = hourlyBlock({ direction: hour => (hour === 15 ? 225 : 350) });
    const later = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), selectedMinutes: 15 * 60 });
    assert.deepEqual([later.readout.windFrom, later.readout.windPoint], [225, 'SW']);
    const now = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live: { windFrom: 90 } });
    assert.equal(now.readout.windPoint, 'E');
});
```

Add a `describe('cardSunSentence')` block. Its models are `now = outsideToday({ forecast: forecastAt(14, hourlyBlock()), windRows: rowsFor(hourlyBlock()) })`, and `later`, which is the same model with `selectedMinutes: 16 * 60`.

```js
assert.equal(cardSunSentence(now, 'Direct sun here until 7:26pm.'), `Direct sun here until 7:26pm. ${now.verdict.feelsSentence}`);
assert.equal(cardSunSentence(later, 'ignored'), `${later.verdict.sunSentence} ${later.verdict.feelsSentence}`);
assert.equal(cardSunSentence(null, 'Sunny now.'), 'Sunny now.');
assert.equal(cardSunSentence({ ...later, verdict: null }, 'ignored'), 'The forecast does not cover this hour yet.');
```

Also update the existing `deepEqual` on `model.readout` (about line 342): add `windFrom: null, windPoint: null`.

- [ ] **Step 2: Run the tests and watch them fail.**
  - Run: `node --test src/utils/outsideToday.test.js`
  - Expected: FAIL. `hourStates`, `raining` and `windPoint` are undefined, and `cardSunSentence` is not exported.

- [ ] **Step 3: Implement the model additions in `outsideToday`.**
  - **`hourStates`** is `outdoorHourStates` over `withLive`, with the wind fields made neutral exactly as `sunStates` does today. It is null where `isDaylight && !skyKnown`.
  - **`raining`** is `isNow && hourStates[selectedHour] === 'rain' && live?.rain === 'raining'`.
  - **`readout.windFrom`** is `at.windFrom`.
  - **`readout.windPoint`** is `compassPoint(windFrom)` from `comfortDisplay.js`, or null when `windFrom` is null.
  - Update the JSDoc.

- [ ] **Step 4: Implement `cardSunSentence(model, nowSentence)` in `outsideToday.js`.** Move VenueCard's `outsideSentence` expression (VenueCard.jsx, about line 654) into it unchanged. VenueCard switches to it in Task 7.

- [ ] **Step 5: Run the tests and watch them pass.**
  - Run: `node --test src/utils/outsideToday.test.js`, then `npm test`.
  - Expected: PASS, and the suite stays green.

- [ ] **Step 6: Commit.**
  - `git add src/utils/outsideToday.js src/utils/outsideToday.test.js`
  - `git commit -m "Day model: hour states, rain falling now and wind direction for the clay scene"` (plus the trailer)

---

### Task 2: The sun's path, the stretches and their end labels

**Files:**
- Create: `src/utils/clayScene.js`.
- Test: `src/utils/clayScene.test.js`.

**Interfaces:**
- **Consumes:** the model from Task 1; `getSunPositionAt(lat, lng, date) → { altitude (degrees), azimuth }` from `solarCalculator.js`; `venueTimeAt(dayKey, hour, timeZone)` and `venueHour(instant, timeZone)` from `venueTime.js`; `formatHour` and `PART_SUN_FRACTION`.
- **Produces:**
  - `sunArc({ lat, lng, dayKey, timeZone, sunriseHour, sunsetHour, stepMinutes = 15 }) → Array<{ hour, x, y }>`;
  - `sunOnArc(arc, hour) → { x, y } | null`;
  - `arcSlice(arc, start, end) → Array<{ x, y }>`;
  - `sceneStretches(model, { windows, timeZone }) → Array<{ start, end }>` (local decimal hours);
  - `stretchLabels(stretches, model) → Array<{ hour, x, text, edge: 'start'|'end' }>`.

- [ ] **Step 1: Write the failing tests.**

```js
describe('sunArc', () => {
    const peak = (dayKey, sunriseHour, sunsetHour) => Math.max(...sunArc({ ...MELBOURNE, dayKey, sunriseHour, sunsetHour }).map(p => p.y));
    it('rides high in summer and low in winter', () => {
        const summer = peak('2026-12-21', 5.92, 20.7), winter = peak('2026-06-21', 7.57, 17.13);
        assert.ok(summer >= 0.8 && summer <= 0.86, summer);
        assert.ok(winter >= 0.3 && winter <= 0.34, winter);
    });
    it('starts at sunrise and ends at sunset on the horizon', () => {
        const arc = sunArc({ ...MELBOURNE, dayKey: DAY, sunriseHour: 6 + 2 / 60, sunsetHour: 20 + 5 / 60 });
        assert.deepEqual([arc[0].x, arc.at(-1).x, arc.at(-1).hour], [0, 1, 20 + 5 / 60]);
        assert.ok(arc[0].y <= 0.02 && arc.at(-1).y <= 0.02);
    });
    it('has no arc without sun times', () => {
        assert.deepEqual(sunArc({ ...MELBOURNE, dayKey: DAY, sunriseHour: null, sunsetHour: 20 }), []);
    });
});
describe('sunOnArc and arcSlice', () => {
    const arc = sunArc({ ...MELBOURNE, dayKey: '2026-12-21', sunriseHour: 5.92, sunsetHour: 20.7 });
    it('puts the sun on the path at sunrise, noon and sunset, and nowhere at night', () => {
        assert.deepEqual(sunOnArc(arc, 5.92), { x: 0, y: arc[0].y });
        assert.ok(sunOnArc(arc, 13.27).y >= 0.8);          // solar noon, AEDT
        assert.ok(Math.abs(sunOnArc(arc, 20.7).x - 1) < 1e-9);
        assert.equal(sunOnArc(arc, 21.5), null);
        assert.equal(sunOnArc([], 12), null);
    });
    it('slices the path between two hours, with its ends on the path', () => {
        const slice = arcSlice(arc, 12, 13);
        assert.deepEqual([slice[0], slice.at(-1)], [sunOnArc(arc, 12), sunOnArc(arc, 13)]);
        assert.ok(slice.every((point, i) => i === 0 || point.x > slice[i - 1].x));
        assert.deepEqual(arcSlice(arc, 21, 22), []);
    });
});
describe('sceneStretches', () => {
    it('draws one stretch per window', () => {
        const windows = [{ start: at(9), end: at(14) }, { start: at(17), end: at(19) }];
        assert.deepEqual(sceneStretches(model(), { windows, timeZone: TZ }), [{ start: 9, end: 14 }, { start: 17, end: 19 }]);
    });
    it('prints the same minute as the sun sentence, seconds dropped', () => {
        const [stretch] = sceneStretches(model(), { windows: [{ start: at(12, 1), end: new Date(at(19, 26).getTime() + 50_000) }], timeZone: TZ });
        assert.deepEqual([formatHour(stretch.start), formatHour(stretch.end)], ['12:01pm', '7:26pm']);
    });
    it('has no stretch when the buildings block the sun all day', () => {
        assert.deepEqual(sceneStretches(model(), { windows: [], timeZone: TZ }), []);
    });
    it('takes whole hours lit at least 40% from the year-round curve, ending at sunset', () => {
        const share = { 9: 0.5, 10: 1, 11: 1, 12: 1, 13: 1, 14: 0.3, 15: 0.6, 19: 0.9 };
        const lanes = Array.from({ length: 16 }, (_, i) => ({ hour: i + 5, share: share[i + 5] ?? 0 }));
        assert.deepEqual(sceneStretches(model({ shadeSource: 'curve', sunsetHour: 19 + 40 / 60, lanes }), { windows: null, timeZone: TZ }),
            [{ start: 9, end: 14 }, { start: 15, end: 16 }, { start: 19, end: 19 + 40 / 60 }]);
    });
    it('without a shade source the whole daylight is the stretch', () => {
        assert.deepEqual(sceneStretches(model({ shadeSource: null }), { windows: null, timeZone: TZ }), [{ start: 6 + 2 / 60, end: 20 + 5 / 60 }]);
    });
});
describe('stretchLabels', () => {
    const day = model({ sunriseHour: 6, sunsetHour: 20.5 });
    const texts = labels => labels.map(label => `${label.edge} ${label.text}`);
    it('labels both ends of every stretch when they fit', () => {
        assert.deepEqual(texts(stretchLabels([{ start: 9, end: 14 }, { start: 17, end: 19 }], day)), ['start 9am', 'end 2pm', 'start 5pm', 'end 7pm']);
    });
    it('keeps only the first start and the last end when labels would collide at 320', () => {
        assert.deepEqual(texts(stretchLabels([{ start: 9, end: 14 }, { start: 14 + 40 / 60, end: 19 }], day)), ['start 9am', 'end 7pm']);
    });
    it('keeps only the start of a stretch too short for two labels', () => {
        assert.deepEqual(texts(stretchLabels([{ start: 12 + 1 / 60, end: 12 + 40 / 60 }], day)), ['start 12:01pm']);
    });
});
```

- [ ] **Step 2: Run the tests and watch them fail.**
  - Run: `node --test src/utils/clayScene.test.js`
  - Expected: FAIL. The module is not found.

- [ ] **Step 3: Implement the five helpers.**
  - **`sunArc`:**
    - It samples every `stepMinutes` from sunrise, then adds sunset as the last point.
    - `x = (hour − sunrise) / (sunset − sunrise)`; `y` is `altitude / 90` clamped to 0–1, at `venueTimeAt(dayKey, hour, timeZone)`.
    - It returns `[]` when the sun times are missing or not ascending, or when lat or lng isn't finite.
  - **`sunOnArc`** interpolates linearly between arc points by hour. It returns null outside the arc's first and last hour.
  - **`arcSlice`** returns `sunOnArc(start)`, the arc points strictly between, and `sunOnArc(end)`. Both ends are clamped to the arc. It returns `[]` when the slice doesn't overlap the arc.
  - **`sceneStretches`:**
    - Windows: `[venueHour(start), venueHour(end)]` per window, clamped to sunrise and sunset when known, with empty ones dropped.
    - Curve: runs of consecutive lanes with `share >= PART_SUN_FRACTION` become `[first hour, last hour + 1]`, clamped the same way.
    - No source: `[sunrise, sunset]`, or `[]` without sun times.
  - **`stretchLabels`** follows the collision rule in Step 4.

- [ ] **Step 4: Apply the collision rule in `stretchLabels`.** This is the design's rule ("when they'd collide, only the first start and the last end"), sized for the narrowest path, at 320. It returns `[]` without sun times.

```text
LABEL_FIT_WIDTH = 260 px, LABEL_CHAR_PX = 7, LABEL_PAD_PX = 8, LABEL_GAP_PX = 4
x(hour) = (hour − sunrise) / (sunset − sunrise);  width(text) = 7 × text.length + 8
two labels collide when |x1 − x2| × 260 < (width1 + width2) / 2 + 4
labels = every stretch's start and end, in order
if any neighbouring pair collides → labels = [first stretch's start, last stretch's end]
if those two collide → labels = [first stretch's start]
```

- [ ] **Step 5: Run the tests and watch them pass.**
  - Run: `node --test src/utils/clayScene.test.js`
  - Expected: PASS.

- [ ] **Step 6: Commit.**
  - `git add src/utils/clayScene.js src/utils/clayScene.test.js`
  - `git commit -m "Clay scene: the sun's path, the sun stretches and their end labels"`

---

### Task 3: The forecast layers on the stretch, and the key

**Files:**
- Modify: `src/utils/clayScene.js`.
- Test: `src/utils/clayScene.test.js`.

**Interfaces:**
- **Consumes:**
  - Task 2's stretches;
  - `model.lanes[].forecast`: the hour's forecast share, null without a forecast;
  - `formatHour` and `formatDuration`;
  - `totals`, from Task 5's `sceneInputs`: `{ totalMinutes, clearSky, forecastMinutes } | null`.
- **Produces:**
  - `stretchLayers(model, stretches) → { clear: Array<[start, end]>, gold: Array<[start, end]>, sunk: boolean }`;
  - `sceneKey(model, { layers, totals }) → { rows: Array<{ key: 'daylight'|'clear'|'forecast'|'direct', text }>, note: string|null }`.

- [ ] **Step 1: Write the failing tests.**

```js
describe('stretchLayers', () => {
    const lanes = forecast => Array.from({ length: 24 }, (_, hour) => ({ hour, forecast: forecast(hour) }));
    it('a sunny stretch is one unbroken gold line over the clear one', () => {
        const layers = stretchLayers(model({ lanes: lanes(() => 1) }), [{ start: 12 + 1 / 60, end: 19 + 26 / 60 }]);
        assert.deepEqual(round(layers.gold), round([[12 + 1 / 60, 19 + 26 / 60]]));
        assert.deepEqual([round(layers.clear), layers.sunk], [round([[12 + 1 / 60, 19 + 26 / 60]]), false]);
    });
    it('a cloudy hour leaves a centred dash of gold', () => {
        const layers = stretchLayers(model({ lanes: lanes(hour => (hour === 13 ? 0.375 : 1)) }), [{ start: 12, end: 15 }]);
        assert.deepEqual(round(layers.gold), [[12, 13], [13.3125, 13.6875], [14, 15]]);
        assert.equal(layers.sunk, true);
    });
    it('rain keeps the clear line with no gold', () => {
        assert.deepEqual(stretchLayers(model({ lanes: lanes(() => 0) }), [{ start: 12, end: 15 }]), { clear: [[12, 15]], gold: [], sunk: true });
    });
    it('an hour with no forecast gets no gold', () => {
        assert.deepEqual(round(stretchLayers(model({ lanes: lanes(hour => (hour === 12 ? null : 1)) }), [{ start: 12, end: 14 }]).gold), [[13, 14]]);
    });
});
describe('sceneKey', () => {
    const rows = key => key.rows.map(row => `${row.key}: ${row.text}`);
    const daylight = 'daylight: Daylight · 6:02am – 8:05pm';
    const sunny = { clear: [[12, 19]], gold: [[12, 19]], sunk: false };
    const none = { clear: [], gold: [], sunk: false };
    it('a clear day with windows reads Direct sun with the moments total', () => {
        const key = sceneKey(model(), { layers: sunny, totals: { totalMinutes: 445, clearSky: false, forecastMinutes: 445 } });
        assert.deepEqual([rows(key), key.note], [[daylight, 'direct: Direct sun · 7h 25m'], null]);
    });
    it('a cloudy day shows the clear-sky and forecast totals', () => {
        assert.deepEqual(rows(sceneKey(model(), { layers: sunny, totals: { totalMinutes: 445, clearSky: true, forecastMinutes: 360 } })),
            [daylight, 'clear: Clear-sky sun · 7h 25m', 'forecast: Forecast sun · about 6h']);
    });
    it('rain all day reads Forecast sun · none', () => {
        assert.equal(rows(sceneKey(model(), { layers: sunny, totals: { totalMinutes: 445, clearSky: true, forecastMinutes: 0 } })).at(-1), 'forecast: Forecast sun · none');
    });
    it('shade all day reads Clear-sky sun · none, with no forecast row', () => {
        assert.deepEqual(rows(sceneKey(model(), { layers: none, totals: { totalMinutes: 0, clearSky: false, forecastMinutes: null } })),
            [daylight, 'clear: Clear-sky sun · none']);
    });
    it('the year-round curve gets swatches without numbers, and says so', () => {
        const key = sceneKey(model({ shadeSource: 'curve' }), { layers: { ...sunny, sunk: true }, totals: null });
        assert.deepEqual([rows(key), key.note], [[daylight, 'clear: Clear-sky sun', 'forecast: Forecast sun'], 'Building shade here is averaged over the year.']);
    });
    it('an unmapped venue keeps the not-mapped note', () => {
        assert.equal(sceneKey(model({ shadeSource: null }), { layers: sunny, totals: null }).note,
            'The buildings around this venue are not mapped yet, so the picture shows the sky only.');
    });
    it('no sun times, no daylight row', () => {
        assert.deepEqual(rows(sceneKey(model({ shadeSource: null, sunriseHour: null, sunsetHour: null }), { layers: none, totals: null })), []);
    });
});
```

- [ ] **Step 2: Run the tests and watch them fail.**
  - Run: `node --test src/utils/clayScene.test.js`
  - Expected: FAIL. `stretchLayers` and `sceneKey` are not exported.

- [ ] **Step 3: Implement `stretchLayers`.**
  - `clear` is the stretches as pairs.
  - For each stretch, take each hour `h` it overlaps:
    - its part of the hour is `[a, b] = [max(start, h), min(end, h + 1)]`;
    - `f = lane(h)?.forecast ?? 0`;
    - with `f >= 1`, the piece is `[a, b]`;
    - with `f > 0`, it is `(b − a) × f` long, centred in `[a, b]`.
  - Merge pieces whose gap is under 1e-9.
  - `sunk` is true when any part has `f < 1`.

- [ ] **Step 4: Implement `sceneKey`.** Its rows and words are stage-2 §5, word for word.
  - **Daylight row:** `Daylight · ${formatHour(sunrise)} – ${formatHour(sunset)}` when both sun times are known.
  - **With totals** (the windows source):
    - `totalMinutes === 0` → `Clear-sky sun · none`, with no other row;
    - `clearSky` → `Clear-sky sun · ${formatDuration(totalMinutes)}`, then either `Forecast sun · about ${formatDuration(forecastMinutes)}` or `Forecast sun · none` when it's 0;
    - otherwise `Direct sun · ${formatDuration(totalMinutes)}`.
  - **Without totals:** no rows when `layers.clear` is empty. Otherwise `layers.sunk` decides between `Clear-sky sun` plus `Forecast sun`, and `Direct sun`.
  - **`note`:**
    - curve → `Building shade here is averaged over the year.`;
    - no source → the not-mapped sentence in the test;
    - windows → null.

- [ ] **Step 5: Run the tests and watch them pass.**
  - Run: `node --test src/utils/clayScene.test.js`
  - Expected: PASS.

- [ ] **Step 6: Commit.**
  - `git add src/utils/clayScene.js src/utils/clayScene.test.js`
  - `git commit -m "Clay scene: forecast gold on the sun stretch, and the key"`

---

### Task 4: How the hour looks, its title and the scene's text alternative

**Files:**
- Modify: `src/utils/clayScene.js`.
- Test: `src/utils/clayScene.test.js`.

**Interfaces:**
- **Consumes:**
  - `model.hourStates`, `model.raining`, `model.lanes[].sky`, `selectedHour`, `isNow`, `timeLabel`, `sunriseHour` and `sunsetHour`;
  - Task 2's `sunOnArc` and stretches.
- **Produces:**
  - `sceneLook(model, { arc })`, which returns:
    - `state`: one of the seven states, or `'unknown'`;
    - `phase: 'night'|'dawn'|'morning'|'day'|'evening'`;
    - `skyIcons: string[]`;
    - `light: 'full'|'half'|'shadow'|'none'`;
    - `muted`, `dim` and `stars` (booleans);
    - `sun: {x,y}|null`.
  - `sceneTitle(model, { stretches }) → { text, spoken } | null`.
  - `sceneLabel(model, { spot, title, stretches }) → string`.

- [ ] **Step 1: Write the failing tests.**

```js
describe('sceneLook', () => {
    const arc = sunArc({ ...MELBOURNE, dayKey: DAY, sunriseHour: 6 + 2 / 60, sunsetHour: 20 + 5 / 60 });
    const look = (state, hour = 14) => sceneLook(model({ selectedHour: hour, hourStates: Object.assign(Array(24).fill(null), { [hour]: state }) }), { arc });
    const pick = ({ skyIcons, light, muted, dim, stars }) => ({ skyIcons, light, muted, dim, stars });
    it('draws each state as the design table says', () => {
        assert.deepEqual(pick(look('sun')), { skyIcons: ['sun'], light: 'full', muted: false, dim: false, stars: false });
        assert.deepEqual(pick(look('part')), { skyIcons: ['sun'], light: 'half', muted: false, dim: false, stars: false });
        assert.deepEqual(pick(look('shade')), { skyIcons: ['sun'], light: 'shadow', muted: true, dim: false, stars: false });
        assert.deepEqual(pick(look('cloud')), { skyIcons: ['sun', 'cloud'], light: 'none', muted: false, dim: false, stars: false });
        assert.deepEqual(pick(look('rain')), { skyIcons: ['rain'], light: 'none', muted: true, dim: false, stars: false });
        assert.deepEqual(pick(look('dawn', 5)), { skyIcons: ['night'], light: 'none', muted: false, dim: true, stars: false });
        assert.deepEqual(pick(look('dark', 21)), { skyIcons: ['night'], light: 'none', muted: false, dim: true, stars: true });
        assert.deepEqual([look(null).state, pick(look(null))], ['unknown', { skyIcons: [], light: 'none', muted: false, dim: false, stars: false }]);
    });
    it('puts the sun mid-hour on the path, and none before sunrise or after dark', () => {
        assert.deepEqual(look('sun').sun, sunOnArc(arc, 14.5));
        assert.deepEqual([look('dawn', 5).sun, look('dark', 21).sun], [null, null]);
    });
    it('colours the sky by the hour', () => {
        assert.deepEqual([look('sun', 6), look('sun', 12), look('sun', 19), look('dawn', 5), look('dark', 21)].map(l => l.phase),
            ['morning', 'day', 'evening', 'dawn', 'night']);
    });
    it("matches the verdict's state for every hour of a clear, a cloudy and a rain day", () => {
        for (const [name, hourly] of Object.entries(DAYS)) for (let hour = 0; hour < 24; hour += 1) {
            const day = dayModel({ hourly, now: 5, pick: hour, windows: WINDOWS });
            if (day.verdict) assert.equal(sceneLook(day, { arc: [] }).state, day.verdict.state, `${name} ${hour}`);
        }
    });
});
describe('sceneTitle', () => {
    const noon = [{ start: at(12, 1), end: at(19, 26) }];
    const title = options => {
        const day = dayModel(options);
        return sceneTitle(day, { stretches: sceneStretches(day, { windows: options.windows ?? null, timeZone: TZ }) })?.text ?? null;
    };
    it('in the sun until the window ends, to the minute', () => assert.equal(title({ now: 14, windows: noon }), 'In the sun until 7:26pm'));
    it("cloud ends the sun at its hour, not at the window's", () =>
        assert.equal(title({ now: 14, windows: noon, cloud: hour => (hour >= 16 ? 70 : 10) }), 'In the sun until 4pm'));
    it('part sun until the hour changes', () =>
        assert.equal(title({ now: 14, windows: [{ start: at(14, 30), end: at(19, 26) }] }), 'Part sun until 3pm'));
    it('in shade · sun from the window start, to the minute', () => assert.equal(title({ now: 10, windows: noon }), 'In shade · sun from 12:01pm'));
    it('sun from waits for the cloud to clear', () =>
        assert.equal(title({ now: 10, windows: [{ start: at(14, 30), end: at(19, 26) }], cloud: hour => (hour === 14 ? 70 : 10) }), 'In shade · sun from 3pm'));
    it('in shade for the rest of the day once the last window has passed', () =>
        assert.equal(title({ now: 19, windows: [{ start: at(12, 1), end: at(18, 10) }] }), 'In shade for the rest of the day'));
    it('just In shade when cloud hides the rest of the window', () =>
        assert.equal(title({ now: 10, windows: noon, cloud: hour => (hour >= 12 ? 100 : 10) }), 'In shade'));
    it('cloudy · sun from the clearing hour, or just Cloudy', () => {
        assert.equal(title({ now: 13, cloud: hour => (hour === 13 ? 70 : 10) }), 'Cloudy · sun from 2pm');
        assert.equal(title({ now: 13, cloud: hour => (hour >= 13 ? 100 : 10) }), 'Cloudy');
    });
    it('raining only for rain falling now, rain likely otherwise', () => {
        const rain = { now: 11, rainChance: hour => (hour === 11 || hour === 13 ? 95 : 5) };
        assert.equal(title({ ...rain, live: { sunKind: 'rain', rain: 'raining' } }), 'Raining');
        assert.equal(title({ ...rain, live: { sunKind: 'rain', rain: 'likely' } }), 'Rain likely');
        assert.equal(title({ ...rain, pick: 13 }), 'Rain likely');
    });
    it('names sunrise before dawn and says after dark at night', () => {
        assert.deepEqual([title({ now: 5 }), title({ now: 21 })], ['Before sunrise · sunrise 6:02am', 'After dark']);
    });
    it('never names a time past sunset', () => {
        const hourStates = Array.from({ length: 24 }, (_, hour) => (hour < 6 ? 'dawn' : hour <= 19 ? 'sun' : 'dark'));
        const lanes = Array.from({ length: 24 }, (_, hour) => ({ hour, sky: hour >= 6 && hour <= 19 ? 'sun' : 'night' }));
        assert.equal(sceneTitle(model({ shadeSource: null, sunsetHour: 19 + 40 / 60, hourStates, lanes }), { stretches: [] }).text, 'In the sun until 7:40pm');
    });
    it('agrees with the verdict, hour by hour, on a clear, a cloudy and a rain day', () => {
        const words = { sun: /^In the sun/, part: /^Part sun/, shade: /^In shade/, cloud: /^Cloudy/, rain: /^Rain/, dawn: /^Before sunrise/, dark: /^After dark$/ };
        for (const [name, hourly] of Object.entries(DAYS)) for (let hour = 0; hour < 24; hour += 1) {
            const day = dayModel({ hourly, now: 5, pick: hour, windows: WINDOWS });
            if (day.verdict) assert.match(sceneTitle(day, { stretches: sceneStretches(day, { windows: WINDOWS, timeZone: TZ }) }).text, words[day.verdict.state], `${name} ${hour}`);
        }
    });
});
describe('sceneLabel', () => {
    const label = (options, spot) => {
        const day = dayModel(options);
        const stretches = sceneStretches(day, { windows: options.windows ?? null, timeZone: TZ });
        return sceneLabel(day, { spot, title: sceneTitle(day, { stretches }), stretches });
    };
    const courtyard = { icon: 'courtyard-terrace', name: 'The courtyard' };
    const spot = { icon: 'pub', name: 'This spot' };
    it("says the hour, its state and the day's sun times", () =>
        assert.equal(label({ now: 11, pick: 14, windows: [{ start: at(12, 1), end: at(19, 26) }] }, courtyard),
            'The courtyard at 2pm: in the sun until 7:26pm. Sun reaches it from 12:01pm to 7:26pm today.'));
    it('names no space when none is known, and joins two windows', () =>
        assert.equal(label({ now: 8, windows: WINDOWS }, spot),
            'This spot now: in shade, sun from 9:15am. Sun reaches it from 9:15am to 1:40pm and from 3:05pm to 7:26pm today.'));
    it('says when no sun reaches it today', () =>
        assert.equal(label({ now: 14, windows: [] }, courtyard), 'The courtyard now: in shade for the rest of the day. No sun reaches it today.'));
    it('an unmapped venue gives the daylight', () =>
        assert.equal(label({ now: 14 }, spot), 'This spot now: in the sun until 8:05pm. Daylight from 6:02am to 8:05pm today.'));
});
```

- [ ] **Step 2: Run the tests and watch them fail.**
  - Run: `node --test src/utils/clayScene.test.js`
  - Expected: FAIL. The three helpers are not exported.

- [ ] **Step 3: Implement `sceneLook`.**
  - **`state`** is `hourStates[selectedHour] ?? 'unknown'`.
  - **`phase`:**
    - dark → night, and dawn → dawn;
    - otherwise, with sun times, the hour's middle `t = selectedHour + 0.5` decides: `t < sunrise + 1` → morning, `t >= sunset − 1.5` → evening, else day;
    - without sun times, day.
  - **`skyIcons`, `light`, `muted`, `dim` and `stars`** are exactly as the test's table.
  - **`sun`** is `sunOnArc(arc, selectedHour + 0.5)`, and null for dawn and dark.

- [ ] **Step 4: Implement `sceneTitle`.** The tests don't fix this algorithm on their own, so here it is:

```text
h = selectedHour; state = hourStates[h]; null → return null; "later" = hours h+1 … 23
skyAt(x) = lanes.find(lane => lane.hour === Math.floor(x))?.sky
sharpen(H, edge):  // edge 'end' for "until", 'start' for "from"
  among stretches with end > h (edge 'end') or start > h (edge 'start'), in order, take the first whose
  stretch[edge] = B has |B − H| < 1 and skyAt(B) is 'sun' or 'night'; return B, else H
cap(T) = sunsetHour == null ? T : min(T, sunsetHour)
sun|part:    change = first later hour whose state ≠ state
             (sun ? 'In the sun' : 'Part sun') + (change == null ? '' : ` until ${formatHour(cap(sharpen(change, 'end')))}`)
shade|cloud: next = first later hour whose state is sun or part
             next  → `${shade ? 'In shade' : 'Cloudy'} · sun from ${formatHour(sharpen(next, 'start'))}`
             shade → stretches.some(s => s.end > h + 1) ? 'In shade' : 'In shade for the rest of the day'
             cloud → 'Cloudy'
rain:   raining ? 'Raining' : 'Rain likely'
dawn:   sunriseHour == null ? 'Before sunrise' : `Before sunrise · sunrise ${formatHour(sunriseHour)}`
dark:   'After dark'
spoken = text with ' · ' replaced by ', '
```

- [ ] **Step 5: Implement `sceneLabel`.** It returns `${spot.name} ${isNow ? 'now' : `at ${timeLabel}`}: ${title ? lowerFirst(title.spoken) : 'no forecast for this hour yet'}.` followed by a space and the "reach" sentence, when there is one. The reach sentence joins its parts as "A", "A and B" or "A, B and C". Each part is `from ${formatHour(start)} to ${formatHour(end)}`.

  | Shade source | Stretches | Reach sentence |
  |---|---|---|
  | windows | some | `Sun reaches it {parts} today.` |
  | windows | none | `No sun reaches it today.` |
  | curve | some | `Sun usually reaches it {parts}.` |
  | curve | none | `Sun rarely reaches it.` |
  | none, with sun times | – | `Daylight from {sunrise} to {sunset} today.` |
  | none, without sun times | – | (none) |

- [ ] **Step 6: Run the tests and watch them pass.**
  - Run: `node --test src/utils/clayScene.test.js`
  - Expected: PASS.

- [ ] **Step 7: Commit.**
  - `git add src/utils/clayScene.js src/utils/clayScene.test.js`
  - `git commit -m "Clay scene: each hour's look, title and text alternative"`

---

### Task 5: The track, the spot, the scene in one object, and the partner Sun tab

**Files:**
- Modify: `src/utils/clayScene.js` and `src/utils/partnerSun.js`.
- Test: `src/utils/clayScene.test.js` and `src/utils/partnerSun.test.js`.

**Interfaces:**
- **Consumes:** Tasks 1–4; `venueSunCardType`, `venueIconName` and `clearSkyTotal`.
- **Produces:**
  - `sceneTrack(model) → Array<{ hour, tone: 'night'|'day'|'sun'|'part' }>`, one entry per lane;
  - `sceneSpot(venue) → { icon, name }`;
  - `sceneInputs({ venue, lat, lng, daily, forecast, dayKey, timeZone }) → { spot, lat, lng, windows, totals, dayKey, timeZone }`;
  - `clayScene(model, inputs)`, which returns null when `model` is null, and otherwise:
    - the `sceneLook` fields;
    - the drawing: `path: Array<{x,y}>`, `clear: Array<Array<{x,y}>>`, `gold: Array<Array<{x,y}>>` and `ends: Array<{x, y, text, edge}>`;
    - the words: `title`, `label` and `key`;
    - the rest: `track`, `spot` and `source`.
  - `partnerDayModel(...)` also returns `scene` and `sentence`.

- [ ] **Step 1: Write the failing tests** in `clayScene.test.js`.

```js
describe('sceneTrack', () => {
    it('colours the day: night, daylight, sun and part sun', () => {
        const tone = Object.fromEntries(sceneTrack(dayModel({ now: 14, windows: [{ start: at(12, 1), end: at(19, 26) }] })).map(t => [t.hour, t.tone]));
        assert.deepEqual([tone[5], tone[10], tone[12], tone[19], tone[20]], ['night', 'day', 'sun', 'part', 'night']);
    });
    it("gives now the card's live reading", () => {
        const day = dayModel({ now: 14, windows: [{ start: at(12, 1), end: at(14, 30) }], live: { sunKind: 'sun' } });
        assert.equal(sceneTrack(day).find(t => t.hour === 14).tone, 'sun');
    });
});
describe('sceneSpot', () => {
    const bar = typeLabel => ({ typeCategory: 'Bar', typeLabel });
    it("draws the venue type's outdoor space", () => {
        assert.deepEqual(['Rooftop Bar', 'Beer Garden', 'Courtyard Bar', 'Cafe'].map(label => sceneSpot(bar(label))), [
            { icon: 'rooftop-terrace', name: 'The rooftop' }, { icon: 'beer-garden', name: 'The beer garden' },
            { icon: 'courtyard-terrace', name: 'The courtyard' }, { icon: 'balcony-coffee', name: 'The outdoor tables' }]);
    });
    it("falls back to the venue's own icon as This spot", () => {
        const pub = bar('Classic Pub');
        assert.deepEqual(sceneSpot(pub), { icon: venueIconName(pub), name: 'This spot' });
    });
});
describe('clayScene', () => {
    const venue = { typeCategory: 'Bar', typeLabel: 'Courtyard Bar' };
    const daily = { windows: [{ start: at(12, 1), end: at(19, 26) }], totalMinutes: 445 };
    const inputs = (extra = {}) => sceneInputs({ venue, lat: MELBOURNE.lat, lng: MELBOURNE.lng, daily, forecast: forecastAt(11, DAYS.clear), dayKey: DAY, timeZone: TZ, ...extra });
    it('puts a clear courtyard afternoon together', () => {
        const scene = clayScene(dayModel({ now: 11, pick: 14, windows: daily.windows }), inputs());
        assert.deepEqual([scene.state, scene.title.text, scene.gold.length], ['sun', 'In the sun until 7:26pm', 1]);
        assert.deepEqual(scene.ends.map(end => end.text), ['12:01pm', '7:26pm']);
        assert.match(scene.label, /^The courtyard at 2pm: in the sun until 7:26pm\./);
        assert.deepEqual(scene.key.rows.map(row => row.key), ['daylight', 'direct']);
    });
    it('has no scene without a day model, and survives a day with no sun times', () => {
        assert.equal(clayScene(null, inputs()), null);
        const scene = clayScene({ ...dayModel({ now: 14 }), sunriseHour: null, sunsetHour: null }, inputs({ daily: null, forecast: null }));
        assert.deepEqual([scene.path, scene.gold, scene.ends, scene.sun, scene.title.text], [[], [], [], null, 'In the sun until 8pm']);
    });
});
```

In `partnerSun.test.js`, use its fixtures (`VENUE`, `CLEAR`, `OPEN`, `at`), and import `cardSunSentence` from `outsideToday.js` and `sunSentence` from `venueSun.js`:

```js
it("the Sun tab gets the guest card's scene and sentence", () => {
    const day = partnerDayModel({ venue: VENUE, weather: CLEAR, horizon: OPEN, now: at(14) });
    assert.equal(day.scene.state, day.model.hourStates[day.model.selectedHour]);
    assert.equal(day.sentence, cardSunSentence(day.model, day.summary?.sentence ?? sunSentence(day.forecast)));
});
```

- [ ] **Step 2: Run the tests and watch them fail.**
  - Run: `node --test src/utils/clayScene.test.js src/utils/partnerSun.test.js`
  - Expected: FAIL. The helpers are not exported, and `day.scene` is undefined.

- [ ] **Step 3: Implement the four `clayScene.js` exports.**
  - **`sceneTrack`:**
    - for each lane: dark or dawn → night; sun → sun; part → part;
    - shade, cloud or rain → day;
    - a null state → night when `lane.sky === 'night'`, else day.
  - **`sceneSpot`** maps `venueSunCardType` → icon and name as the test says. It falls back to `venueIconName(venue)` with "This spot".
  - **`sceneInputs`:**
    - `windows` is `daily?.windows ?? null`.
    - `totals` is null without windows. Otherwise it is `{ totalMinutes: Math.round(daily.totalMinutes ?? 0), ...clearSkyTotal({ totalMinutes: daily.totalMinutes, windows, forecast, timeZone }) }`, the moments panel's own call.
  - **`clayScene`:**
    - It builds `sunArc` from `inputs` and the model's sun times, then the stretches, layers, look, title, label and key.
    - `path` is the arc's points.
    - `clear` and `gold` are `arcSlice` of each span, with empty slices dropped.
    - `ends` are `stretchLabels` placed with `sunOnArc`; a label off the arc is dropped.

- [ ] **Step 4: Add `scene` and `sentence` to `partnerDayModel` in `partnerSun.js`.**
  - `scene: model ? clayScene(model, sceneInputs({ venue, lat, lng, daily, forecast, dayKey, timeZone })) : null`
  - `sentence: model ? cardSunSentence(model, summary?.sentence ?? sunSentence(forecast)) : null`
  - Import `sunSentence` from `venueSun.js`. Update the JSDoc.

- [ ] **Step 5: Run the tests and watch them pass.**
  - Run: `node --test src/utils/clayScene.test.js src/utils/partnerSun.test.js`, then `npm test`.
  - Expected: PASS, and the whole suite is green.

- [ ] **Step 6: Commit.**
  - `git add src/utils/clayScene.js src/utils/clayScene.test.js src/utils/partnerSun.js src/utils/partnerSun.test.js`
  - `git commit -m "Clay scene: track, spot and one scene object; the partner Sun tab gets it too"`

---

### Task 6: Move the browser checks to the scene (they fail until Task 7)

**Files:** `e2e/outside-today.spec.js`, `e2e/venue-sun-consistency.spec.js` and `e2e/partner-preview.spec.js`.

**Interfaces:** the selectors below are the contract with Task 7.

| Selector | What carries it |
|---|---|
| `[data-clay-scene]` | the scene; `role="img"`, `aria-label` = `scene.label`, `data-scene-state`, `data-scene-phase` |
| `[data-scene-icon="<name>"]` | each sky icon |
| `[data-scene-spot]` | the spot icon |
| `[data-scene-clear]`, `[data-scene-gold]` | the stretch layers |
| `[data-scene-end="start\|end"]` | the end labels |
| `[data-scene-pill]` | "Now" or "2pm" |
| `[data-scene-title]` | the title |
| `[data-scene-sentence]` | the sentence |
| `[data-scene-ticks] > span` | the hour labels under the time control |
| `[data-scene-key] li[data-key-row]` | the key's rows |
| `[data-wind-from]` | the wind tile, when the direction is known |

- [ ] **Step 1: Make the replacements.**

| Where | Was | Becomes |
|---|---|---|
| outside-today :140 | sun tile `dd` `/^Sun until 7:\d{2}pm$/` | `[data-scene-title]` `/^In the sun until 7:\d{2}pm$/` |
| outside-today :145, :173 | `.ss-venue-sun-sentence` | `[data-scene-sentence]`, same patterns |
| outside-today :152–155 | hill path; `[data-hill-pill]` "Now"; `[data-hill-icon="sun"]`; `[data-hill-blocked]` 0 | `[data-clay-scene]` with `data-scene-state` "sun"; `[data-scene-pill]` "Now"; `[data-scene-icon="sun"]` visible; `[data-scene-gold]` count ≥ 1 |
| outside-today :170, :172 | pill "4pm"; sun tile count 0 | `[data-scene-pill]` "4pm"; sun tile count 0 |
| outside-today :185 | sun tile visible after "Back to now" | `[data-scene-pill]` "Now" and `[data-scene-title]` `/^In the sun until/` |
| outside-today :193–199 | tile "Raining"; pill "Now · raining"; blocked 1; rain icon; no sun icon | title "Raining"; pill "Now"; state "rain"; `[data-scene-icon="rain"]` visible; `[data-scene-icon="sun"]` 0; `[data-scene-gold]` 0 |
| outside-today :215 | pill "Now · rain likely" | title "Rain likely", pill "Now"; the fit check moves to the title |
| outside-today :249–251 | tile `/^Sun until/`; hill 1 | title `/^In the sun until/`; state "sun" |
| outside-today :271 | tile "Sun has set" | title "After dark"; state "dark"; phase "night" |
| outside-today :295–299 | hill 1; legend "Shade"; the verdict guessed from the tile | `[data-scene-clear]` ≥ 1; `[data-scene-key] [data-key-row="daylight"]` visible; `[data-outside-verdict]`'s state equals `[data-clay-scene]`'s `data-scene-state` |
| outside-today helpers | `attachHillScreenshot` | `attachSceneScreenshot`, same body |
| consistency :75–77 | `/^Sun until\|^Sun returns\|^Shaded now\|^No more sun/`; `/^Sun up /`; `/^Sun has set$/` | `/^In the sun until\|^Part sun until\|^In shade/`; `/^Before sunrise · sunrise \d/`; `/^After dark$/` |
| consistency :82–84 | tile `dd` and its `img` src | `[data-scene-title]`; first `[data-scene-icon]` has `data-scene-icon` = the case's icon |
| consistency :100–102 | "Raining" and the rain `img` | title "Raining"; `[data-scene-icon="rain"]` visible |
| consistency :139–140 | `/^Sun from \d\|^Sun until \d/` | `/^In the sun until \d\|^Part sun until \d\|^In shade · sun from \d/` |
| consistency :145 | scroll anchor `[aria-label="Current venue conditions"]` | `[data-scene-title]` |
| consistency :164, :177 | `/^Sun until 7:\d{2}pm$/`; `/^Sun from 1[12]:\d{2}(am\|pm)$\|^Sun until \d/` | `/^In the sun until 7:\d{2}pm$/`; `/^In shade · sun from 1[12]:\d{2}(am\|pm)$\|^(In the sun\|Part sun) until \d/` |
| partner-preview :188 | `[data-hill-pill]` | `[data-scene-pill]`, and `[data-clay-scene]` visible |

- [ ] **Step 2: Add three checks to `outside-today.spec.js`.**
  1. **"the first screen shows the name, the verdict and the scene at 390×844":**
     - Boot at `melbourne(11)` and open the venue.
     - The `h2`, `[data-outside-verdict]` and `[data-clay-scene]` each pass `toBeInViewport()`, the scene with `{ ratio: 1 }`.
  2. **"the scene's text alternative says what the title says":**
     - `card.getByRole('img', { name: /now: in the sun until 7:\d{2}pm\./ })` is visible.
     - Its time equals the one in `[data-scene-title]`.
  3. **In the stay-card describe:** `[data-clay-scene]` has count 0.

- [ ] **Step 3: Run the specs and watch them fail.**
  - Run: `npx playwright test e2e/outside-today.spec.js e2e/venue-sun-consistency.spec.js e2e/partner-preview.spec.js`
  - Expected: FAIL on the `data-scene-*` selectors. The screens come in Task 7.

- [ ] **Step 4: Commit.**
  - `git add e2e/outside-today.spec.js e2e/venue-sun-consistency.spec.js e2e/partner-preview.spec.js`
  - `git commit -m "e2e: check the clay scene in place of the hill (screens follow)"`
  - Then push the branch for Codex: `git push -u origin codex/clay-scene`.

---

### Task 7: The screens (Codex)

- [ ] **Step 1: Save the prompt below.** Write it to `codex-prompt-clay-scene.md` in the session notes folder. Hand it to Shannon for Codex.

```markdown
Build restyle step 3, the clay scene, on branch codex/clay-scene (pull it first). Read
docs/superpowers/specs/2026-12-08-clay-sun-wind-look-design.md §1 and §4, and
docs/superpowers/plans/2026-12-09-clay-scene.md ("Calls this plan makes", Task 6's selector table and this task).
The logic is done and tested:
- clayScene() and sceneInputs() in src/utils/clayScene.js;
- the day model's hourStates, raining and readout.windPoint;
- cardSunSentence().
Don't change those; if one looks wrong, say so in your summary.

1. src/components/ClayScene.jsx and ClayScene.css. Props: { scene }, the result of clayScene().
   - The root is <div role="img" aria-label={scene.label} data-clay-scene data-scene-state={scene.state}
     data-scene-phase={scene.phase}>. Everything inside is aria-hidden.
   - The frame is 358×272 at 390 wide, rounded, scaling with the card. Starting geometry in that frame:
     X = 18 + x·322, Y = 210 − y·170.
   - Sky by scene.phase:
     - dawn: dimmed navy, warm at the horizon;
     - morning: peach;
     - day: warm cream;
     - evening: apricot;
     - night: navy, with stars when scene.stars.
   - Lines, from back to front:
     - scene.path: dotted;
     - scene.clear: pale hatched lines [data-scene-clear];
     - scene.gold: gold lines [data-scene-gold].
   - Sky icons: scene.skyIcons, drawn back to front at scene.sun, each a ClayIcon with
     data-scene-icon={name}. When scene.sun is null (dawn, dark), the moon sits at a fixed spot, low at dawn.
   - Buildings: generic cream clay blocks left and right, with windows, on a ground band. Never this venue's skyline.
   - The spot: ClayIcon scene.spot.icon, about 172px wide at 390, on the ground in the middle,
     data-scene-spot={scene.spot.icon}.
     - scene.muted → the spot is drawn muted.
     - scene.light: full → a soft beam from the sun to the spot, plus a gold pool; half → both at half strength;
       shadow → a slate shadow under the spot; none → neither.
     - scene.dim → the whole scene dims.
   - Gold appears only on the gold lines, the beam and the pool.
   - scene.ends: HTML labels (not scaled SVG text), at least 12px at every width, inside the frame,
     data-scene-end={edge}.
2. src/components/OutsideToday.jsx (and OutsideToday.css). New props: scene and sentence. In order:
   a. the h3 "Today outside", visually hidden (it still names the region); the time-label span goes;
   b. <ClayScene scene={scene} />;
   c. the dark pill [data-scene-pill] ("Now", or model.timeLabel); the bold title [data-scene-title]
      (scene.title.text, left out when null); then <p data-scene-sentence>{sentence}</p>;
   d. the time control:
      - DayChartSlider's behaviour and name: label "Time of day", value text model.spoken;
      - a track coloured from scene.track: night slate, day cream, sun gold, part pale gold;
      - a 30px thumb in a 44px-tall control;
      - hour labels under it for the hours divisible by 3 in model.range ([data-scene-ticks] > span).
      WindToday's "Wind hour" slider must look and behave exactly as it does today.
   e. the key, <ul data-scene-key> with <li data-key-row={row.key}> per scene.key.rows:
      - swatches: clear → pale hatch; forecast and direct → gold; daylight → none;
      - the existing "Back to now" button beside it;
      - then scene.key.note in <p className="ss-outside__note"> when set;
   f. children (the tiles).
   Remove OutsideHillChart from this file; leave outsideHill.js and DayChart's hill parts alone (step 5).
   Drop the sky prop if nothing needs it any more, in both callers.
3. src/components/VenueCard.jsx:
   - outsideSentence = cardSunSentence(outside, sunNowSentence).
   - scene = useMemo(() => clayScene(outside, sceneInputs({ venue, lat, lng, daily: outdoorDay, forecast,
     dayKey: todayKey, timeZone: venueTimeZone })), [...]).
   - Render VenueSunNow and the ss-venue-sun-sentence <p> only when !outside.
   - Pass scene and sentence to OutsideToday, and windPoint={outside.readout.windPoint} to VenueWeatherNow.
4. src/components/VenueCardSections.jsx, VenueWeatherNow:
   - a windPoint prop (null by default);
   - the wind label reads "Wind · 12 km/h SW" (the point after the speed, left out when null), and the wind
     tile carries data-wind-from={windPoint};
   - the three tiles become cream tiles (#fbf6ec) with the clay icons, three across at 320.
5. src/components/OwnerDashboard.jsx: pass scene={day.scene} and sentence={day.sentence} to OutsideToday.

Rules:
- Amber and slate; small text #475569 on cream; no text under 12px; 44×44 targets.
- Gold only for sun.
- axe at 0, including Label in Name.
- Under prefers-reduced-motion, no transitions at all.
- No new dependency; clay art only through ClayIcon.
- At 390×844 the venue's name, the verdict and the scene show without scrolling.
- Stay cards keep their rooms and get no scene.
- Don't touch VenueListCard, the map, Supabase or the helpers in src/utils.

Checks:
- npm test, npm run build and npm run test:smoke all pass. The moved specs from Task 6 pass, with no other spec
  edited.
- Screenshots of Corner Hotel (dv-18) at 390×844, at 320 and on desktop, at 11am, 2pm and 9pm.
- Commit to codex/clay-scene and push. Don't open a PR, merge, force-push or touch other branches.
```

- [ ] **Step 2: Wait for Codex's commits on `codex/clay-scene`.** Then pull them into the worktree: `git pull --ff-only origin codex/clay-scene`.

---

### Task 8: Review, checks, PR and the deploy-preview check

- [ ] **Step 1: Review Codex's diff.**
  - Review `git diff <Task 6 commit>..HEAD` against the design, this plan and `docs/agents/pr-review-checklist.md`.
  - Check especially: gold only on sun; labels ≥ 12px at 320; reduced motion; the first screen; WindToday unchanged; no helper edits.
  - Fix what's wrong in the branch with tests, or send it back to Codex.

- [ ] **Step 2: Run the full checks.**
  - Run: `npm test`, `npm run build` and `npm run test:smoke`.
  - Expected: all pass. The only build warnings are the large-chunk advisories. Record the counts.

- [ ] **Step 3: Final review of the whole branch.** Do it as a separate pass, with the Review Focus list above in hand. Ledger it as a self-review, because Shannon asked for no extra subagents. Then fix Critical and Important findings with a failing test first, and list the deferred minors.

- [ ] **Step 4: Push and open the PR against `main`.**
  - Body: Summary, Evidence (before and after screenshots, test counts) and Merge Danger (two-way door; blast radius is the venue card's top and the partner Sun tab).
  - End the body with the Claude Code line.
  - Bind the PR in the app.

- [ ] **Step 5: Run the deploy-preview check** on `https://deploy-preview-<PR>--sunstayglobal30.netlify.app`.
  - **Script:** a Playwright script in the scratchpad, built like `check-somesun.mjs`:
    - a fixed clock (`page.clock`);
    - weather mocked at `**/functions/v1/weather**`;
    - venues opened by search;
    - axe-core 4.14.1 injected after removing the Netlify drawer.
  - **What it covers:**
    - venues: Industry Beans (dv-14), Corner Hotel (dv-18), Lancemore Crossley St (dv-17), The Espy, and Pullman (a stay card: no scene);
    - the partner Sun tab;
    - widths 390×844, 320 and desktop;
    - times 9am (morning shade), 2pm, a part-sun hour, rain through the mock, and 9pm.
  - **What it checks:**
    - `data-scene-state` equals `data-outside-verdict`, and the title matches the state;
    - end labels don't overlap, and none is under 12px;
    - the first screen at 390×844;
    - axe at 0.
  - **Screenshots:** before (production) and after (preview).
  - **Commit check:** grep the short SHA in `/assets/index-*.js` first.

- [ ] **Step 6: Report.**
  - Post the results as a PR comment.
  - Add the PR and its state to the memory file `sunstay-sun-look.md` and to the notes ledger.
  - List the iPhone checks for Shannon: dragging the time, the art's sharpness at 3×, and reduced motion.
