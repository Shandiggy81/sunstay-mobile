import { venueDayBounds } from './balconySunEngine.js';
import { venueTimeAt, venueTimeParts } from './venueTime.js';

const ESPY_ZONE = 'Australia/Melbourne';
export const ESPY_HOURS_URL = 'https://hotelesplanade.com.au/contact/';
const ESPY_EXCEPTION = {
    '2026-12-25': { start: 660, end: null, note: 'Christmas Day: 11am until late.' },
    '2026-12-31': { start: 690, end: 1620, note: 'New Year’s Eve: 11:30am to 3am the next day.' },
};

function tradingHours(date) {
    const special = ESPY_EXCEPTION[date];
    if (special) return special;
    const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
    return { start: 720, end: weekday === 5 || weekday === 6 ? 1620 : 1380 };
}

/**
 * Source-checked venue-wide trading hours, not seating-area availability.
 * Only the stable Espy card is opted in. Do not parse prose hours or infer
 * opening times for any other venue. Unknown closing times aren't intervals.
 */
export function venueVisitHours(venue, now) {
    if (String(venue?.id) !== 'dv-21' || !Number.isFinite(new Date(now ?? NaN).getTime())) return null;
    const { date, hour, minute } = venueTimeParts(now, ESPY_ZONE);
    const priorDate = new Date(Date.parse(date + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10);
    const today = tradingHours(date);
    const previous = tradingHours(priorDate);
    const windows = [];
    if (previous.end > 1440) windows.push({ start: 0, end: previous.end - 1440 });
    if (today.end != null) windows.push({ start: today.start, end: Math.min(today.end, 1440) });
    return { date, timeZone: ESPY_ZONE, minuteNow: hour * 60 + minute, windows, note: today.note, unknownClose: today.end == null };
}

/**
 * Clip only visit suggestions to the venue's trading hours, from now, leaving
 * out extreme-heat hours. The chart still receives the unmodified day.
 * A venue without visit hours keeps the whole day, hot or not: its "Best for"
 * describes the venue's sun, and today's heat advice is in goodTimes.
 */
export function visitSunDay(daily, hours, now, extremeHeatHours = []) {
    if (!hours) return daily;
    if (!daily || daily.date !== hours.date || daily.timeZone !== hours.timeZone) return null;
    const { date, timeZone } = daily;
    const { end: midnight } = venueDayBounds(date, timeZone);
    const at = minute => minute === 1440 ? midnight.getTime() : venueTimeAt(date, minute / 60, timeZone).getTime();
    const tradingMinutes = hours.windows;
    const heat = new Set(extremeHeatHours);
    // Work in local-clock minutes so an excluded hour can split a trading window.
    const allowed = tradingMinutes.flatMap(w => {
        const runs = [];
        for (let hour = Math.floor(w.start / 60); hour < Math.ceil(w.end / 60); hour++) {
            if (heat.has(hour)) continue;
            const start = Math.max(w.start, hour * 60);
            const end = Math.min(w.end, (hour + 1) * 60);
            if (end <= start) continue;
            const last = runs.at(-1);
            if (last && last.end === start) last.end = end;
            else runs.push({ start, end });
        }
        return runs;
    });
    const bounds = allowed.map(w => [at(w.start), at(w.end)]);
    const windows = (daily.windows ?? []).flatMap(w => bounds.flatMap(([from, to]) => {
        const start = Math.max(new Date(w.start).getTime(), from, new Date(now).getTime());
        const end = Math.min(new Date(w.end).getTime(), to);
        return end > start ? [{ start: new Date(start), end: new Date(end) }] : [];
    }));
    const totalMinutes = windows.reduce((sum, w) => sum + (w.end - w.start) / 60_000, 0);
    return { ...daily, windows, totalMinutes };
}
