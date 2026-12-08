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
import { DAY_CHART_WIDTH, dayAxis, dayTicks, finite, round } from './dayChart.js';
import { directionName } from './roomProfiles.js';
import { formatHour } from './sunForecastState.js';
import { windWord } from './venueConditionChips.js';

// A calm day stays low: the scale reaches at least this far, where the hill's old wind bars were full.
const SCALE_FLOOR_KMH = 45;
// Hours whose sun state counts as the forecast's sun on the strip.
const SUNNY_STATES = new Set(['sun', 'part']);

const round3 = value => Math.round(value * 1000) / 1000;
const kmhFromMs = ms => (finite(ms) != null && ms > 0 ? Math.round(ms * 3.6) : null);
const levelOf = (kmh, scaleKmh) => (kmh == null ? 0 : round3(Math.min(1, Math.max(0, kmh / scaleKmh))));
const towardsOf = direction => (direction == null ? null : round((((direction + 180) % 360) + 360) % 360));

/**
 * The wind section's hour chart.
 *
 * @param {ReturnType<typeof import('./outsideToday.js').outsideToday>} model the card's day model (lanes, now and the chosen hour)
 * @param {{ rows?: object[], now?: { kmh?: number|null, gustKmh?: number|null, direction?: number|null, feelsLike?: number|null }|null, showSun?: boolean }} [options]
 *   `rows` are the venue's wind rows for the day (venueDayWind().rows), for gusts, direction and feels-like;
 *   `now` is the live reading the card's tiles show, which replaces the current hour's figures when it has a speed;
 *   `showSun` adds the sun strip (venue cards; stay cards leave it out)
 * @returns {null | {
 *   scaleKmh: number,
 *   columns: Array<{ hour: number, label: string, kmh: number|null, gustKmh: number|null, level: number, gustLevel: number,
 *     from: string|null, towards: number|null, feelsLike: number|null, estimated: boolean, pattern: boolean,
 *     past: boolean, night: boolean, chosen: boolean, sun: null | { clear: number, forecast: number } }>,
 *   ticks: Array<{ hour: number, label: string, at: number }>,
 *   readout: { hour: number, when: string, kmh: number|null, gustKmh: number|null, from: string|null, fromText: string|null,
 *     towards: number|null, word: string|null, feelsLike: number|null, estimated: boolean, detail: string, sentence: string },
 *   legend: Array<{ key: 'wind'|'gust'|'sun', label: string }>,
 *   estimates: { pattern: boolean, shelter: boolean },
 * }} null without a model or without any hour of known wind
 */
export function windTodayChart(model, { rows = [], now = null, showSun = false } = {}) {
    const axis = dayAxis(model);
    if (!axis) return null;

    const rowByHour = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
        if (Number.isInteger(row?.hour) && !rowByHour.has(row.hour)) rowByHour.set(row.hour, row);
    }
    const hours = axis.lanes.map(lane => {
        const row = rowByHour.get(lane.hour) ?? null;
        const live = now && lane.hour === model.nowHour && finite(now.kmh) != null ? now : null;
        const kmh = finite(live?.kmh) ?? finite(lane.windKmh);
        const gust = finite(live?.gustKmh) ?? kmhFromMs(row?.windExposure?.effectiveGustMs);
        // A gap has no wind to point: no arrow and no letters.
        const direction = kmh == null ? null : finite(live?.direction) ?? finite(row?.windDirection);
        const feelsLike = finite(live?.feelsLike) ?? finite(row?.feelsLike);
        return {
            lane,
            direction,
            kmh: kmh == null ? null : Math.round(kmh),
            // Only a gust stronger than the wind is worth a ghost.
            gustKmh: kmh != null && gust != null && gust > kmh ? Math.round(gust) : null,
            feelsLike: feelsLike == null ? null : Math.round(feelsLike),
            estimated: live ? false : Boolean(lane.estimated),
            // From the usual daily pattern because the forecast stops short, rather than a shelter figure for another wind.
            pattern: !live && row?.source === 'estimate',
        };
    });
    const known = hours.filter(hour => hour.kmh != null);
    if (!known.length) return null;

    // Tall enough for the strongest gust, so no bar or ghost is cut off.
    const scaleKmh = Math.max(SCALE_FLOOR_KMH, ...known.map(hour => hour.gustKmh ?? hour.kmh));
    const columns = hours.map(({ lane, direction, kmh, gustKmh, feelsLike, estimated, pattern }) => ({
        hour: lane.hour,
        label: lane.label,
        kmh,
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
        // The share of the hour with sun on the spot on a clear day, and the forecast's share of it.
        sun: showSun
            ? { clear: lane.share, forecast: SUNNY_STATES.has(lane.sun) ? lane.share : 0 }
            : null,
    }));

    const { ticks } = dayTicks(axis);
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
        gustKmh != null ? `Gusts ${gustKmh} km/h` : null,
        feelsLike != null ? `feels like ${feelsLike}°` : null,
    ].filter(Boolean).join(' · ');
    const detail = detailParts ? detailParts[0].toUpperCase() + detailParts.slice(1) : '';
    const sentence = kmh == null
        ? `${when}: no wind forecast for this hour.`
        : `${when}: ${kmh} km/h here${fromText ? ` ${fromText}` : ''}${gustKmh != null ? `, gusts ${gustKmh} km/h` : ''}.`
            + ` ${word}${estimated ? ' (estimate)' : ''}.`;
    const faded = columns.filter(column => column.estimated && column.kmh != null);

    return {
        scaleKmh,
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
            { key: 'wind', label: 'Wind here' },
            columns.some(column => column.gustKmh != null) ? { key: 'gust', label: 'Gusts' } : null,
            showSun ? { key: 'sun', label: 'Sun' } : null,
        ].filter(Boolean),
        // Why the faded hours are estimates, for the note under the chart.
        estimates: { pattern: faded.some(column => column.pattern), shelter: faded.some(column => !column.pattern) },
    };
}
