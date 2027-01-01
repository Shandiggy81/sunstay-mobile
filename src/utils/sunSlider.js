import { formatHour } from './sunForecastState.js';
import { venueHour } from './venueTime.js';

/**
 * The colours and hours of the time slider at the top of a venue's card. They
 * are the card's own day: its sun windows, its sun times and its forecast sky.
 * So the colour under the thumb is the state the headline above it gives.
 */

const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const HIDES_SUN = new Set(['cloud', 'rain']);
const LABEL_EVERY = 3;
// Shorter than one step of the slider: shade the thumb can't stop on.
const STEP = 1;
// Night enough to see at the last stop, once that hour is mostly after dark (outsideToday.js).
const LAST_NIGHT = 0.25;

/**
 * The forecast sky by local hour, from a day model's lanes. An hour that is
 * mostly night takes the daylight hour beside it, for the minutes of sun it has.
 *
 * @param {ReturnType<import('./outsideToday.js').outsideToday>} model
 * @returns {(hour: number) => 'sun'|'cloud'|'rain'|'unknown'|'night'}
 */
export function modelSky(model) {
    const skies = new Map((Array.isArray(model?.lanes) ? model.lanes : []).map(lane => [lane.hour, lane.sky]));
    return (hour) => {
        const whole = Math.floor(hour);
        const sky = skies.get(whole);
        if (sky !== 'night') return sky ?? 'unknown';
        return [whole + 1, whole - 1].map(beside => skies.get(beside)).find(beside => beside && beside !== 'night') ?? 'night';
    };
}

/**
 * The hours any side of a stay has the sun, as local decimal hours, joined up.
 *
 * @param {{ timeZone: string, sides: Array<{ windows: Array<{ start: Date, end: Date }> }> }|null} day stayBuildingSunDay()
 * @returns {Array<{ start: number, end: number }>}
 */
export function sideStretches(day) {
    const spans = (day?.sides ?? [])
        .flatMap(side => side.windows ?? [])
        .map(({ start, end }) => ({ start: venueHour(start, day.timeZone), end: venueHour(end, day.timeZone) }))
        .filter(({ start, end }) => end > start)
        .sort((a, b) => a.start - b.start);
    const joined = [];
    for (const span of spans) {
        const last = joined.at(-1);
        if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
        else joined.push({ ...span });
    }
    return joined;
}

/**
 * The slider's track, end to end: gold for direct sun, hatched where the
 * forecast hides it, plain in shade and blue-grey after dark.
 *
 * @param {{ start: number, end: number }|null} range the slider's first and last hour
 * @param {{ stretches?: Array<{ start: number, end: number }>, sunrise?: number|null, sunset?: number|null, skyAt?: (hour: number) => string }} [day]
 * @returns {Array<{ from: number, to: number, tone: 'sun'|'hidden'|'shade'|'night' }>} 0 to 1 along the slider
 */
export function sliderTrack(range, { stretches = [], sunrise = null, sunset = null, skyAt = () => 'sun' } = {}) {
    const start = finite(range?.start);
    const end = finite(range?.end);
    if (start == null || end == null || end < start) return [];
    const daylight = finite(sunrise) != null && finite(sunset) != null && sunrise < sunset
        ? [sunrise, end + 0.5 >= sunset ? Math.min(sunset, end - LAST_NIGHT) : sunset] : null;
    const toneAt = (hour) => {
        if (daylight && (hour < daylight[0] || hour >= daylight[1])) return 'night';
        if (!stretches.some(stretch => hour >= stretch.start && hour < stretch.end)) return 'shade';
        return HIDES_SUN.has(skyAt(hour)) ? 'hidden' : 'sun';
    };
    if (end === start) return [{ from: 0, to: 1, tone: toneAt(start) }];

    const edges = [...Array.from({ length: Math.floor(end - start) + 1 }, (_, index) => start + index), end,
        ...(daylight ?? []), ...stretches.flatMap(stretch => [stretch.start, stretch.end])]
        .filter(hour => hour >= start && hour <= end)
        .sort((a, b) => a - b);
    const join = parts => parts.reduce((joined, part) => {
        const last = joined.at(-1);
        if (last?.tone === part.tone) last.end = part.end;
        else joined.push({ ...part });
        return joined;
    }, []);
    const parts = join(edges.slice(1).map((edge, index) => ({ start: edges[index], end: edge }))
        .filter(part => part.end > part.start)
        .map(part => ({ ...part, tone: toneAt((part.start + part.end) / 2) })));
    const tidy = join(parts.map((part, index) => {
        const besideNight = parts[index - 1]?.tone === 'night' || parts[index + 1]?.tone === 'night';
        return part.tone === 'shade' && besideNight && part.end - part.start < STEP ? { ...part, tone: 'night' } : part;
    }));
    const at = hour => (hour - start) / (end - start);
    return tidy.map(part => ({ from: at(part.start), to: at(part.end), tone: part.tone }));
}

/**
 * The hours under the slider, each where the thumb sits at that hour.
 *
 * @param {{ start: number, end: number }|null} range
 * @returns {Array<{ hour: number, at: number, label: string }>}
 */
export function sliderHours(range) {
    const start = finite(range?.start);
    const end = finite(range?.end);
    if (start == null || end == null || end < start) return [];
    const hours = [];
    for (let hour = Math.ceil(start / LABEL_EVERY) * LABEL_EVERY; hour <= end; hour += LABEL_EVERY) hours.push(hour);
    if (!hours.length || end - hours.at(-1) >= 2) hours.push(end);
    return hours.map(hour => ({ hour, at: end === start ? 0 : (hour - start) / (end - start), label: formatHour(hour) }));
}
