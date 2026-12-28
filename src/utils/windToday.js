/**
 * The "Wind here today" section, worked out away from React so it can be
 * tested: the day's hours (one column per hour of the card's day), the
 * chosen hour read out in words, the day's wind in a sentence, and the good
 * times to sit outside.
 *
 * It adds no new source of truth. The hours are outsideToday's lanes, the wind
 * is the venue's wind rows (venueDayWind), and "now" is the reading the card's
 * wind tile shows, so the section cannot disagree with the rest of the card.
 */
import { compassPoint } from './comfortDisplay.js';
import { toWindKmh, windDegrees } from './windUnits.js';
import { dayAxis, dayTicks, finite, round } from './dayChart.js';
import { directionName } from './roomProfiles.js';
import { formatHour } from './sunForecastState.js';
import { windBand, windWord } from './venueConditionChips.js';
import { windFactorView } from './windComfortView.js';
import { describeWindExposure } from './windExposure.js';
import { getWindProfile } from '../data/windIntelligence.js';

// Gusts below this aren't worth a mention in the sentence or the best stretch.
const GUSTS_WORTH_SAYING_KMH = 20;
// The levels getWindWarning gives advice worth repeating for.
const ADVICE_LEVELS = new Set(['orange', 'red']);
// "Too gusty to sit outside comfortably" starts at 14 m/s (WIND_LEVELS). getWindWarning reads gusts only for
// venues with their own wind profile, so good times hold every venue's gusts to it.
const TOO_GUSTY_KMH = 50;
const NO_WIND_NOW = 'Wind forecast unavailable here now.';
const NO_GOOD_TIME = 'No more hours in today’s forecast are sunny and not too windy.';
const EXTREME_HEAT = 'Too hot to suggest a time in the sun today. Extreme heat is forecast for the sunny, calmer hours.';
const TOO_GUSTY = 'Too gusty to suggest a time in the sun today. Strong gusts are forecast for the sunny hours.';
const NO_FORECAST_LATER = 'No wind forecast for later today.';

const round3 = value => Math.round(value * 1000) / 1000;
const kmhFromMs = ms => (finite(ms) != null && ms > 0 ? Math.round(ms * 3.6) : null);
const towardsOf = direction => (direction == null ? null : round((((direction + 180) % 360) + 360) % 360));
// Gusts worth a mention across several hours, to the nearest 5 km/h ("gusts near 35 km/h").
const gustsNear = gust => (gust != null && gust >= GUSTS_WORTH_SAYING_KMH ? Math.round(gust / 5) * 5 : null);

/**
 * The wind section's hours, the chosen hour read out, and the day in three parts.
 *
 * @param {ReturnType<typeof import('./outsideToday.js').outsideToday>} model the card's day model (lanes, now and the chosen hour)
 * @param {{ rows?: object[], now?: { kmh?: number|null, gustKmh?: number|null, direction?: number|null, feelsLike?: number|null, warningLevel?: string|null }|null }} [options]
 *   `rows` are the venue's wind rows for the day (venueDayWind().rows), for gusts, direction and feels-like;
 *   `now` is the live reading the card's tiles show, which replaces the current hour's figures when it has a speed;
 * @returns {null | {
 *   columns: Array<{ hour: number, label: string, kmh: number|null, band: number|null, gustKmh: number|null,
 *     from: string|null, towards: number|null, feelsLike: number|null, estimated: boolean, pattern: boolean, tooGusty: boolean, (never a good time to sit outside)
 *     past: boolean, night: boolean, chosen: boolean }>,
 *   ticks: Array<{ hour: number, label: string, at: number }>,
 *   readout: { hour: number, when: string, kmh: number|null, gustKmh: number|null, from: string|null, fromText: string|null,
 *     towards: number|null, word: string|null, feelsLike: number|null, estimated: boolean, detail: string, sentence: string },
 *   parts: Array<{ key: string, label: string, word: string, kmh: number }>, what is left of the morning, afternoon and evening, each by its windiest hour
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
            // Only a gust stronger than the wind is worth a ghost.
            gustKmh: kmh != null && gust != null && gust > kmh ? Math.round(gust) : null,
            feelsLike: feelsLike == null ? null : Math.round(feelsLike),
            // A gap has no wind to estimate.
            estimated: live ? false : kmh != null && Boolean(lane.estimated),
            // From the usual daily pattern because the forecast stops short, rather than a shelter figure for another wind.
            pattern: !live && row?.source === 'estimate',
            tooGusty: kmh != null && (ADVICE_LEVELS.has(live?.warningLevel ?? row?.windWarning?.level) || (gust != null && Math.round(gust) >= TOO_GUSTY_KMH)),
        };
    });
    if (!hours.some(hour => hour.kmh != null)) return null;

    // Tall enough for the strongest gust, so no bar or ghost is cut off.
    const columns = hours.map(({ lane, direction, kmh, gustKmh, feelsLike, estimated, pattern, tooGusty }) => ({
        hour: lane.hour,
        timestamp: rowByHour.get(lane.hour)?.time?.getTime?.() ?? null,
        regionalKmh: toWindKmh(rowByHour.get(lane.hour)?.wind),
        label: lane.label,
        kmh,
        band: windBand(kmh),
        gustKmh,
        from: compassPoint(direction),
        towards: towardsOf(direction),
        feelsLike,
        estimated,
        pattern,
        tooGusty,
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
        date: model.date ?? null,
        timezone: model.timezone ?? null,
        columns,
        // How far along the hour slider each label sits, 0 to 1.
        ticks: ticks.map(tick => ({ hour: tick.hour, label: tick.label,
            at: round3(columns.findIndex(column => column.hour === tick.hour) / Math.max(1, columns.length - 1)) })),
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
        parts: dayParts(columns),
        // Why some hours are estimates, for the note under the day's parts.
        estimates: { pattern: faded.some(column => column.pattern), shelter: faded.some(column => !column.pattern) },
    };
}

const columnsOf = chart => (Array.isArray(chart?.columns) ? chart.columns : []);
const largest = values => {
    const known = values.filter(value => finite(value) != null);
    return known.length ? Math.max(...known) : null;
};

const DAY_PARTS = Object.freeze([
    { key: 'morning', label: 'Morning', from: 0, to: 12 },
    { key: 'afternoon', label: 'Afternoon', from: 12, to: 17 },
    { key: 'evening', label: 'Evening', from: 17, to: 24 },
]);

/** What is left of the day in up to three parts, each worded by its windiest hour. */
function dayParts(columns) {
    return DAY_PARTS.flatMap(({ key, label, from, to }) => {
        const kmh = largest(columns.filter(column => !column.past && column.hour >= from && column.hour < to).map(column => column.kmh));
        return kmh == null ? [] : [{ key, label, word: windWord(kmh), kmh }];
    });
}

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
 * day (full sun, a comfortable wind, no extreme heat, and no gusts the card
 * warns about), the longest run of
 * them as the best stretch (the earlier one when two tie), and the other runs
 * as also good. When now is the only hour it can judge and
 * later daylight hours have no wind forecast, it names no best stretch and
 * says the forecast is missing rather than that no hour is good.
 *
 * @param {{ nowHour: number, isNow: boolean, selectedHour: number, extremeHeatHours?: number[], slots?: Array<{ hour: number, good: boolean }> }} model
 * @param {ReturnType<typeof windTodayChart>} chart
 * @returns {null | {
 *   best: null | { start: number, end: number, range: string, facts: Array<{ key: string, label: string, value: string }>, brief: string|null },
 *   also: string[], the other good stretches ("12pm – 2pm")
 *   empty: string|null,
 *   why: null | 'unknown' | 'heat' | 'gusts' | 'none', why there is no best stretch
 * }} null without a chart: with no wind at all there is nothing to judge by
 */
export function goodTimes(model, chart, visitHours = null) {
    if (!chart || !model) return null;
    const { nowHour } = model;
    const byHour = new Map(columnsOf(chart).map(column => [column.hour, column]));
    const slots = Array.isArray(model.slots) ? model.slots : [];
    const extremeHeat = new Set(model.extremeHeatHours);
    const sunnyAndLessWindy = slots.filter(slot => slot?.good && Number.isInteger(slot.hour));
    const tooGusty = hour => Boolean(byHour.get(hour)?.tooGusty);
    const good = sunnyAndLessWindy.filter(slot => !extremeHeat.has(slot.hour) && !tooGusty(slot.hour));
    const withinVisitHours = (start, end) => !visitHours || visitHours.windows.some(w =>
        end * 60 > w.start && start * 60 < w.end && end * 60 > visitHours.minuteNow);
    const heatBlocked = sunnyAndLessWindy.some(({ hour }) =>
        extremeHeat.has(hour) && withinVisitHours(hour, hour + 1));
    const gustBlocked = sunnyAndLessWindy.some(({ hour }) => tooGusty(hour) && withinVisitHours(hour, hour + 1));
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
    const startHour = visitHours ? visitHours.minuteNow / 60 : nowHour;
    const rangeOf = run => `${run.start === startHour ? 'Now' : formatHour(run.start)} – ${formatHour(run.end)}`;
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
        const facts = [
            lo != null && { key: 'feels', label: 'Feels like', value: lo === hi ? `${lo}°C` : `${lo}–${hi}°C` },
            wind != null && { key: 'wind', label: 'Wind', value: windWord(wind).replace(' wind', '') },
            near != null && { key: 'gusts', label: 'Gusts near', value: `${near} km/h` },
        ].filter(Boolean);
        best = {
            start: longest.start,
            end: longest.end,
            range: rangeOf(longest),
            facts,
            // The same facts for the card's small tile: "21–22°C · light wind", never split at the dash.
            brief: [lo != null && (lo === hi ? `${lo}°C` : `${lo}\u2060–\u2060${hi}°C`), wind != null && (lo != null ? windWord(wind).toLowerCase() : windWord(wind))].filter(Boolean).join(' · ') || null,
        };
    }

    const none = best ? null : blind ? 'unknown' : heatBlocked ? 'heat' : gustBlocked ? 'gusts' : 'none';
    const also = longest ? candidates.filter(run => run !== longest).map(rangeOf) : [];
    return { best, also, why: none, empty: blind ? NO_FORECAST_LATER : !best && heatBlocked ? EXTREME_HEAT : !best && gustBlocked ? TOO_GUSTY : !visitHours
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
 *   now: { kmh: number|null, openKmh: number|null, gustKmh: number|null, direction: number|null, feelsLike: number|null, warningLevel: string|null },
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
        now: { kmh: hereKmh, openKmh: finite(dayWind.openAirKmh), gustKmh: finite(dayWind.gustKmh), direction: finite(dayWind.direction), feelsLike: finite(feelsLike),
            warningLevel: dayWind.warning?.level ?? null },
        shelter: factor ? {
            ...factor,
            openKmh: finite(dayWind.openAirKmh),
            hereKmh,
            tunnel: dayWind.exposure?.tunnel ? describeWindExposure(dayWind.exposure, 'now') : null,
        } : null,
        warning: dayWind.warning ?? null,
    };
}
