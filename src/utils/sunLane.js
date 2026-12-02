import { DEFAULT_TIME_ZONE } from './balconySunEngine.js';
import { formatHour } from './sunForecastState.js';
import { venueHour } from './venueTime.js';

// Time labels on every third hour, as on the venue card's hill (outsideHill.js).
const LABEL_EVERY = 3;
// Without sunrise and sunset, the lane shows a plain 6am to 9pm.
const FALLBACK_AXIS = Object.freeze({ start: 6, end: 21 });

const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const percent = value => Math.round(value * 100) / 100;

/** The venue-local decimal hour of an instant (Date or epoch ms), or null. */
function hourOf(value, timeZone) {
    const ms = value instanceof Date ? value.getTime() : finite(value);
    if (ms == null || !Number.isFinite(ms)) return null;
    try {
        const hour = venueHour(ms, timeZone);
        return finite(hour);
    } catch {
        return null;
    }
}

/**
 * The hours a day lane covers, as whole local hours (`end` exclusive): from the
 * hour before the first daylight hour to the hour after the last, the same span
 * as the venue card's hill (outsideToday.js), widened to hold now.
 * An hour is daylight when most of it is.
 *
 * @param {number|null} sunrise local decimal hour
 * @param {number|null} sunset local decimal hour
 * @param {number|null} [now] local decimal hour, when the lane is for today
 * @returns {{ start: number, end: number }}
 */
export function laneAxis(sunrise, sunset, now = null) {
    const rise = finite(sunrise);
    const set = finite(sunset);
    let { start, end } = FALLBACK_AXIS;
    if (rise != null && set != null && set > rise) {
        const firstLight = Math.max(0, Math.ceil(rise - 0.5));
        const lastLight = Math.min(23, Math.ceil(set - 0.5) - 1);
        start = Math.max(0, firstLight - 1);
        end = Math.min(24, lastLight + 2);
    }
    const at = finite(now);
    if (at != null && at >= 0 && at < 24) {
        start = Math.min(start, Math.floor(at));
        end = Math.max(end, Math.floor(at) + 1);
    }
    return { start, end };
}

/**
 * One side of a building (or one room type) on a day lane: gold where direct
 * sun reaches it, pale ('clear-sky') when the weather hides that sun, night
 * before sunrise and after sunset, a tick for now, and time labels. Every
 * position is a percentage of the lane, so it draws at any width. Pass the same
 * `axis` to every side of one building so their lanes line up.
 *
 * @param {object} input
 * @param {Array<{ start: Date|number, end: Date|number }>} [input.windows] the side's direct-sun windows (balconySunEngine)
 * @param {Date|number|null} [input.sunrise]
 * @param {Date|number|null} [input.sunset]
 * @param {Date|number|null} [input.now] only when the lane is for today
 * @param {string} [input.timeZone]
 * @param {boolean} [input.pale] the sky hides the sun now: the sun reads as clear-sky sun
 * @param {{ start: number, end: number }|null} [input.axis] a shared laneAxis()
 * @returns {{
 *   axis: { start: number, end: number },
 *   segments: Array<{ left: number, width: number, tone: 'sun'|'clear-sky' }>,
 *   nights: Array<{ left: number, width: number }>,
 *   now: { left: number }|null,
 *   ticks: Array<{ hour: number, left: number, label: string }>,
 * }}
 */
export function sunLane({ windows = [], sunrise = null, sunset = null, now = null, timeZone = DEFAULT_TIME_ZONE, pale = false, axis = null } = {}) {
    const rise = hourOf(sunrise, timeZone);
    const set = hourOf(sunset, timeZone);
    const at = now == null ? null : hourOf(now, timeZone);
    const { start, end } = axis && finite(axis.start) != null && finite(axis.end) != null && axis.end > axis.start
        ? axis : laneAxis(rise, set, at);
    const span = end - start;
    const left = hour => percent(((Math.min(end, Math.max(start, hour)) - start) / span) * 100);

    const segments = [];
    for (const window of Array.isArray(windows) ? windows : []) {
        const from = hourOf(window?.start, timeZone);
        let to = hourOf(window?.end, timeZone);
        if (from == null || to == null) continue;
        // A window that runs to midnight reads 0 at its end.
        if (to <= from) to = 24;
        const x0 = left(from);
        const width = percent(left(to) - x0);
        if (width > 0) segments.push({ left: x0, width, tone: pale ? 'clear-sky' : 'sun' });
    }

    const nights = [];
    if (rise != null && set != null && set > rise) {
        if (rise > start) nights.push({ left: 0, width: left(rise) });
        if (set < end) nights.push({ left: left(set), width: percent(100 - left(set)) });
    }

    const ticks = [];
    for (let hour = Math.ceil(start); hour <= end; hour += 1) {
        if (hour % LABEL_EVERY === 0) ticks.push({ hour, left: left(hour), label: formatHour(hour % 24) });
    }

    return {
        axis: { start, end },
        segments,
        nights: nights.filter(night => night.width > 0),
        now: at == null ? null : { left: left(at) },
        ticks,
    };
}
