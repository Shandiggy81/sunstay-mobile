/**
 * The clay scene at the top of the venue card: every decision the picture
 * makes, as pure helpers over the card's day model (outsideToday).
 *
 * Points are in 0–1 coordinates. x runs along the day from sunrise (0) to
 * sunset (1); y is the sun's height, its altitude over 90°, so summer arcs
 * ride high and winter arcs low. Only the sun's path, the sun times and the
 * sun stretch are this venue's; the buildings in the picture are generic.
 */
import { PART_SUN_FRACTION } from './microclimate.js';
import { getSunPositionAt } from './solarCalculator.js';
import { formatDuration, formatHour } from './sunForecastState.js';
import { venueHour, venueTimeAt } from './venueTime.js';

const DEFAULT_TIME_ZONE = 'Australia/Melbourne';
const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const clamp01 = value => Math.min(1, Math.max(0, value));
const hasSunTimes = (sunrise, sunset) => finite(sunrise) != null && finite(sunset) != null && sunrise < sunset;

// Venue-local decimal hour, seconds dropped, as the card's sun sentence prints it.
function localHour(value, timeZone) {
    const ms = value instanceof Date ? value.getTime() : finite(value);
    if (ms == null || Number.isNaN(ms)) return null;
    try { return venueHour(new Date(ms), timeZone); } catch { return null; }
}

/**
 * The sun's path across today, from sunrise to sunset.
 *
 * @param {{ lat: number, lng: number, dayKey: string, timeZone?: string, sunriseHour: number|null, sunsetHour: number|null, stepMinutes?: number }} input
 *   `dayKey` is the venue-local YYYY-MM-DD; sunrise and sunset are local decimal hours
 * @returns {Array<{ hour: number, x: number, y: number }>} empty without sun times or a place
 */
export function sunArc({ lat, lng, dayKey, timeZone = DEFAULT_TIME_ZONE, sunriseHour, sunsetHour, stepMinutes = 15 } = {}) {
    if (!hasSunTimes(sunriseHour, sunsetHour) || finite(lat) == null || finite(lng) == null) return [];
    const span = sunsetHour - sunriseHour;
    const step = (finite(stepMinutes) > 0 ? stepMinutes : 15) / 60;
    const hours = [];
    for (let i = 0; sunriseHour + i * step < sunsetHour - 1e-9; i += 1) hours.push(sunriseHour + i * step);
    hours.push(sunsetHour);
    const arc = [];
    for (const hour of hours) {
        let altitude;
        try { altitude = getSunPositionAt(lat, lng, venueTimeAt(dayKey, hour, timeZone)).altitude; } catch { return []; }
        if (finite(altitude) == null) return [];
        arc.push({ hour, x: (hour - sunriseHour) / span, y: clamp01(altitude / 90) });
    }
    return arc;
}

/**
 * Where the sun sits on the path at a local hour, or null outside the day.
 *
 * @param {Array<{ hour: number, x: number, y: number }>} arc sunArc() result
 * @param {number} hour local decimal hour
 * @returns {{ x: number, y: number } | null}
 */
export function sunOnArc(arc, hour) {
    if (!Array.isArray(arc) || arc.length === 0 || finite(hour) == null) return null;
    const last = arc[arc.length - 1];
    if (hour < arc[0].hour || hour > last.hour) return null;
    for (let i = 1; i < arc.length; i += 1) {
        const a = arc[i - 1];
        const b = arc[i];
        if (hour <= b.hour) {
            const t = b.hour === a.hour ? 0 : (hour - a.hour) / (b.hour - a.hour);
            return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        }
    }
    return { x: last.x, y: last.y };
}

/**
 * The part of the path between two local hours, its ends on the path.
 *
 * @param {Array<{ hour: number, x: number, y: number }>} arc sunArc() result
 * @param {number} start
 * @param {number} end
 * @returns {Array<{ x: number, y: number }>} empty when the hours miss the day
 */
export function arcSlice(arc, start, end) {
    if (!Array.isArray(arc) || arc.length === 0 || finite(start) == null || finite(end) == null) return [];
    const from = Math.max(start, arc[0].hour);
    const to = Math.min(end, arc[arc.length - 1].hour);
    if (!(from < to)) return [];
    const inside = arc.filter(point => point.hour > from && point.hour < to).map(({ x, y }) => ({ x, y }));
    return [sunOnArc(arc, from), ...inside, sunOnArc(arc, to)];
}

/**
 * When sun reaches this spot today, as local decimal hours.
 *
 * Today's windows give it to the minute, one stretch each. The year-round
 * curve gives whole hours lit at least PART_SUN_FRACTION. With no shade
 * source the whole daylight is the stretch. Stretches stay inside daylight.
 *
 * @param {ReturnType<import('./outsideToday.js').outsideToday>} model
 * @param {{ windows?: Array<{ start: Date|number, end: Date|number }>|null, timeZone?: string }} [input]
 * @returns {Array<{ start: number, end: number }>}
 */
export function sceneStretches(model, { windows = null, timeZone = DEFAULT_TIME_ZONE } = {}) {
    if (!model) return [];
    const sunrise = finite(model.sunriseHour);
    const sunset = finite(model.sunsetHour);
    const known = hasSunTimes(sunrise, sunset);
    const keep = spans => spans
        .map(([start, end]) => (known ? [Math.max(start, sunrise), Math.min(end, sunset)] : [start, end]))
        .filter(([start, end]) => end > start)
        .map(([start, end]) => ({ start, end }));
    if (model.shadeSource === 'windows') {
        return keep((Array.isArray(windows) ? windows : [])
            .map(window => [localHour(window?.start, timeZone), localHour(window?.end, timeZone)])
            .filter(([start, end]) => start != null && end != null));
    }
    if (model.shadeSource === 'curve') {
        const runs = [];
        let run = null;
        for (const lane of Array.isArray(model.lanes) ? model.lanes : []) {
            if (finite(lane?.share) != null && lane.share >= PART_SUN_FRACTION) {
                if (run && lane.hour === run[1]) run[1] = lane.hour + 1;
                else { run = [lane.hour, lane.hour + 1]; runs.push(run); }
            } else {
                run = null;
            }
        }
        return keep(runs);
    }
    return known ? [{ start: sunrise, end: sunset }] : [];
}

// The narrowest path the labels must fit, at 320 wide, and the label sizes in px.
const LABEL_FIT_WIDTH = 260;
const LABEL_CHAR_PX = 7;
const LABEL_PAD_PX = 8;
const LABEL_GAP_PX = 4;

/**
 * The times at the ends of the sun stretches. Every stretch gets both ends
 * when they fit; when neighbours would collide only the first start and the
 * last end stay, and when even those collide only the start.
 *
 * @param {Array<{ start: number, end: number }>} stretches sceneStretches() result
 * @param {{ sunriseHour: number|null, sunsetHour: number|null }} model
 * @returns {Array<{ hour: number, x: number, text: string, edge: 'start'|'end' }>}
 */
export function stretchLabels(stretches, model) {
    const sunrise = finite(model?.sunriseHour);
    const sunset = finite(model?.sunsetHour);
    if (!hasSunTimes(sunrise, sunset) || !Array.isArray(stretches) || stretches.length === 0) return [];
    const label = (hour, edge) => ({ hour, x: (hour - sunrise) / (sunset - sunrise), text: formatHour(hour), edge });
    const width = text => LABEL_CHAR_PX * text.length + LABEL_PAD_PX;
    const collide = (a, b) => Math.abs(a.x - b.x) * LABEL_FIT_WIDTH < (width(a.text) + width(b.text)) / 2 + LABEL_GAP_PX;
    const labels = stretches.flatMap(stretch => [label(stretch.start, 'start'), label(stretch.end, 'end')]);
    if (labels.every((current, i) => i === 0 || !collide(labels[i - 1], current))) return labels;
    const ends = [labels[0], labels[labels.length - 1]];
    return collide(ends[0], ends[1]) ? [ends[0]] : ends;
}

/**
 * Stage 2's forecast on the sun stretch ("gold sinks"). Under the whole
 * stretch lies the clear-sky sun the buildings let in; over it, gold covers
 * each hour's forecast share of that hour's part of the stretch, centred in
 * it. A sunny day is one unbroken gold line; a rain hour has no gold.
 *
 * @param {{ lanes?: Array<{ hour: number, forecast?: number|null }> }} model
 * @param {Array<{ start: number, end: number }>} stretches sceneStretches() result
 * @returns {{ clear: Array<[number, number]>, gold: Array<[number, number]>, sunk: boolean }}
 *   `sunk` when any part of the stretch gets less than its full sun
 */
export function stretchLayers(model, stretches) {
    const spans = (Array.isArray(stretches) ? stretches : [])
        .filter(stretch => finite(stretch?.start) != null && finite(stretch?.end) != null && stretch.end > stretch.start);
    const shareAt = new Map((Array.isArray(model?.lanes) ? model.lanes : []).map(lane => [lane?.hour, lane?.forecast]));
    const pieces = [];
    let sunk = false;
    for (const { start, end } of spans) {
        for (let hour = Math.floor(start); hour < end; hour += 1) {
            const a = Math.max(start, hour);
            const b = Math.min(end, hour + 1);
            if (!(b > a)) continue;
            const share = finite(shareAt.get(hour)) ?? 0;
            if (share < 1) sunk = true;
            if (share >= 1) {
                pieces.push([a, b]);
            } else if (share > 0) {
                const half = ((b - a) * share) / 2;
                const middle = (a + b) / 2;
                pieces.push([middle - half, middle + half]);
            }
        }
    }
    const gold = [];
    for (const piece of pieces) {
        const last = gold[gold.length - 1];
        if (last && piece[0] - last[1] < 1e-9) last[1] = Math.max(last[1], piece[1]);
        else gold.push([...piece]);
    }
    return { clear: spans.map(({ start, end }) => [start, end]), gold, sunk };
}

/**
 * The key under the time control (stage-2 design §5). Numbers show only when
 * the shade is today's windows: they are the sun moments' own totals, passed
 * in, so they always match that panel. The year-round curve gets swatches
 * without numbers.
 *
 * @param {ReturnType<import('./outsideToday.js').outsideToday>} model
 * @param {{ layers?: ReturnType<typeof stretchLayers>|null, totals?: { totalMinutes: number, clearSky: boolean, forecastMinutes: number|null }|null }} [input]
 * @returns {{ rows: Array<{ key: 'daylight'|'clear'|'forecast'|'direct', text: string }>, note: string|null }}
 */
export function sceneKey(model, { layers = null, totals = null } = {}) {
    if (!model) return { rows: [], note: null };
    const sunrise = finite(model.sunriseHour);
    const sunset = finite(model.sunsetHour);
    const rows = [];
    if (hasSunTimes(sunrise, sunset)) rows.push({ key: 'daylight', text: `Daylight · ${formatHour(sunrise)} – ${formatHour(sunset)}` });
    if (totals && model.shadeSource === 'windows') {
        const total = Math.round(finite(totals.totalMinutes) ?? 0);
        const forecast = Math.round(finite(totals.forecastMinutes) ?? 0);
        if (total <= 0) {
            rows.push({ key: 'clear', text: 'Clear-sky sun · none' });
        } else if (totals.clearSky) {
            rows.push({ key: 'clear', text: `Clear-sky sun · ${formatDuration(total)}` });
            rows.push({ key: 'forecast', text: forecast > 0 ? `Forecast sun · about ${formatDuration(forecast)}` : 'Forecast sun · none' });
        } else {
            rows.push({ key: 'direct', text: `Direct sun · ${formatDuration(total)}` });
        }
    } else if (layers?.clear?.length) {
        if (layers.sunk) rows.push({ key: 'clear', text: 'Clear-sky sun' }, { key: 'forecast', text: 'Forecast sun' });
        else rows.push({ key: 'direct', text: 'Direct sun' });
    }
    const note = model.shadeSource === 'curve' ? 'Building shade here is averaged over the year.'
        : model.shadeSource == null ? 'The buildings around this venue are not mapped yet, so the picture shows the sky only.'
            : null;
    return { rows, note };
}
