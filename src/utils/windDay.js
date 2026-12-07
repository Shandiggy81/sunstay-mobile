import { compassPoint } from './comfortDisplay.js';
import { windBand, windWord } from './venueConditionChips.js';
import {
    DAY_CHART_BASELINE, DAY_CHART_PEAK, DAY_CHART_WIDTH,
    clamp, dayAxis, dayMarker, dayNights, dayTicks, finite, round, runs, smoothLine, spansBetween,
} from './dayChart.js';

// A calm day stays low: the scale reaches at least this far, where the hill's old wind bars were full.
const SCALE_FLOOR_KMH = 45;
// Calm and light wind get the sheltered clay icon, breezier hours the windsock (windBand: 0 calm, 1 light, 2 breezy…).
const WINDSOCK_FROM_BAND = 2;
// The clay icon on the windiest hour is 36px: keep it inside the box down to a 272px-wide graph
// (a 320px phone), and above the time labels on a calm day.
const PEAK_INSET_X = 24;
const PEAK_LOWEST_Y = DAY_CHART_BASELINE - 26;

const kmhFromMs = ms => (finite(ms) != null && ms > 0 ? Math.round(ms * 3.6) : null);
const windIcon = kmh => ((windBand(kmh) ?? 0) >= WINDSOCK_FROM_BAND ? 'windsock' : 'wind-sheltered');

/**
 * The Wind & comfort panel's day graph, drawn like the "Today outside" hill
 * (outsideHill.js) on the same axis (dayChart.js), so an hour sits in the same
 * place on both and one time of day moves them together.
 *
 * Unlike the sun, the wind has no rise and set: the filled curve is the wind
 * at the venue hour by hour, carried flat to the edges of each run of
 * known hours. A pale band above it reaches the
 * gusts, under a dashed line. Calm and light-wind hours get the sheltered clay
 * icon, breezier ones the windsock, and every third hour says where the wind
 * comes from. Estimated hours can be faded and unknown hours leave gaps.
 *
 * @param {ReturnType<typeof import('./outsideToday.js').outsideToday>} model the hours, the chosen hour and sunrise and sunset
 * @param {{ rows?: object[], now?: { kmh?: number|null, gustKmh?: number|null, direction?: number|null, feelsLike?: number|null }|null }} [options]
 *   `rows` are the venue's wind rows for the day (venueDayWind().rows), for gusts, direction and feels-like;
 *   `now` is the panel's reading for this moment, so the current hour agrees with the figures above the graph
 * @returns {null | {
 *   width: number, baseline: number, scaleKmh: number,
 *   area: string, gustArea: string|null, gustLine: string|null,
 *   nights: Array<{ x0: number, x1: number }>, days: Array<{ x0: number, x1: number }>,
 *   faded: Array<{ x0: number, x1: number }>, solid: Array<{ x0: number, x1: number }>, estimates: { pattern: boolean, shelter: boolean },
 *   peak: { x: number, y: number, icon: 'windsock'|'wind-sheltered' },
 *   icons: Array<{ hour: number, x: number, icon: 'windsock'|'wind-sheltered' }>,
 *   ticks: Array<{ hour: number, x: number, label: string }>,
 *   directions: Array<{ hour: number, x: number, from: string, towards: number }>,
 *   marker: { x: number, labelX: number, label: string },
 *   readout: { hour: number, kmh: number|null, gustKmh: number|null, from: string|null, word: string|null, feelsLike: number|null,
 *     estimated: boolean, when: string, words: string, sentence: string },
 *   legend: Array<{ key: 'wind'|'gust'|'night', label: string }>,
 * }} null without wind to draw
 */
export function windDayChart(model, { rows = [], now = null } = {}) {
    const axis = dayAxis(model);
    if (!axis) return null;
    const { lanes, x } = axis;

    const rowByHour = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
        if (Number.isInteger(row?.hour) && !rowByHour.has(row.hour)) rowByHour.set(row.hour, row);
    }
    const hours = lanes.map(lane => {
        const row = rowByHour.get(lane.hour) ?? null;
        const live = now && lane.hour === model.nowHour && finite(now.kmh) != null ? now : null;
        const kmh = finite(live?.kmh) ?? finite(lane.windKmh);
        const gust = finite(live?.gustKmh) ?? kmhFromMs(row?.windExposure?.effectiveGustMs);
        const direction = finite(live?.direction) ?? finite(row?.windDirection);
        const feelsLike = finite(live?.feelsLike) ?? finite(row?.feelsLike);
        return {
            hour: lane.hour,
            label: lane.label,
            kmh: kmh == null ? null : Math.round(kmh),
            // Only a gust stronger than the wind is worth a band.
            gustKmh: kmh != null && gust != null && gust > kmh ? Math.round(gust) : null,
            from: compassPoint(direction),
            direction,
            feelsLike: feelsLike == null ? null : Math.round(feelsLike),
            estimated: live ? false : Boolean(lane.estimated),
            // From the usual daily pattern because the forecast stops short, rather than a shelter figure for another wind.
            pattern: !live && row?.source === 'estimate',
        };
    });
    const known = hours.filter(hour => hour.kmh != null);
    if (!known.length) return null;

    // Tall enough for the strongest gust, so the profile is never cut off.
    const scaleKmh = Math.max(SCALE_FLOOR_KMH, ...known.map(hour => hour.gustKmh ?? hour.kmh));
    const y = kmh => round(DAY_CHART_BASELINE - clamp(kmh / scaleKmh, 0, 1) * DAY_CHART_PEAK);
    const byHour = new Map(hours.map(hour => [hour.hour, hour]));
    const curves = (available, value) => runs(hours, available, x).map(({ first, last, x0, x1 }) => {
        const nodes = [];
        for (let hour = first.hour; hour <= last.hour; hour += 1) {
            nodes.push({ x: x(hour + 0.5), y: y(value(byHour.get(hour))) });
        }
        const line = smoothLine([{ x: x0, y: nodes[0].y }, ...nodes, { x: x1, y: nodes.at(-1).y }]);
        return { line, area: `M ${x0} ${DAY_CHART_BASELINE} L${line.slice(1)} L ${x1} ${DAY_CHART_BASELINE} Z` };
    });
    const windCurves = curves(hour => hour.kmh != null, hour => hour.kmh);
    const gustCurves = curves(hour => hour.gustKmh != null, hour => hour.gustKmh);
    const asPath = (segments, key) => segments.map(segment => segment[key]).join(' ');
    const toSpans = test => {
        return runs(hours, test, x).map(({ x0, x1 }) => ({ x0, x1 }));
    };

    // The windiest hour; on a steady day, the one nearest the middle rather than the first.
    const strongest = Math.max(...known.map(hour => hour.kmh));
    const middle = (lanes[0].hour + lanes.at(-1).hour + 1) / 2;
    const offMiddle = hour => Math.abs(hour.hour + 0.5 - middle);
    const windiest = known.filter(hour => hour.kmh === strongest)
        .reduce((best, hour) => (best === null || offMiddle(hour) < offMiddle(best) ? hour : best), null);
    const peak = {
        x: round(clamp(x(windiest.hour + 0.5), PEAK_INSET_X, DAY_CHART_WIDTH - PEAK_INSET_X)),
        y: Math.min(y(windiest.kmh), PEAK_LOWEST_Y),
        icon: windIcon(windiest.kmh),
    };

    const nights = dayNights(model, axis);
    const { labelled, ticks } = dayTicks(axis);
    const third = labelled.map(lane => byHour.get(lane.hour));
    const icons = third.filter(hour => hour.kmh != null)
        .map(hour => ({ hour: hour.hour, x: x(hour.hour + 0.5), icon: windIcon(hour.kmh) }));
    // Letters for where the wind comes from; an arrow can point the way it blows.
    const directions = third.filter(hour => hour.kmh != null && hour.from)
        .map(hour => ({ hour: hour.hour, x: x(hour.hour + 0.5), from: hour.from, towards: round((((hour.direction + 180) % 360) + 360) % 360) }));

    const chosen = byHour.get(model.selectedHour) ?? null;
    const when = model.isNow ? 'Now' : (chosen?.label ?? model.timeLabel ?? '');
    const word = chosen?.kmh != null ? windWord(chosen.kmh) : null;
    const words = chosen?.kmh == null
        ? 'no wind forecast for this hour.'
        : `${chosen.kmh} km/h here${chosen.from ? ` from ${chosen.from}` : ''}`
            + `${chosen.gustKmh != null ? `, gusts ${chosen.gustKmh}` : ''}. ${word}`
            + `${chosen.feelsLike != null ? `, feels like ${chosen.feelsLike}°` : ''}${chosen.estimated ? ' (estimate)' : ''}.`;
    const faded = hours.filter(hour => hour.estimated && hour.kmh != null);

    return {
        width: DAY_CHART_WIDTH,
        baseline: DAY_CHART_BASELINE,
        scaleKmh,
        area: asPath(windCurves, 'area'),
        gustArea: asPath(gustCurves, 'area') || null,
        gustLine: asPath(gustCurves, 'line') || null,
        nights,
        days: spansBetween(nights),
        faded: toSpans(hour => hour.kmh != null && hour.estimated),
        solid: toSpans(hour => hour.kmh != null && !hour.estimated),
        // Why the faded hours are estimates, for the note under the graph.
        estimates: { pattern: faded.some(hour => hour.pattern), shelter: faded.some(hour => !hour.pattern) },
        peak,
        icons,
        ticks,
        directions,
        marker: dayMarker(model, chosen?.kmh != null ? `${when} · ${chosen.kmh} km/h` : when),
        readout: {
            hour: model.selectedHour,
            kmh: chosen?.kmh ?? null,
            gustKmh: chosen?.gustKmh ?? null,
            from: chosen?.from ?? null,
            word,
            feelsLike: chosen?.feelsLike ?? null,
            estimated: Boolean(chosen?.estimated),
            when,
            words,
            sentence: `${when}: ${words}`,
        },
        legend: [
            { key: 'wind', label: 'Wind here' },
            gustCurves.length ? { key: 'gust', label: 'Gusts' } : null,
            nights.length ? { key: 'night', label: 'Night' } : null,
        ].filter(Boolean),
    };
}
