/**
 * The sun line at the top of a stay's card, read from its modelled sides.
 *
 * The open-sky forecast rates the stay's one point on the map, which can be in
 * the sun until sunset while the last side of the building lost it an hour
 * earlier. So a stay leads with its sides, and the card gives one sun time, the
 * same one the building picture below gives. The forecast still has its say: a
 * side is never promised sun in an hour of cloud or rain.
 */
import { formatGuestTime } from './balconySunEngine.js';
import { buildingSunAt, buildingSunTime } from './buildingSunPlan.js';
import { forecastKindIconName } from './clayIcons.js';
import { skyLeadSentence, skyNow } from './skyNow.js';
import { formatHour } from './sunForecastState.js';
import { venueHour, venueTimeAt } from './venueTime.js';

const HOUR_MS = 60 * 60 * 1000;
const sideList = names => new Intl.ListFormat('en-AU').format(names.map(name => name.toLowerCase()));

/** The next moment a side is in its own sun window and the forecast hour is sunny. */
function nextSideSun(day, hours, now) {
    const windows = day.sides.flatMap(side => side.windows.map(({ start, end }) => ({ name: side.name, start, end })));
    for (const { hour, kind } of hours) {
        if (kind !== 'sun') continue;
        let from;
        try { from = venueTimeAt(day.date, hour, day.timeZone); } catch { continue; /* skipped by daylight saving */ }
        const to = new Date(from.getTime() + HOUR_MS);
        const starts = windows
            .map(({ start, end }) => ({ at: new Date(Math.max(from, start, now)), end }))
            .filter(({ at, end }) => at < to && at < end)
            .map(({ at }) => at);
        if (!starts.length) continue;
        const at = new Date(Math.min(...starts));
        return {
            names: windows.filter(({ start, end }) => start <= at && at < end).map(({ name }) => name),
            time: +at === +from ? formatHour(hour) : formatGuestTime(at, day.timeZone, day.timeZone),
        };
    }
    return null;
}

/** "Next sun on the east side from 9:51am.", or why there is none. */
function laterSentence(day, forecast, now) {
    const next = nextSideSun(day, forecast.hours, now);
    if (next) return `Next sun on the ${sideList(next.names)} from ${next.time}.`;
    if (!day.sides.some(side => side.windows.some(({ end }) => now < end))) return 'No more direct sun on any side today.';
    return forecast.isSunUp ? 'No more direct sun is forecast today.' : 'No direct sun is forecast today.';
}

/** " Cloud is due from 5pm." when the sunny spell ends before these sides lose the sun. */
function dueSentence(day, forecast, now, litSides) {
    const lastEnd = Math.max(...litSides.map(side => venueHour(
        side.windows.find(({ start, end }) => start <= now && now < end).end, day.timeZone)));
    if (!(forecast.sunUntil < lastEnd)) return '';
    const due = forecast.hours[Math.floor(forecast.sunUntil)]?.kind;
    if (due === 'cloud') return ` Cloud is due from ${formatHour(forecast.sunUntil)}.`;
    return due === 'rain' ? ` Rain is likely from ${formatHour(forecast.sunUntil)}.` : '';
}

/**
 * @param {object} input
 * @param {object|null} input.day stayBuildingSunDay() for today
 * @param {Date} input.now
 * @param {object|null} input.forecast venueSunForecast() at the stay
 * @returns {null | { title: string|null, icon: string|null, sentence: string }}
 *   `title` and `icon` are null when the sky makes the headline (cloud, rain or
 *   night), so the card keeps its own words for it. Null altogether without a
 *   modelled side or an hourly forecast, when the card keeps its open-sky line.
 */
export function staySunNow({ day, now, forecast }) {
    const time = buildingSunTime(day, now);
    if (!time?.live || !forecast?.hasHourly) return null;
    const view = buildingSunAt(day, time, now, time.nowHour, { observed: true, clearSky: false });
    if (!view) return null;

    const sky = { title: null, icon: null };
    const kind = forecast.now.kind;
    if (kind === 'night') {
        return { ...sky, sentence: forecast.nowHour >= forecast.sunsetHour ? 'The sun has set for today.' : laterSentence(day, forecast, now) };
    }
    if (kind === 'cloud' || kind === 'rain') {
        return { ...sky, sentence: `${skyLeadSentence(skyNow(forecast))} ${laterSentence(day, forecast, now)}` };
    }
    if (kind !== 'sun') return null;

    const lit = view.sides.filter(side => side.lit);
    if (!lit.length) {
        return { title: 'No direct sun on the modelled sides', icon: forecastKindIconName('shaded'), sentence: laterSentence(day, forecast, now) };
    }
    return {
        title: view.title, icon: forecastKindIconName('sun'),
        sentence: (lit.length === 1 ? `Until ${lit[0].until} today.` : view.sentence) + dueSentence(day, forecast, now, lit),
    };
}
