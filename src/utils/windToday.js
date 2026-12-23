/**
 * The "Wind here today" section, worked out away from React so it can be
 * tested: the hour chart (one column per hour of the card's day), the
 * chosen hour read out in words, the day's wind in a sentence, and the good
 * times to sit outside.
 *
 * It adds no new source of truth. The hours are outsideToday's lanes, the wind
 * is the venue's wind rows (venueDayWind), and "now" is the reading the card's
 * wind tile shows, so the section cannot disagree with the rest of the card.
 */
import { compassPoint } from './comfortDisplay.js';
import { toWindKmh, windDegrees } from './windUnits.js';
import { DAY_CHART_WIDTH, dayAxis, dayTicks, finite, round } from './dayChart.js';
import { directionName } from './roomProfiles.js';
import { formatHour } from './sunForecastState.js';
import { windBand, windWord } from './venueConditionChips.js';
import { windFactorView } from './windComfortView.js';
import { describeWindExposure } from './windExposure.js';
import { getWindProfile } from '../data/windIntelligence.js';

// A calm day stays low: the scale reaches at least this far, where the hill's old wind bars were full.
const SCALE_FLOOR_KMH = 45;
// Gusts below this aren't worth a mention in the sentence or the best stretch.
const GUSTS_WORTH_SAYING_KMH = 20;
// The levels getWindWarning gives advice worth repeating for.
const ADVICE_LEVELS = new Set(['orange', 'red']);
const NO_WIND_NOW = 'Wind forecast unavailable here now.';
const NO_GOOD_TIME = 'No more hours in today’s forecast are sunny and not too windy.';
const EXTREME_HEAT = 'Too hot to suggest a time in the sun today. Extreme heat is forecast for the sunny, calmer hours.';
const NO_FORECAST_LATER = 'No wind forecast for later today.';

const round3 = value => Math.round(value * 1000) / 1000;
const kmhFromMs = ms => (finite(ms) != null && ms > 0 ? Math.round(ms * 3.6) : null);
// A smaller gap between the open air and this spot isn't worth a second line.
const SHELTER_WORTH_DRAWING_KMH = 3;
const levelOf = (kmh, scaleKmh) => (kmh == null ? 0 : round3(Math.min(1, Math.max(0, kmh / scaleKmh))));
const towardsOf = direction => (direction == null ? null : round((((direction + 180) % 360) + 360) % 360));
// Gusts worth a mention across several hours, to the nearest 5 km/h ("gusts near 35 km/h").
const gustsNear = gust => (gust != null && gust >= GUSTS_WORTH_SAYING_KMH ? Math.round(gust / 5) * 5 : null);

/**
 * The wind section's hour chart.
 *
 * @param {ReturnType<typeof import('./outsideToday.js').outsideToday>} model the card's day model (lanes, now and the chosen hour)
 * @param {{ rows?: object[], now?: { kmh?: number|null, openKmh?: number|null, gustKmh?: number|null, direction?: number|null, feelsLike?: number|null }|null }} [options]
 *   `rows` are the venue's wind rows for the day (venueDayWind().rows), for gusts, direction and feels-like;
 *   `now` is the live reading the card's tiles show, which replaces the current hour's figures when it has a speed;
 * @returns {null | {
 *   scaleKmh: number,
 *   columns: Array<{ hour: number, label: string, kmh: number|null, band: number|null, gustKmh: number|null, level: number, gustLevel: number,
 *     openKmh: number|null, openLevel: number, (the city's open-air wind, only when the spot changes it)
 *     from: string|null, towards: number|null, feelsLike: number|null, estimated: boolean, pattern: boolean,
 *     past: boolean, night: boolean, chosen: boolean }>,
 *   ticks: Array<{ hour: number, label: string, at: number }>,
 *   readout: { hour: number, when: string, kmh: number|null, gustKmh: number|null, from: string|null, fromText: string|null,
 *     towards: number|null, word: string|null, feelsLike: number|null, estimated: boolean, detail: string, sentence: string },
 *   legend: Array<{ key: 'gust'|'open', label: string }>, (the wind's own colours are explained by WindScale)
 *   estimates: { pattern: boolean, shelter: boolean },
 * }} null without a model or without any hour of known wind
 */
export function windTodayChart(model, { rows = [], now = null } = {}) {
    const axis = dayAxis(model);
    if (!axis) return null;

    const rowByHour = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
        if (Number.isInteger(row?.hour) && !rowByHour.has(row.hour)) rowByHour.set(row.hour, row);
    }
    const hours = axis.lanes.map(lane => {
        const row = rowByHour.get(lane.hour) ?? null;
        const live = now && lane.hour === model.nowHour && toWindKmh(now.kmh) != null ? now : null;
        const kmh = toWindKmh(live?.kmh) ?? toWindKmh(lane.windKmh);
        const gust = toWindKmh(live?.gustKmh) ?? kmhFromMs(row?.windExposure?.effectiveGustMs);
        // A gap has no wind to point: no arrow and no letters.
        const direction = kmh == null ? null : windDegrees(live?.direction) ?? windDegrees(row?.windDirection);
        const feelsLike = finite(live?.feelsLike) ?? finite(row?.feelsLike);
        return {
            lane,
            direction,
            kmh: kmh == null ? null : Math.round(kmh),
            openKmh: kmh == null ? null : finite(live?.openKmh) ?? finite(row?.wind),
            // Only a gust stronger than the wind is worth a ghost.
            gustKmh: kmh != null && gust != null && gust > kmh ? Math.round(gust) : null,
            feelsLike: feelsLike == null ? null : Math.round(feelsLike),
            // A gap has no wind to estimate.
            estimated: live ? false : kmh != null && Boolean(lane.estimated),
            // From the usual daily pattern because the forecast stops short, rather than a shelter figure for another wind.
            pattern: !live && row?.source === 'estimate',
        };
    });
    const known = hours.filter(hour => hour.kmh != null);
    if (!known.length) return null;

    // Tall enough for the strongest gust, so no bar or ghost is cut off.
    const drawsOpen = known.some(hour => hour.openKmh != null && Math.abs(hour.openKmh - hour.kmh) >= SHELTER_WORTH_DRAWING_KMH);
    const openOf = hour => (drawsOpen && hour.openKmh != null ? Math.round(hour.openKmh) : null);
    const scaleKmh = Math.max(SCALE_FLOOR_KMH, ...known.map(hour => Math.max(hour.gustKmh ?? hour.kmh, openOf(hour) ?? 0)));
    const columns = hours.map(({ lane, direction, kmh, openKmh, gustKmh, feelsLike, estimated, pattern }) => ({
        hour: lane.hour,
        timestamp: rowByHour.get(lane.hour)?.time?.getTime?.() ?? null,
        regionalKmh: toWindKmh(rowByHour.get(lane.hour)?.wind),
        label: lane.label,
        kmh,
        band: windBand(kmh),
        openKmh: openOf({ openKmh }),
        openLevel: levelOf(openOf({ openKmh }), scaleKmh),
        gustKmh,
        level: levelOf(kmh, scaleKmh),
        gustLevel: levelOf(gustKmh, scaleKmh),
        from: compassPoint(direction),
        towards: towardsOf(direction),
        feelsLike,
        estimated,
        pattern,
        past: lane.hour < model.nowHour,
        night: lane.sky === 'night',
        chosen: lane.hour === model.selectedHour,
    }));

    const ticks = dayTicks(axis);
    const chosenAt = hours.findIndex(hour => hour.lane.hour === model.selectedHour);
    const chosen = chosenAt === -1 ? null : columns[chosenAt];
    const chosenDirection = chosenAt === -1 ? null : hours[chosenAt].direction;
    const label = chosen?.label ?? formatHour(model.selectedHour);
    const when = model.isNow ? `Now · ${label}` : label;
    const kmh = chosen?.kmh ?? null;
    const gustKmh = chosen?.gustKmh ?? null;
    const feelsLike = chosen?.feelsLike ?? null;
    const estimated = Boolean(chosen?.estimated);
    const word = kmh == null ? null : windWord(kmh);
    const fromText = chosenDirection == null ? null : `from the ${directionName(chosenDirection).toLowerCase()}`;
    const detailParts = [
        estimated ? 'estimate' : null,
        gustKmh != null ? `gusts ${gustKmh} km/h` : null,
        feelsLike != null ? `feels like ${feelsLike}°C` : null,
    ].filter(Boolean).join(' · ');
    const detail = detailParts ? detailParts[0].toUpperCase() + detailParts.slice(1) : '';
    const sentence = kmh == null
        ? `${when}: no wind forecast for this hour.`
        : `${when}: ${kmh} km/h here${fromText ? ` ${fromText}` : ''}${gustKmh != null ? `, gusts ${gustKmh} km/h` : ''}.`
            + ` ${word}${estimated ? ' (estimate)' : ''}.`;
    const faded = columns.filter(column => column.estimated && column.kmh != null);

    return {
        scaleKmh,
        date: model.date ?? null,
        timezone: model.timezone ?? null,
        columns,
        ticks: ticks.map(tick => ({ hour: tick.hour, label: tick.label, at: round3(tick.x / DAY_CHART_WIDTH) })),
        readout: {
            hour: model.selectedHour,
            when,
            kmh,
            gustKmh,
            from: chosen?.from ?? null,
            fromText,
            towards: chosen?.towards ?? null,
            word,
            feelsLike,
            estimated,
            detail,
            sentence,
        },
        legend: [
            columns.some(column => column.gustKmh != null) ? { key: 'gust', label: 'Gusts here' } : null,
            drawsOpen ? { key: 'open', label: 'Wind in the open' } : null,
        ].filter(Boolean),
        // Why the faded hours are estimates, for the note under the chart.
        estimates: { pattern: faded.some(column => column.pattern), shelter: faded.some(column => !column.pattern) },
    };
}

const columnsOf = chart => (Array.isArray(chart?.columns) ? chart.columns : []);
const largest = values => {
    const known = values.filter(value => finite(value) != null);
    return known.length ? Math.max(...known) : null;
};

/**
 * The day's wind in one line, under the section's heading: now's word (the
 * same word as the card's wind tile), when it first picks up or eases (and,
 * when it eases first, when it picks up again), the gusts worth knowing about,
 * and the strong-wind advice when it applies.
 *
 * @param {{ nowHour: number }} model the card's day model
 * @param {ReturnType<typeof windTodayChart>} chart
 * @param {{ level?: string, advice?: string }|null} [warning] getWindWarning() for now (venueDayWind().warning)
 * @returns {string}
 */
export function windTodayLine(model, chart, warning = null) {
    const columns = columnsOf(chart);
    const nowHour = model?.nowHour;
    const now = columns.find(column => column.hour === nowHour);
    if (!chart || finite(now?.kmh) == null) return NO_WIND_NOW;

    const band = windBand(now.kmh);
    // Gaps say nothing about the trend.
    const later = columns.filter(column => column.hour > nowHour && finite(column.kmh) != null);
    const first = later.find(column => windBand(column.kmh) !== band);
    const rises = first != null && windBand(first.kmh) > band;
    // Easing first doesn't hide a later pick-up back to now's wind or more.
    const again = first && !rises ? later.find(column => column.hour > first.hour && windBand(column.kmh) >= band) : null;
    const trend = !first ? (later.length ? 'It stays much the same' : null)
        : rises ? `It picks up from ${formatHour(first.hour)}`
            : `It eases from ${formatHour(first.hour)}${again ? `, then picks up from ${formatHour(again.hour)}` : ''}`;

    const near = gustsNear(largest(columns.filter(column => column.hour >= nowHour).map(column => column.gustKmh)));

    const parts = [`${windWord(now.kmh)} here now.`];
    if (trend) parts.push(`${trend}${near != null ? `, with gusts near ${near} km/h` : ''}.`);
    else if (near != null) parts.push(`Gusts near ${near} km/h.`);
    if (ADVICE_LEVELS.has(warning?.level) && typeof warning.advice === 'string' && warning.advice.trim()) parts.push(warning.advice.trim());
    return parts.join(' ');
}

/**
 * Good times to sit outside: the day model's slots from now to the end of the
 * day (full sun, a comfortable wind and no extreme heat), the longest run of
 * them as the best stretch (the earlier one when two tie), and a pill for now
 * and for each good hour after it. When now is the only hour it can judge and
 * later daylight hours have no wind forecast, it names no best stretch and
 * says the forecast is missing rather than that no hour is good.
 *
 * @param {{ nowHour: number, isNow: boolean, selectedHour: number, extremeHeatHours?: number[], slots?: Array<{ hour: number, good: boolean }> }} model
 * @param {ReturnType<typeof windTodayChart>} chart
 * @returns {null | {
 *   best: null | { start: number, end: number, range: string, why: string, brief: string|null },
 *   pills: Array<{ hour: number, label: string, kmh: number|null, best: boolean, pressed: boolean }>,
 *   empty: string|null,
 *   why: null | 'unknown' | 'heat' | 'none', why there is no best stretch
 * }} null without a chart: with no wind at all there is nothing to judge by
 */
export function goodTimes(model, chart, visitHours = null) {
    if (!chart || !model) return null;
    const { nowHour, isNow, selectedHour } = model;
    const byHour = new Map(columnsOf(chart).map(column => [column.hour, column]));
    const slots = Array.isArray(model.slots) ? model.slots : [];
    const extremeHeat = new Set(model.extremeHeatHours);
    const sunnyAndLessWindy = slots.filter(slot => slot?.good && Number.isInteger(slot.hour));
    const good = sunnyAndLessWindy.filter(slot => !extremeHeat.has(slot.hour));
    const withinVisitHours = (start, end) => !visitHours || visitHours.windows.some(w =>
        end * 60 > w.start && start * 60 < w.end && end * 60 > visitHours.minuteNow);
    const heatBlocked = sunnyAndLessWindy.some(({ hour }) =>
        extremeHeat.has(hour) && withinVisitHours(hour, hour + 1));
    // Nothing after now to compare with, while the day still has daylight hours
    // with no wind forecast: "best" and "none" would both speak for hours it can't see.
    const blind = !slots.some(slot => slot?.hour > nowHour)
        && columnsOf(chart).some(column => column.hour > nowHour && !column.night && column.kmh == null
            && withinVisitHours(column.hour, column.hour + 1));

    // Runs of consecutive good hours; `end` is the hour after the last one.
    const runs = [];
    for (const slot of good) {
        const last = runs.at(-1);
        if (last && last.end === slot.hour) last.end = slot.hour + 1;
        else runs.push({ start: slot.hour, end: slot.hour + 1 });
    }
    const candidates = visitHours ? runs.flatMap(run => visitHours.windows.flatMap(w => {
        const start = Math.max(run.start, w.start / 60, visitHours.minuteNow / 60);
        const end = Math.min(run.end, w.end / 60);
        return end > start ? [{ start, end }] : [];
    })) : runs;
    const longest = blind ? null : candidates.reduce((best, run) => (!best || run.end - run.start > best.end - best.start ? run : best), null);
    const inBest = minute => Boolean(longest) && minute >= longest.start && minute < longest.end;
    const canVisitAt = hour => !visitHours || visitHours.windows.some(w => hour * 60 >= w.start && hour * 60 < w.end);
    const startNow = longest && (visitHours ? longest.start === visitHours.minuteNow / 60 : longest.start === nowHour);
    let best = null;
    if (longest) {
        const inside = [];
        for (let hour = Math.floor(longest.start); hour < longest.end; hour += 1) if (byHour.has(hour)) inside.push(byHour.get(hour));
        const wind = largest(inside.map(column => column.kmh));
        const gust = largest(inside.map(column => column.gustKmh));
        // Worded as the sentence words them, so the two can't disagree.
        const near = gust != null && (wind == null || gust > wind) ? gustsNear(gust) : null;
        const feels = inside.map(column => column.feelsLike).filter(value => finite(value) != null);
        const lo = feels.length ? Math.min(...feels) : null;
        const hi = feels.length ? Math.max(...feels) : null;
        const why = `Sunny${wind != null ? ` and ${windWord(wind).toLowerCase()}` : ''}`
            + `${near != null ? `, gusts near ${near} km/h` : ''}.`
            + `${lo == null ? '' : lo === hi ? ` Feels like ${lo}°C.` : ` Feels like ${lo}–${hi}°C.`}`;
        best = {
            start: longest.start,
            end: longest.end,
            range: `${startNow ? 'Now' : formatHour(longest.start)} – ${formatHour(longest.end)}`,
            why,
            // The same facts for the card's small tile: "21–22°C · light wind", never split at the dash.
            brief: [lo != null && (lo === hi ? `${lo}°C` : `${lo}\u2060–\u2060${hi}°C`), wind != null && (lo != null ? windWord(wind).toLowerCase() : windWord(wind))].filter(Boolean).join(' · ') || null,
        };
    }

    const kmhAt = hour => finite(byHour.get(hour)?.kmh);
    const pills = [
        ...(!extremeHeat.has(nowHour) && canVisitAt(visitHours ? visitHours.minuteNow / 60 : nowHour) ? [
            { hour: nowHour, label: 'Now', kmh: kmhAt(nowHour), best: inBest(visitHours ? visitHours.minuteNow / 60 : nowHour), pressed: Boolean(isNow) },
        ] : []),
        ...good.filter(slot => slot.hour > nowHour && canVisitAt(slot.hour)).map(slot => ({
            hour: slot.hour,
            label: formatHour(slot.hour),
            kmh: kmhAt(slot.hour),
            best: inBest(slot.hour),
            pressed: !isNow && slot.hour === selectedHour,
        })),
    ];
    const none = best ? null : blind ? 'unknown' : heatBlocked ? 'heat' : 'none';
    return { best, pills, why: none, empty: blind ? NO_FORECAST_LATER : !best && heatBlocked ? EXTREME_HEAT : !visitHours
        ? (good.length ? null : NO_GOOD_TIME)
        : (visitHours.unknownClose ? 'Check the venue’s website for today’s holiday hours.'
            : 'No more sunny, comfortable times within today’s trading hours.') };
}

/**
 * What the wind section needs besides the day model, built once for the venue
 * card and the partner preview: the day's wind rows, now's reading (the wind
 * tile's speed, so the sentence and the tile agree), how sheltered the spot
 * is, and now's wind warning.
 *
 * @param {object} input
 * @param {ReturnType<typeof import('./outsideToday.js').venueDayWind>} input.dayWind
 * @param {{ kmh?: number|null }|null} [input.windNow] windChip() for now
 * @param {number|null} [input.feelsLike] the card's feels-like
 * @param {object|null} [input.venue]
 * @returns {null | {
 *   rows: object[],
 *   now: { kmh: number|null, openKmh: number|null, gustKmh: number|null, direction: number|null, feelsLike: number|null },
 *   shelter: null | (ReturnType<typeof windFactorView> & { openKmh: number|null, hereKmh: number|null, tunnel: string|null }),
 *   warning: object|null,
 * }} null without the day's wind
 */
export function windTodayInputs({ dayWind, windNow = null, feelsLike = null, venue = null } = {}) {
    if (!dayWind) return null;
    const hereKmh = finite(windNow?.kmh);
    const factor = dayWind.factor ? windFactorView({
        ...dayWind.factor,
        note: dayWind.factor.note ?? getWindProfile(venue).venueNote,
        illustrative: Boolean(venue?.comfortProfilesIllustrative),
    }) : null;
    return {
        rows: Array.isArray(dayWind.rows) ? dayWind.rows : [],
        now: { kmh: hereKmh, openKmh: finite(dayWind.openAirKmh), gustKmh: finite(dayWind.gustKmh), direction: finite(dayWind.direction), feelsLike: finite(feelsLike) },
        shelter: factor ? {
            ...factor,
            openKmh: finite(dayWind.openAirKmh),
            hereKmh,
            tunnel: dayWind.exposure?.tunnel ? describeWindExposure(dayWind.exposure, 'now') : null,
        } : null,
        warning: dayWind.warning ?? null,
    };
}
