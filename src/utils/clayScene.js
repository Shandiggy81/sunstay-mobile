/**
 * The clay scene at the top of the venue card: every decision the picture
 * makes, as pure helpers over the card's day model (outsideToday).
 *
 * Points are in 0–1 coordinates. x runs along the day from sunrise (0) to
 * sunset (1); y is the sun's height, its altitude over 90°, so summer arcs
 * ride high and winter arcs low. Only the sun's path, the sun times and the
 * sun stretch are this venue's; the buildings in the picture are generic.
 */
import { venueIconName } from './clayIcons.js';
import { PART_SUN_FRACTION } from './microclimate.js';
import { getSunPositionAt } from './solarCalculator.js';
import { formatDuration, formatHour } from './sunForecastState.js';
import { clearSkyTotal } from './sunWindowsCard.js';
import { venueSunCardType } from './venueSunCardType.js';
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

// The design's state table: the sky icons at the sun's place, and the light on the spot.
const SKY_ICONS = Object.freeze({ sun: ['sun'], part: ['sun'], shade: ['sun'], cloud: ['sun', 'cloud'], rain: ['rain'], dawn: ['night'], dark: ['night'] });
const LIGHT = Object.freeze({ sun: 'full', part: 'half', shade: 'shadow' });

/**
 * How the chosen hour looks. The state is the verdict's own for that hour
 * (model.hourStates), so the picture never disagrees with the words.
 *
 * @param {ReturnType<import('./outsideToday.js').outsideToday>} model
 * @param {{ arc?: Array<{ hour: number, x: number, y: number }> }} [input] sunArc() result
 * @returns {{ state: string, phase: 'night'|'dawn'|'morning'|'day'|'evening', skyIcons: string[],
 *   light: 'full'|'half'|'shadow'|'none', muted: boolean, dim: boolean, stars: boolean, sun: { x: number, y: number }|null }}
 *   `state` is 'unknown' where the forecast doesn't cover the hour; `sun` is where the sun sits, mid-hour,
 *   held at sunrise or sunset when now's live reading lights an hour whose middle is outside the day
 */
export function sceneLook(model, { arc = [] } = {}) {
    const hour = finite(model?.selectedHour);
    const state = (hour != null && model?.hourStates?.[hour]) || 'unknown';
    const night = state === 'dawn' || state === 'dark';
    const sunrise = finite(model?.sunriseHour);
    const sunset = finite(model?.sunsetHour);
    const middle = (hour ?? 12) + 0.5;
    const onPath = hasSunTimes(sunrise, sunset) ? Math.min(Math.max(middle, sunrise), sunset) : middle;
    const phase = state === 'dark' ? 'night'
        : state === 'dawn' ? 'dawn'
            : !hasSunTimes(sunrise, sunset) ? 'day'
                : middle < sunrise + 1 ? 'morning'
                    : middle >= sunset - 1.5 ? 'evening'
                        : 'day';
    return {
        state,
        phase,
        skyIcons: [...(SKY_ICONS[state] ?? [])],
        light: LIGHT[state] ?? 'none',
        muted: state === 'shade' || state === 'rain',
        dim: night,
        stars: state === 'dark',
        sun: night || hour == null ? null : sunOnArc(arc, onPath),
    };
}

/**
 * The bold title under the scene for the chosen hour ("In the sun until
 * 7:26pm"). It follows the hour states, so it can't disagree with the
 * verdict; a time sharpens to a window's minute only where the buildings,
 * not cloud, set it, and never runs past sunset. "Raining" is only for rain
 * falling now (#328). `at` is the time it names, or null where it names none:
 * the sentence under it then gives no sun time of its own (cardSunSentence).
 *
 * @param {ReturnType<import('./outsideToday.js').outsideToday>} model
 * @param {{ stretches?: Array<{ start: number, end: number }> }} [input] sceneStretches() result
 * @returns {{ text: string, spoken: string, at: number|null } | null} null where the forecast doesn't cover the hour
 */
export function sceneTitle(model, { stretches = [] } = {}) {
    const h = finite(model?.selectedHour);
    const states = Array.isArray(model?.hourStates) ? model.hourStates : [];
    const state = h == null ? null : states[h] ?? null;
    if (state == null) return null;
    const spans = Array.isArray(stretches) ? stretches : [];
    const lanes = Array.isArray(model.lanes) ? model.lanes : [];
    const sunrise = finite(model.sunriseHour);
    const sunset = finite(model.sunsetHour);
    const skyAt = x => lanes.find(lane => lane.hour === Math.floor(x))?.sky;
    // A whole hour moves to a stretch's exact minute when that minute falls within the hour and the sky there is clear.
    const sharpen = (wholeHour, edge) => {
        for (const stretch of spans) {
            if (edge === 'end' ? !(stretch.end > h) : !(stretch.start > h)) continue;
            const exact = stretch[edge];
            const sky = skyAt(exact);
            if (Math.abs(exact - wholeHour) < 1 && (sky === 'sun' || sky === 'night')) return exact;
        }
        return wholeHour;
    };
    const cap = time => (sunset == null ? time : Math.min(time, sunset));
    const laterHour = test => {
        for (let hour = h + 1; hour < states.length; hour += 1) if (test(states[hour] ?? null)) return hour;
        return null;
    };
    let text;
    let at = null;
    if (state === 'sun' || state === 'part') {
        const change = laterHour(next => next !== state);
        if (change != null) at = cap(sharpen(change, 'end'));
        text = `${state === 'sun' ? 'In the sun' : 'Part sun'}${at == null ? '' : ` until ${formatHour(at)}`}`;
    } else if (state === 'shade' || state === 'cloud') {
        const next = laterHour(later => later === 'sun' || later === 'part');
        if (next != null) at = sharpen(next, 'start');
        if (at != null) text = `${state === 'shade' ? 'In shade' : 'Cloudy'} · sun from ${formatHour(at)}`;
        else if (state === 'shade') text = spans.some(stretch => stretch.end > h + 1) ? 'In shade' : 'In shade for the rest of the day';
        else text = 'Cloudy';
    } else if (state === 'rain') {
        text = model.raining ? 'Raining' : 'Rain likely';
    } else if (state === 'dawn') {
        at = sunrise;
        text = sunrise == null ? 'Before sunrise' : `Before sunrise · sunrise ${formatHour(sunrise)}`;
    } else if (state === 'dark') {
        text = 'After dark';
    } else {
        return null;
    }
    return { text, spoken: text.replaceAll(' · ', ', '), at };
}

const lowerFirst = text => text.charAt(0).toLowerCase() + text.slice(1);
const joinParts = parts => (parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

/**
 * The scene's text alternative: the spot, the hour, its state and today's sun
 * times. "The courtyard at 2pm: in the sun until 7:26pm. Sun reaches it from
 * 12:01pm to 7:26pm today."
 *
 * @param {ReturnType<import('./outsideToday.js').outsideToday>} model
 * @param {{ spot?: { name: string }|null, title?: { spoken: string }|null, stretches?: Array<{ start: number, end: number }> }} [input]
 * @returns {string}
 */
export function sceneLabel(model, { spot = null, title = null, stretches = [] } = {}) {
    if (!model) return '';
    const name = spot?.name || 'This spot';
    const when = model.isNow ? 'now' : `at ${model.timeLabel}`;
    const words = title?.spoken ? lowerFirst(title.spoken) : 'no forecast for this hour yet';
    const spans = Array.isArray(stretches) ? stretches : [];
    const parts = joinParts(spans.map(stretch => `from ${formatHour(stretch.start)} to ${formatHour(stretch.end)}`));
    const sunrise = finite(model.sunriseHour);
    const sunset = finite(model.sunsetHour);
    let reach = null;
    if (model.shadeSource === 'windows') reach = spans.length ? `Sun reaches it ${parts} today.` : 'No sun reaches it today.';
    else if (model.shadeSource === 'curve') reach = spans.length ? `Sun usually reaches it ${parts}.` : 'Sun rarely reaches it.';
    else if (hasSunTimes(sunrise, sunset)) reach = `Daylight from ${formatHour(sunrise)} to ${formatHour(sunset)} today.`;
    return `${name} ${when}: ${words}.${reach ? ` ${reach}` : ''}`;
}

/**
 * The time control's track, coloured by the day: slate for night, cream for
 * daylight, gold for sun and pale gold for part sun. It reads the hour states,
 * so now follows the card's live reading.
 *
 * @param {ReturnType<import('./outsideToday.js').outsideToday>} model
 * @returns {Array<{ hour: number, tone: 'night'|'day'|'sun'|'part' }>} one entry per lane
 */
export function sceneTrack(model) {
    const states = Array.isArray(model?.hourStates) ? model.hourStates : [];
    return (Array.isArray(model?.lanes) ? model.lanes : []).map((lane) => {
        const state = states[lane.hour] ?? null;
        const tone = state === 'dark' || state === 'dawn' ? 'night'
            : state === 'sun' || state === 'part' ? state
                : state == null ? (lane.sky === 'night' ? 'night' : 'day')
                    : 'day';
        return { hour: lane.hour, tone };
    });
}

// The clay icon on the ground, by the venue's outdoor space.
const SPOTS = Object.freeze({
    rooftop: Object.freeze({ icon: 'rooftop-terrace', name: 'The rooftop' }),
    'beer-garden': Object.freeze({ icon: 'beer-garden', name: 'The beer garden' }),
    courtyard: Object.freeze({ icon: 'courtyard-terrace', name: 'The courtyard' }),
    cafe: Object.freeze({ icon: 'balcony-coffee', name: 'The outdoor tables' }),
});
const NO_SPOT = Object.freeze({ icon: 'map-pin', name: 'This spot' });

/**
 * The spot drawn on the ground: the venue type's outdoor space, or the
 * venue's own clay icon as "This spot" when no outdoor space is known.
 *
 * @param {object} venue
 * @returns {{ icon: string, name: string }}
 */
export function sceneSpot(venue) {
    const spot = SPOTS[venueSunCardType(venue)];
    return spot ? { ...spot } : { icon: venueIconName(venue), name: NO_SPOT.name };
}

/**
 * What the scene needs beyond the day model. The guest card and the partner
 * Sun tab both build it here, so they draw the same scene. The key's totals
 * are the sun moments panel's own call (clearSkyTotal), so they always match.
 *
 * @param {{ venue: object, lat: number, lng: number, daily?: { windows?: Array<object>, totalMinutes?: number }|null,
 *   forecast?: object|null, dayKey: string, timeZone?: string }} input `daily` is the card's outdoorDay
 * @returns {{ spot: { icon: string, name: string }, lat: number, lng: number, windows: Array<object>|null,
 *   totals: null | { totalMinutes: number, clearSky: boolean, forecastMinutes: number|null, forecastText: string|null },
 *   dayKey: string, timeZone: string }}
 */
export function sceneInputs({ venue = null, lat = null, lng = null, daily = null, forecast = null, dayKey = null, timeZone = DEFAULT_TIME_ZONE } = {}) {
    const windows = Array.isArray(daily?.windows) ? daily.windows : null;
    const totals = windows
        ? { totalMinutes: Math.round(finite(daily.totalMinutes) ?? 0), ...clearSkyTotal({ totalMinutes: daily.totalMinutes, windows, forecast, timeZone }) }
        : null;
    return { spot: sceneSpot(venue), lat, lng, windows, totals, dayKey, timeZone };
}

/**
 * The whole clay scene for the chosen hour, as one plain object for
 * ClayScene.jsx to draw: the look, the drawing in 0–1 points, and the words.
 *
 * @param {ReturnType<import('./outsideToday.js').outsideToday>} model
 * @param {ReturnType<typeof sceneInputs>} inputs
 * @returns {null | (ReturnType<typeof sceneLook> & {
 *   path: Array<{ x: number, y: number }>, clear: Array<Array<{ x: number, y: number }>>, gold: Array<Array<{ x: number, y: number }>>,
 *   ends: Array<{ x: number, y: number, text: string, edge: 'start'|'end' }>,
 *   title: { text: string, spoken: string }|null, label: string, key: ReturnType<typeof sceneKey>,
 *   track: ReturnType<typeof sceneTrack>, spot: { icon: string, name: string }, source: 'windows'|'curve'|null })}
 *   null without a day model
 */
export function clayScene(model, inputs = {}) {
    if (!model) return null;
    const { spot = NO_SPOT, lat = null, lng = null, windows = null, totals = null, dayKey = null, timeZone = DEFAULT_TIME_ZONE } = inputs ?? {};
    const arc = sunArc({ lat, lng, dayKey, timeZone, sunriseHour: model.sunriseHour, sunsetHour: model.sunsetHour });
    const stretches = sceneStretches(model, { windows, timeZone });
    const layers = stretchLayers(model, stretches);
    const title = sceneTitle(model, { stretches });
    const slices = spans => spans.map(([start, end]) => arcSlice(arc, start, end)).filter(slice => slice.length > 0);
    const ends = stretchLabels(stretches, model).flatMap((label) => {
        const point = sunOnArc(arc, label.hour);
        return point ? [{ x: point.x, y: point.y, text: label.text, edge: label.edge }] : [];
    });
    return {
        ...sceneLook(model, { arc }),
        path: arc.map(({ x, y }) => ({ x, y })),
        clear: slices(layers.clear),
        gold: slices(layers.gold),
        ends,
        title,
        label: sceneLabel(model, { spot, title, stretches }),
        key: sceneKey(model, { layers, totals }),
        track: sceneTrack(model),
        spot: { ...spot },
        source: model.shadeSource ?? null,
    };
}
