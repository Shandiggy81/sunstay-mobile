/**
 * What a balcony, terrace or table gets from the sun, in plain words: which way
 * it faces, sunrise and sunset, how much direct sun, and how that changes over
 * the year. Shared by the booking demo and the stay card, so every stay and
 * property says it the same way (docs/agents/graphs.md).
 *
 * The rating is hours of direct sun on a clear day, always shown beside its
 * hours. It is not the app's 0 to 100 reading, which guests never see.
 */
import { venueTimeParts } from './venueTime.js';
import { formatHour } from './sunForecastState.js';
import { directionName } from './roomProfiles.js';

const MINUTE = 60_000;
const DEFAULT_TIME_ZONE = 'Australia/Melbourne';
const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);

export const SUN_RATINGS = Object.freeze([
    { key: 'none', label: 'No sun', word: 'No direct sun', from: 0 },
    { key: 'little', label: 'A little', word: 'A little sun', from: 1 },
    { key: 'good', label: 'Good', word: 'Good sun', from: 180 },
    { key: 'lots', label: 'Lots', word: 'Lots of sun', from: 360 },
]);
export const SUN_RATING_MEANING = 'Hours of direct sun on a clear day: good is 3 to 6, lots is 6 or more.';

/**
 * @param {number|null} minutes direct sun on a clear day
 * @returns {null | { key: string, word: string, index: number, position: number, steps: Array<{ label: string }> }}
 */
export function sunRating(minutes) {
    const total = finite(minutes);
    if (total == null || total < 0) return null;
    const index = SUN_RATINGS.findLastIndex(step => total >= step.from);
    const from = SUN_RATINGS[index].from, to = SUN_RATINGS[index + 1]?.from ?? 720;
    const along = index === 0 ? 0.5 : Math.min(0.96, Math.max(0.04, (total - from) / (to - from)));
    return { key: SUN_RATINGS[index].key, word: SUN_RATINGS[index].word, index, position: (index + along) / SUN_RATINGS.length, steps: SUN_RATINGS };
}

/** Whole minutes of sun in a graph's windows, or null without a day. */
export function sunMinutes(sun) {
    return Array.isArray(sun?.windows) ? Math.round(sun.windows.reduce((sum, w) => sum + (w.end - w.start) / MINUTE, 0)) : null;
}

/** "East", or "Open sky" for a space with no single direction. */
export function facingWord(facing) {
    return finite(facing) == null ? 'Open sky' : directionName(facing);
}

// Sun within this long of sunrise or sunset counts as getting it.
const EDGE_MINUTES = 45;

/**
 * Whether the space gets the sunrise and the sunset, and when its sun starts
 * and ends if not. `sun` is SunWindowsGraph input.
 */
export function sunEdges(sun, timeZone = sun?.timezone ?? DEFAULT_TIME_ZONE) {
    if (!sun || !Array.isArray(sun.windows)) return null;
    const clock = ms => { const p = venueTimeParts(ms, timeZone); return formatHour(p.hour + p.minute / 60); };
    const first = sun.windows[0]?.start, last = sun.windows.at(-1)?.end;
    const edge = (at, sunAt, gets, misses) => finite(at) == null ? null : {
        time: clock(at),
        gets: sunAt != null && Math.abs(sunAt - at) <= EDGE_MINUTES * MINUTE,
        note: sunAt == null ? 'No direct sun' : Math.abs(sunAt - at) <= EDGE_MINUTES * MINUTE ? gets : misses(clock(sunAt)),
    };
    return {
        sunrise: edge(sun.sunrise, first, 'You get the sunrise', time => `Sun here from ${time}`),
        sunset: edge(sun.sunset, last, 'You get the sunset', time => `Sun here until ${time}`),
    };
}

// The 15th of each season's middle month, as the sun report uses for summer and winter.
const SEASONS = Object.freeze([
    { key: 'summer', label: 'Summer', month: '01', months: [12, 1, 2] },
    { key: 'autumn', label: 'Autumn', month: '04', months: [3, 4, 5] },
    { key: 'winter', label: 'Winter', month: '07', months: [6, 7, 8] },
    { key: 'spring', label: 'Spring', month: '10', months: [9, 10, 11] },
]);

/**
 * Direct sun in each southern season, on a clear day in the middle of it.
 *
 * @param {string} date the chosen date; its season is marked and its year is used
 * @param {(date: string) => number|null} minutesOn direct sun on one date
 */
export function seasonSun(date, minutesOn) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return null;
    const year = date.slice(0, 4), month = Number(date.slice(5, 7));
    const seasons = SEASONS.map(({ key, label, month: middle, months }) => ({
        key, label, minutes: finite(minutesOn(`${year}-${middle}-15`)), chosen: months.includes(month),
    }));
    if (seasons.some(season => season.minutes == null)) return null;
    const most = Math.max(...seasons.map(season => season.minutes));
    return seasons.map(season => ({ ...season, share: most > 0 ? season.minutes / most : 0 }));
}

const WET = /rain|drizzle|shower|thunder|storm|snow/i;
const DULL = /cloud|overcast|fog|mist/i;

/**
 * What the chosen date's forecast does to the clear-day sun, or null when no
 * forecast covers that date. `result` is stayDateWeather's.
 */
export function forecastEffect(result) {
    if (result?.status !== 'forecast') return null;
    const condition = String(result.condition ?? '');
    if (WET.test(condition)) return 'Rain is forecast, so expect less sun than this.';
    if (/part/i.test(condition)) return 'Some cloud is forecast, so expect a little less sun than this.';
    if (DULL.test(condition)) return 'Cloud is forecast, so expect much less sun than this.';
    return 'A clear sky is forecast, so this sun should come through.';
}
