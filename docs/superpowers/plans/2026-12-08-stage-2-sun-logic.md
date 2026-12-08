# Stage 2: three layers of sun, the logic (build step 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every hour of the card's day knows how much of its clear-sky sun the forecast expects. The card's forecast totals count those part-hours. The day model's building shade is today's skyline, the same windows as the sun moments. Step 3's scene can then draw daylight, clear-sky sun and forecast sun from one source.

**Architecture:**
- `deriveSunForecast` gives each hour slot a `forecastShare` (0 to 1, or null). It comes from the app's own sky clearness, calibrated against measured sunshine, or from cloud cover. Sunny hours stay 1.
- `forecastSunMinutes` weights each window minute by that share. The forecast sentence, the moments panel and the partner preview then count part-hours with one number.
- `shadeByHour` puts today's windows before the year-round curve. `outsideToday` lanes carry `forecast`, and "now" ignores the year-round reading when the shade is today's windows.
- The wind section's sun strip (from #339) takes its gold from the share.
- No component changes. The hill keeps its drawing until step 3's scene replaces it.

**Tech Stack:** plain JS helpers in `src/utils`, `node --test`, Playwright smoke.

**Spec:**
- `docs/superpowers/specs/2026-12-08-clay-sun-wind-look-design.md`: "Build order", step 2 ("`forecastShare`, `forecastSunMinutes` and windows-first `shadeByHour`, from the stage-2 design, without its hill drawing"), and "Calls I made", call 7.
- The stage-2 design, approved by Shannon on 8 Dec 2026: `C:\Users\user\AppData\Roaming\Claude\side-session-notes\local_f9048574-c9a7-479d-9ba6-91011df26758\2026-12-08-hill-three-layers-design.md`. This plan builds its §1–3 with their edge cases and tests. Its §4 (the hill's drawing) and §5 (the key) belong to step 3, the scene.

**Who does what:**
- Branch `claude/hill-three-layers` in worktree `.claude/worktrees/sun-look`. It has no commits yet.
- Start only after #339 merges. The spec orders it so, and #339 also changes `outsideToday.js`, `partnerSun.js` and `windToday.js`.
- Claude does every task. There's no UI to build, so there's no Codex prompt.
- Shannon merges.

## Global Constraints

- **No Supabase change.** No migration, no Edge Function change and no new weather request. Open-Meteo's `sunshine_duration` and DNI stay out.
- **Values.** `NO_SUN_CLEARNESS` = 0.40, `FULL_SUN_CLEARNESS` = 0.62, `CLOUDY_MAX_SHARE` = 0.45. The cloud-cover share is `clamp01((100 − cover) / 80)`.
- **Sunny hours count in full.** On a day the card calls sunny, every forecast number stays as it is today.
- **Words.** The #328 sentence templates stay word for word. Only the number inside them changes, and only on cloudy days.
- **Gold stays sun-only.** No new colours.
- **Not in this step:**
  - the hill's drawing (`outsideHill.js`, `OutsideToday.jsx`), the key and `DayChart.jsx`;
  - the score ring, list rows (`VenueListCard`), map pins and Sunny;
  - the open-sky minutes `sunMinutesToday` and `sunMinutesLeft`.
- **No component file changes.** `VenueCard.jsx` and `partnerDayModel` already pass the windows, the curve and the live reading.
- **Tests.** Pure logic goes in `src/utils`, with its tests beside it as `*.test.js` (`node --test`).
- **Checks.** Run `npm test`, `npm run build` and `npm run test:smoke` before the PR.
- **Big files.** Never read `src/App.jsx`, `src/index.css` or `src/components/Map/VenueMap.jsx` whole.
- **Git.**
  - Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - The PR body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
  - No force-push, and no merge or deploy without Shannon's approval.
  - Never commit `.env`, `launch.json` or temporary e2e specs.

## Review Focus

1. **Rain in the current reading over an hour forecast as sunny.** The hour is `rain` with share 0, so it never counts as forecast sun. Test in Task 1.
2. **A forecast whose hours carry only `kind`**, built before this change or by a test helper. Its totals stay exactly as today: sun counts in full, anything else not at all. Task 2 keeps the existing `forecastFor` assertions unchanged.
3. **In a window for only part of the current hour**, with a weak year-round reading for now (0.2). "Now" reads full sun, as "Sun until …" in the moments does. Test in Task 3.
4. **The partner Sun tab for a venue with both a stored skyline and a curve.** It uses today's skyline, as the guest card does. Test in Task 3.
5. **A shade hour (under 24 minutes of sun) under a clear sky.** The wind strip shows no gold there, because the words say shade. Test in Task 4.

---

### Task 1: Forecast share for each hour

**Files:**
- Modify: `src/utils/skyClearness.js` (new exports after `MIN_CLEAR_SKY_WM2`)
- Modify: `src/utils/sunForecastState.js` (the `hours.push` in `deriveSunForecast`, about line 164; one new export)
- Test: `src/utils/skyClearness.test.js`, `src/utils/sunForecastState.test.js`

**Interfaces:**
- Produces:
  - in `skyClearness.js`: `NO_SUN_CLEARNESS = 0.40`, `FULL_SUN_CLEARNESS = 0.62` and `sunShareForClearness(clearness: number|null): number|null`;
  - in `sunForecastState.js`: `CLOUDY_MAX_SHARE = 0.45`, and `slotForecastShare(slot): number|null`. That's `slot.forecastShare` when it's a finite number. For a slot built without one, it's 1 for kind `'sun'`, null for kind `'day'` or no slot, and 0 otherwise.
  - Every `deriveSunForecast().hours[h]` gains `forecastShare: number|null`.

- [ ] **Step 0: Start from `main` after #339**

  Run `gh pr view 339 --json state --jq .state`. Expected: `MERGED`. If it isn't, stop.

  Run `git fetch origin` and `git merge --ff-only origin/main` in the worktree. Expected: a fast-forward. The untracked plan file stays.

  If `git diff --stat HEAD@{1} HEAD -- package-lock.json` shows a change, run `npm ci`. Then run `npm test`. Expected: all pass. Note the count.

  Commit the plan alone: `git add docs/superpowers/plans/2026-12-08-stage-2-sun-logic.md`, with the message "Plan stage 2: the sun-data logic" and the trailer.

- [ ] **Step 1: Write the failing tests**

  In `skyClearness.test.js`, add `FULL_SUN_CLEARNESS, NO_SUN_CLEARNESS, sunShareForClearness` to the import, then:

```js
test('sunShareForClearness: how much of an hour is sunny, from how clear the sky is', () => {
    assert.equal(NO_SUN_CLEARNESS, 0.40);
    assert.equal(FULL_SUN_CLEARNESS, 0.62);
    assert.equal(sunShareForClearness(0.39), 0);
    assert.equal(sunShareForClearness(0.40), 0);
    assert.ok(Math.abs(sunShareForClearness(0.51) - 0.5) < 1e-9);
    assert.equal(sunShareForClearness(0.62), 1);
    assert.equal(sunShareForClearness(0.9), 1);
    assert.equal(sunShareForClearness(null), null);
    assert.equal(sunShareForClearness(Number.NaN), null);
});

test('sunShareForClearness fits 753 measured Melbourne hours (8 Oct to 7 Dec 2026)', () => {
    // Band middles against Open-Meteo's measured share of the hour in sun.
    for (const [clearness, measured] of [[0.425, 0.15], [0.475, 0.32], [0.525, 0.54]]) {
        assert.ok(Math.abs(sunShareForClearness(clearness) - measured) < 0.05, String(clearness));
    }
});
```

  In `sunForecastState.test.js`, add `CLOUDY_MAX_SHARE, slotForecastShare` to the import, then:

```js
describe('forecastShare: how much of an hour’s clear-sky sun the forecast expects', () => {
  // 13 Oct: sun at 10am, cloudy by clearness 11am–1pm, cloudy by cover (no clearness) at 2pm, rain at 3pm.
  const hourly = hourlyFor((h) => (h === 14 ? { cloud: 70, rain: 0 }
    : h === 15 ? { cloud: 90, rain: 80, code: 61 } : { cloud: 20, rain: 0 }));
  const clearness = { 10: 0.8, 11: 0.3, 12: 0.45, 13: 0.52 };
  hourly.sky_clearness = hourly.time.map((iso) => (iso.startsWith('2026-10-13') ? clearness[Number(iso.slice(11, 13))] ?? null : null));
  const f = deriveSunForecast({ ...base, hourly, now: at(9) });

  it('is 1 for a sunny hour, so a sunny day counts in full', () => {
    assert.equal(f.hours[10].kind, 'sun');
    assert.equal(f.hours[10].forecastShare, 1);
  });

  it('follows the clearness in a cloudy hour, capped at CLOUDY_MAX_SHARE', () => {
    assert.equal(CLOUDY_MAX_SHARE, 0.45);
    assert.equal(f.hours[11].forecastShare, 0);
    assert.ok(Math.abs(f.hours[12].forecastShare - 0.05 / 0.22) < 1e-9);
    assert.equal(f.hours[13].forecastShare, CLOUDY_MAX_SHARE);
  });

  it('follows the cloud cover in a cloudy hour without clearness', () => {
    assert.equal(f.hours[14].kind, 'cloud');
    assert.equal(f.hours[14].forecastShare, 0.375);
  });

  it('is 0 for rain and for night', () => {
    assert.equal(f.hours[15].forecastShare, 0);
    assert.equal(f.hours[2].forecastShare, 0);
  });

  it('is null for a daylight hour with no forecast', () => {
    const g = deriveSunForecast({ ...base, now: at(9), hourly: {
      time: ['2026-10-13T12:00'], cloud_cover: [20], precipitation_probability: [0], weather_code: [1], _tzOffsetSeconds: AEDT,
    } });
    assert.equal(g.hours[12].forecastShare, 1);
    assert.equal(g.hours[13].kind, 'day');
    assert.equal(g.hours[13].forecastShare, null);
  });

  it('is 0 for an hour with rain in its reading, whatever its forecast says', () => {
    const g = deriveSunForecast({
      ...base,
      hourly: { ...rainyMorningClearAfternoon, _currentIndex: 39 },
      now: at(15, 20),
      current: { isRaining: true, cloudCover: 90 },
    });
    assert.equal(g.hours[15].kind, 'rain');
    assert.equal(g.hours[15].forecastShare, 0);
    assert.equal(g.hours[16].forecastShare, 1);
  });

  it('slotForecastShare reads the share, or the kind for a slot built without one', () => {
    assert.equal(slotForecastShare(f.hours[12]), f.hours[12].forecastShare);
    assert.equal(slotForecastShare(f.hours[11]), 0);
    assert.equal(slotForecastShare({ kind: 'sun' }), 1);
    assert.equal(slotForecastShare({ kind: 'cloud' }), 0);
    assert.equal(slotForecastShare({ kind: 'day', forecastShare: null }), null);
    assert.equal(slotForecastShare(undefined), null);
  });
});
```

- [ ] **Step 2: Run the tests and see them fail**

  Run `node --test src/utils/skyClearness.test.js src/utils/sunForecastState.test.js`. Expected: FAIL, because `sunShareForClearness` isn't exported yet.

- [ ] **Step 3: Implement**

  In `skyClearness.js`, add `NO_SUN_CLEARNESS`, `FULL_SUN_CLEARNESS` and `sunShareForClearness(clearness)`:
  - null for an input that isn't a finite number;
  - exactly 0 at or below `NO_SUN_CLEARNESS`;
  - exactly 1 at or above `FULL_SUN_CLEARNESS`;
  - linear between the two.

  Its doc comment gives the calibration table from the stage-2 design's "Why" section, with its source: 753 Melbourne daylight hours from 8 Oct to 7 Dec 2026, against Open-Meteo's measured sunshine.

  In `sunForecastState.js`, export `CLOUDY_MAX_SHARE` and `slotForecastShare`, and import `sunShareForClearness`. Each slot in the hours loop gains `forecastShare`:

  | `kind` | `forecastShare` |
  |---|---|
  | `sun` | 1 |
  | `cloud` | `Math.min(CLOUDY_MAX_SHARE, sunShareForClearness(f.clearness) ?? clamp01((100 − f.cloud) / 80))`, or 0 when both are null |
  | `rain`, `night` | 0 |
  | `day` | null |

  Add one sentence about `forecastShare` to the module's header comment.

- [ ] **Step 4: Run the tests and see them pass**

  Run the same command. Expected: PASS. Then run `npm test`. Expected: all pass.

- [ ] **Step 5: Commit**

  `git add src/utils/skyClearness.js src/utils/skyClearness.test.js src/utils/sunForecastState.js src/utils/sunForecastState.test.js`

  Message: "Give each forecast hour the share of its sun the sky lets through", with the trailer.

### Task 2: One forecast-minutes count, in part-hours

**Files:**
- Modify: `src/utils/sunWindowsCard.js:126-154` (`forecastSunMinutes` and its doc comment)
- Test: `src/utils/sunWindowsCard.test.js`, `src/utils/outdoorSunSummary.test.js`

**Interfaces:**
- Consumes: `slotForecastShare(slot)` from Task 1.
- Produces: `forecastSunMinutes({ windows, forecast, timeZone, from })` keeps its signature. Each window minute now counts its venue-local hour's `slotForecastShare(...) ?? 0`.
- Its callers follow with no change of their own:
  - `clearSkyTotal`, and so `SunMomentsPanel`'s "About X forecast today";
  - `outdoorSunSummary`'s `forecastToday` and `forecastLeft`: "About X of direct sun … forecast here today" and "About X of sun is forecast here later today";
  - the summary in `partnerDayModel`.

- [ ] **Step 1: Write the failing tests**

  In `sunWindowsCard.test.js`, inside `describe('forecastSunMinutes and clearSkyTotal')`:
  - Add one comment line at the top of the existing test "counts only the window minutes that fall in forecast sun hours": "Hours built without forecastShare, as here, count as before: sun in full, anything else not at all." Its assertions stay as they are.
  - Add:

```js
    it('counts a cloudy hour’s minutes by the forecast’s share of its sun', () => {
        const shared = { hasHourly: true, hours: Array.from({ length: 24 }, (_, hour) => ({
            hour,
            kind: hour === 11 ? 'cloud' : hour === 12 ? 'day' : 'sun',
            forecastShare: hour === 11 ? 0.4 : hour === 12 ? null : 1,
        })) };
        // 10:30–11 sun (30) + 11–12 cloudy at 0.4 (24) + 12–1 no forecast (0) + 1–1:15 sun (15).
        assert.equal(forecastSunMinutes({ windows, forecast: shared, timeZone: TIMEZONE }), 69);
        assert.deepEqual(clearSkyTotal({ totalMinutes: 165, windows, forecast: shared, timeZone: TIMEZONE }),
            { clearSky: true, forecastMinutes: 69, forecastText: 'About 1h 9m forecast today' });
    });
```

  In `outdoorSunSummary.test.js`, import `clearSkyTotal` from `./sunWindowsCard.js`. Then, inside `describe('outdoorSunSummary against the forecast (sky-now verdict)')`:

```js
    it('counts the sun a cloudy hour lets through, alike in the sentence and the moments panel', () => {
        const night = at(21);
        // Noon is cloudy at 70% cover (no clearness): 30/80 of its 50 window minutes. 1pm is sunny: 38.
        const forecast = forecastWith(h => (h === 12 ? { cloud: 70 } : {}), night);
        assert.equal(outdoorSunSummary({ daily: DAY, forecast, now: night, timeZone: TZ }).sentence,
            'The sun has set. About 57m of direct sun was forecast here today.');
        assert.equal(clearSkyTotal({ totalMinutes: DAY.totalMinutes, windows: DAY.windows, forecast, timeZone: TZ }).forecastText,
            'About 57m forecast today');
    });
```

- [ ] **Step 2: Run the tests and see them fail**

  Run `node --test src/utils/sunWindowsCard.test.js src/utils/outdoorSunSummary.test.js`. Expected: FAIL. The new count is 45 (sun hours only), and the sentence says "About 38m".

- [ ] **Step 3: Implement**

  In `forecastSunMinutes`, multiply each piece `(stop - t) / MINUTE` by `slotForecastShare(forecast.hours[hour]) ?? 0`, using the hour the loop already reads. Import `slotForecastShare` alongside the existing `./sunForecastState.js` import.

  Rewrite the doc comment: each window minute counts its venue-local hour's `forecastShare`. Sunny counts 1, cloudy counts its part, and rain, night and no forecast count 0.

- [ ] **Step 4: Run the tests and see them pass**

  Run the same command. Expected: PASS. Then run `npm test`. Expected: all pass, with every existing case unchanged.

- [ ] **Step 5: Commit**

  `git add src/utils/sunWindowsCard.js src/utils/sunWindowsCard.test.js src/utils/outdoorSunSummary.test.js`

  Message: "Count the sun a cloudy hour lets through in the forecast totals", with the trailer.

### Task 3: Today's skyline under the day model, with "now" in step

**Files:**
- Modify: `src/utils/outsideToday.js`:
  - `shadeByHour`: the source order and its doc comment;
  - the comment above `applyLiveSun`;
  - the `live` call in `outsideToday`, about line 180;
  - the lanes, about line 197, and the JSDoc lane type.
- Test: `src/utils/outsideToday.test.js`, `src/utils/partnerSun.test.js`

**Interfaces:**
- Consumes: `slotForecastShare(slot)` from Task 1.
- Produces:
  - `shadeByHour({ windows, curve, timeZone })` keeps its return shape. The source order becomes: `'windows'` for any array, empty included, then `'curve'`, then null.
  - `outsideToday()` lanes gain `forecast: number|null`. In daylight it's the hour's `slotForecastShare`, null when the sky isn't forecast. At night it's 0.
  - When `shade.source === 'windows'`, `outsideToday` ignores `live.sunFraction`. For the curve or no shade source, it's used as today.

- [ ] **Step 1: Write the failing tests**

  In `outsideToday.test.js`, replace the test "prefers the scored hourly curve, the number behind the sun score, then windows, then unknown" (lines 60–71) with:

```js
    it('prefers today’s windows, then the year-round curve, then unknown', () => {
        const curve = Array.from({ length: 24 }, (_, hour) => (hour >= 9 && hour < 15 ? 0.8 : 0));
        assert.deepEqual(shadeByHour({ curve }), { source: 'curve', hours: curve });
        assert.equal(shadeByHour({ curve, windows: [{ start: at(6), end: at(20) }], timeZone: TZ }).source, 'windows');
        // An empty list is still today's answer: the buildings block the sun all day.
        assert.deepEqual(shadeByHour({ curve, windows: [] }), { source: 'windows', hours: Array(24).fill(0) });
        assert.equal(shadeByHour({ curve, windows: null }).source, 'curve');
        const gappy = shadeByHour({ curve: curve.map((value, hour) => (hour === 10 ? null : hour === 11 ? 1.4 : value)) });
        assert.equal(gappy.hours[10], null);
        assert.equal(gappy.hours[11], 1);
        for (const bad of [{}, { curve: [1, 2] }, { curve: Array(24).fill(null) }, { curve: 'x' }]) {
            assert.deepEqual(shadeByHour(bad), { source: null, hours: Array(24).fill(null) });
        }
    });
```

  In "shows shade from the venue’s sun windows, and trusts the live reading for now", replace lines 169–174 (the `strong` check and the `[0.5, 0.2]` loop) with:

```js
        // Today's windows say the venue is in the sun now, so the score's year-round reading can't weaken it.
        for (const sunFraction of [0.96, 0.5, 0.2]) {
            assert.equal(outsideToday({ forecast, shade, windRows: rowsFor(hourly), live: { sunKind: 'sun', sunFraction } }).verdict.state, 'sun');
        }
```

  Add to `describe('outsideToday')`:

```js
    it('with the year-round curve as the shade, the score’s reading for now sets how strong the sun is', () => {
        const hourly = hourlyBlock();
        const forecast = forecastAt(11, hourly, 45);
        const shade = shadeByHour({ curve: Array.from({ length: 24 }, (_, hour) => (hour >= 9 && hour < 15 ? 0.8 : 0)) });
        const stateFor = sunFraction => outsideToday({ forecast, shade, windRows: rowsFor(hourly), live: { sunKind: 'sun', sunFraction } }).verdict.state;
        assert.equal(stateFor(0.96), 'sun');
        assert.equal(stateFor(0.5), 'part');
        assert.equal(stateFor(0.2), 'part');
    });

    it('gives each lane the forecast’s share of its clear-sky sun', () => {
        const hourly = hourlyBlock({ cloud: hour => (hour === 13 ? 70 : 10), rainChance: hour => (hour === 15 ? 80 : 5) });
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly) });
        assert.equal(lane(model, 12).forecast, 1);
        assert.equal(lane(model, 13).forecast, 0.375);
        assert.equal(lane(model, 15).forecast, 0);
        assert.equal(lane(model, 5).forecast, 0);
        assert.equal(lane(model, 20).forecast, 0, 'the sunset hour is drawn as night');
        const late = hourlyBlock({ from: 14 });
        assert.equal(lane(outsideToday({ forecast: forecastAt(11, late), windRows: rowsFor(late) }), 12).forecast, null);
    });
```

  In `partnerSun.test.js`, add to `describe('partnerDayModel')`:

```js
    it('reads today’s skyline before the year-round curve, as the guest card does', () => {
        const microclimate = { sun_hour_fraction: Array(24).fill(0.2) };
        const day = partnerDayModel({ venue: VENUE, weather: CLEAR, horizon: OPEN, microclimate, now: at(11) });
        assert.equal(day.model.shadeSource, 'windows');
        assert.equal(day.model.verdict.state, 'sun');
        assert.equal(partnerDayModel({ venue: VENUE, weather: CLEAR, microclimate, now: at(11) }).model.shadeSource, 'curve');
    });
```

- [ ] **Step 2: Run the tests and see them fail**

  Run `node --test src/utils/outsideToday.test.js src/utils/partnerSun.test.js`. Expected: FAIL:
  - `'curve'` where `'windows'` is expected;
  - `'part'` where `'sun'` is expected;
  - `lane.forecast` is `undefined`.

- [ ] **Step 3: Implement**

  `shadeByHour`:
  - Check `Array.isArray(windows)` first, with the same span maths, then the curve block, then null.
  - Rewrite its doc comment. Today's windows come first: the stored skyline against today's sun path, the same windows as the card's sun moments. The year-round curve stands in when there are none, and the shade is unknown without either. The score ring still reads the curve until the server follow-up.

  `outsideToday`:
  - Pass null as `applyLiveSun`'s `sunFraction` when `shade?.source === 'windows'`.
  - Update the comment above `applyLiveSun`: the score's reading sets how strong now's sun is only when the shade is the year-round curve.

  Lanes:
  - Add `forecast: entry.isDaylight ? slotForecastShare(sky[hour]) : 0`, with a one-line comment.
  - Add `forecast: number|null` to the JSDoc lane type.

- [ ] **Step 4: Run the tests and see them pass**

  Run the same command. Expected: PASS. Then run `npm test`. Expected: all pass.

- [ ] **Step 5: Commit**

  `git add src/utils/outsideToday.js src/utils/outsideToday.test.js src/utils/partnerSun.test.js`

  Message: "Draw the day on today’s skyline, the same windows as the sun moments", with the trailer.

### Task 4: The wind strip's gold follows the forecast's share

**Files:**
- Modify: `src/utils/windToday.js`: the state set at lines 22–23 and the column's `sun` at lines 108–110
- Test: `src/utils/windToday.test.js`

**Interfaces:**
- Consumes: `lanes[].forecast` from Task 3.
- Produces: `windTodayChart(...).columns[].sun` keeps its shape, `{ clear, forecast }` or null.
  - For lanes whose `sun` is `'sun'`, `'part'` or `'cloud'`, `forecast` is `lane.share × lane.forecast`, with null counting as 0.
  - For every other lane it's 0.
  - `WindToday.jsx` doesn't change: it already draws `col.sun.forecast` as a width.

- [ ] **Step 1: Write the failing tests**

  In `windToday.test.js`:
  - Add `shadeByHour` to the `./outsideToday.js` import.
  - Give `dayFor` a `shade = null` option and pass it to `outsideToday`.
  - In "draws the sun strip on venue cards only", replace lines 141–142 with:

```js
        // A grey day sinks the gold to the forecast's share: 95% cover lets (100 − 95) / 80 of each daylight hour through.
        const grey = dayFor({ hourly: hourlyBlock({ cloud: () => 95 }) });
        for (const column of windTodayChart(grey.model, { rows: grey.rows, showSun: true }).columns) {
            assert.equal(column.sun.forecast, column.night ? 0 : 0.0625, column.label);
        }
```

  Then add to `describe('windTodayChart')`:

```js
    it('sinks a cloudy hour’s gold to the forecast’s share, and gives shade none', () => {
        const shade = shadeByHour({ windows: [{ start: at(10, 30), end: at(14, 20) }], timeZone: TZ });
        const { model, rows } = dayFor({ hourly: hourlyBlock({ cloud: hour => (hour === 12 ? 70 : 10) }), shade });
        const column = hour => windTodayChart(model, { rows, showSun: true }).columns.find(c => c.hour === hour);
        assert.deepEqual(column(11).sun, { clear: 1, forecast: 1 });
        assert.deepEqual(column(12).sun, { clear: 1, forecast: 0.375 });
        // 20 minutes in the sun reads as shade in words, so it gets no gold.
        assert.equal(column(14).sun.forecast, 0);
        assert.ok(column(14).sun.clear > 0);
    });
```

- [ ] **Step 2: Run the tests and see them fail**

  Run `node --test src/utils/windToday.test.js`. Expected: FAIL. The grey day's daylight columns give 0 where 0.0625 is expected, and the noon column gives 0 where 0.375 is expected.

- [ ] **Step 3: Implement**

  Replace `SUNNY_STATES` with `GOLD_STATES = new Set(['sun', 'part', 'cloud'])`. Its comment: these are the states where the forecast decides the gold; shade, rain and night get none.

  The column's `sun` becomes `{ clear: lane.share, forecast: GOLD_STATES.has(lane.sun) ? lane.share * (lane.forecast ?? 0) : 0 }`.

- [ ] **Step 4: Run the tests and see them pass**

  Run the same command. Expected: PASS. Then run `npm test`. Expected: all pass.

- [ ] **Step 5: Commit**

  `git add src/utils/windToday.js src/utils/windToday.test.js`

  Message: "Sink the wind strip’s gold to the forecast’s share of the sun", with the trailer.

### Task 5: Check, open the PR and check the preview

**Files:** none, unless a check fails.

- [ ] **Step 1: Unit tests.** Run `npm test`. Expected: all pass: the Step 0 count plus the new tests.

- [ ] **Step 2: Build.** Run `npm run build`. Expected: success, with only the known large-chunk advisories for `map`, `mapsgl` and `index`.

- [ ] **Step 3: Smoke.** Run `npm run test:smoke` in the background. Expected: all pass, with no spec changed. e2e has no Supabase, so there's no skyline and no curve. Its fixture sky is clear (0% cloud, 900 W/m²), so every hour's share is 1.

- [ ] **Step 4: Open the PR**

  Run `git push -u origin claude/hill-three-layers`, then `gh pr list --head claude/hill-three-layers --state all`. Expected: empty.

  Open the PR, "Stage 2: the sun-data layers (logic)". Write the body with the PR template:
  - **Summary:** a diff sketch of the four helpers.
  - **Evidence:** the failing and passing tests, and the before and after screenshots from Step 5.
  - **Merge Danger:** a two-way door. The blast radius is the numbers on cloudy days and the day model's shade.
    - The known gap: until the server follow-up, the score ring still reads the year-round curve. At Corner Hotel from 7 to 9pm, the headline and the hill can say sun while the ring scores low.

  End the body with the 🤖 line. Then bind the PR with the ccd_pr tools.

- [ ] **Step 5: Check the deploy preview**

  Check `https://deploy-preview-<PR>--sunstayglobal30.netlify.app` with Playwright. Before is production, `https://sunstayglobal30.netlify.app`.
  - **Sizes:** 390×844, 320×568 and 1280×800.
  - **Venues:** `?venue=dv-18` (Corner Hotel), `dv-17` (Lancemore Crossley St) and `dv-14` (Industry Beans).
  - **Expected:**
    - the hill follows the sun moments' windows: sun to about 9pm at dv-18, the 5–7pm evening sun at dv-17, and a crisp 12–7pm at dv-14;
    - under a clear sky, the forecast numbers match production's.
  - **Cloudy afternoon:** use the preview weather mock.
    - Fix the clock with `page.clock.setFixedTime`.
    - Route `**/functions/v1/weather**`. Fulfil `kind=forecast` and `kind=hourly` with a fixture whose 1–3pm hours have 70% cloud and no `shortwave_radiation`. Send the CORS headers, and answer OPTIONS with 204. Let `kind=air` continue.
    - Expected: the moments panel and the sentence print the same part-hours total, and the wind strip's gold sinks in those hours.
  - **The loading reshape:** open a card cold. The hill should reshape at most once, when the skyline arrives. If it's jarring, say so in the results. Holding the shade back would be a `VenueCard.jsx` change, so it waits for Shannon.
  - **Screenshots:** before and after at 390 and 1280, for dv-18, dv-17 and the cloudy mock.
  - **axe 4.14.1:** remove the Netlify drawer first. Use the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` and `best-practice`. Expected: 0 violations.

  Post the results as a PR comment and stop. Shannon merges.
