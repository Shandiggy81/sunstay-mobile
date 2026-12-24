import { formatGuestDate } from './balconySunEngine.js';
import { sideStretches, sliderHours, sliderTrack } from './sunSlider.js';
import { formatHour } from './sunForecastState.js';
import { forecastKindAt } from './venueFilters.js';
import { venueHour, venueTimeAt } from './venueTime.js';

/**
 * The first answer on a stay's card (VenueAnswer.jsx): which sides of the
 * building have the sun, until when, and the time slider in the day's colours,
 * for now or the hour the guest picks.
 *
 * The open-sky forecast rates the stay's one point on the map, which can be in
 * the sun until sunset while the last side of the building lost it an hour
 * earlier. So a stay leads with its sides, the ones its picture lights up
 * (buildingSunPlan.js). The forecast still has its say: the sky makes the
 * headline in cloud, rain and the dark, and a side is never promised sun in an
 * hour of cloud or rain.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const SIDE = / side$/;
const THEN = Object.freeze({ cloud: ', then cloud', rain: ', then rain likely' });
const list = new Intl.ListFormat('en-AU');
const unique = values => [...new Set(values)];
const localHour = (instant, timeZone) => venueHour(Math.round(instant / MINUTE_MS) * MINUTE_MS, timeZone);
const clock = (instant, timeZone) => formatHour(localHour(instant, timeZone));

/** "the east and north sides". A name that isn't a side, a hotel's own room, is said as it is. */
export function sidesPhrase(names) {
    const each = unique(names);
    const sides = each.filter(name => SIDE.test(name)).map(name => name.replace(SIDE, '').toLowerCase());
    const phrase = sides.length ? [`the ${list.format(sides)} side${sides.length > 1 ? 's' : ''}`] : [];
    return list.format([...each.filter(name => !SIDE.test(name)), ...phrase]);
}

/** Who has the sun at `at` and until when, the first to lose it first. Sides that share a name count once. */
function litSides(day, at) {
    const ends = new Map();
    for (const { name, windows } of day.sides) {
        const end = windows.find(window => window.start <= at && at < window.end)?.end;
        if (end) ends.set(name, Math.max(+end, ends.get(name) ?? 0));
    }
    return [...ends].map(([name, end]) => ({ name, end })).sort((a, b) => a.end - b.end);
}

/** The cloud or rain that ends the sunny hours running at `hour`, if any. */
function sunnyUntil(forecast, hour) {
    let next = hour + 1;
    while (forecast.hours[next]?.kind === 'sun') next += 1;
    const kind = forecast.hours[next]?.kind;
    return Object.hasOwn(THEN, kind ?? '') ? { hour: next, kind } : null;
}

/** "Until 5pm, then cloud", or each side's own end: "East until 1:41pm, north until 7:25pm". */
function untilLine(lit, sky, timeZone) {
    const ends = lit.map(({ name, end }) => {
        const cut = sky != null && sky.hour < localHour(end, timeZone);
        return { name: name.replace(SIDE, ''), room: !SIDE.test(name), until: cut ? formatHour(sky.hour) : clock(end, timeZone), cut };
    });
    const last = ends.at(-1);
    const then = last.cut ? THEN[sky.kind] : '';
    const inText = ({ name, room }, index) => (index && !room ? name.toLowerCase() : name);
    if (ends.every(({ until }) => until === last.until)) return `Until ${last.until}${then}`;
    if (ends.length > 2) return `${list.format(ends.filter(({ until }) => until === last.until).map(inText))} longest, until ${last.until}${then}`;
    return ends.map((side, index) => `${inText(side, index)} until ${side.until}`).join(', ') + then;
}

/** The next moment a side is in its own sun window in an hour the forecast leaves sunny, or doesn't cover. */
function nextSun(day, hours, now) {
    const windows = day.sides.flatMap(({ name, windows: own }) => own.map(({ start, end }) => ({ name, start: +start, end: +end })));
    for (const { hour, kind } of hours) {
        if (kind !== 'sun' && kind !== 'day') continue;
        let from;
        try { from = +venueTimeAt(day.date, hour, day.timeZone); } catch { continue; /* skipped by daylight saving */ }
        const starts = windows.map(({ start, end }) => ({ at: Math.max(from, start, +now), end }))
            .filter(({ at, end }) => at < from + HOUR_MS && at < end)
            .map(({ at }) => at);
        if (!starts.length) continue;
        const at = Math.min(...starts);
        return { at, forecast: kind === 'sun', names: windows.filter(({ start, end }) => start <= at && at < end).map(({ name }) => name) };
    }
    return null;
}

const CLEAR_DAY = Object.freeze(Array.from({ length: 24 }, (_, hour) => Object.freeze({ hour, kind: 'day' })));

/** "Next sun on the east side from 9:51am", or why there is none. */
function laterLine({ day, at, live, forecast }) {
    const next = nextSun(day, live && forecast ? forecast.hours : CLEAR_DAY, at);
    if (next) return `Next ${next.forecast ? '' : 'clear-sky '}sun on ${sidesPhrase(next.names)} from ${clock(next.at, day.timeZone)}`;
    if (!day.sides.some(side => side.windows.length)) return 'Shade all day';
    if (at < day.sunrise) return 'No direct sun is forecast today';
    return live ? 'No more sun today' : 'No more sun that day';
}

/** The two lines at one moment. */
function wordsAt({ day, at, hour, isUp, kind, raining, live, forecast }) {
    const later = () => laterLine({ day, at, live, forecast });
    if (!isUp) {
        return at < day.sunrise ? { state: 'dawn', headline: 'Before sunrise', line: later() }
            : { state: 'dark', headline: 'After dark', line: 'The sun has set' };
    }
    if (kind === 'rain') return { state: 'rain', headline: raining ? 'Raining' : 'Rain likely', line: later() };
    if (kind === 'cloud') return { state: 'cloud', headline: 'Cloudy', line: later() };
    const lit = litSides(day, at);
    if (!lit.length) {
        const all = day.sides.every(side => Number.isFinite(side.totalMinutes) && SIDE.test(side.name));
        return { state: 'shade', headline: `No direct sun on ${all ? 'any side' : 'the modelled sides'}`, line: later() };
    }
    return {
        state: 'sun',
        headline: `${kind === 'sun' ? 'Sun' : 'Clear-sky sun'} on ${sidesPhrase(lit.map(({ name }) => name))}`,
        line: untilLine(lit, kind === 'sun' ? sunnyUntil(forecast, hour) : null, day.timeZone),
    };
}

/**
 * Every pair of lines the slider can reach, for the space they take: a building
 * at an angle has long names, and a line that wraps would move the slider.
 */
function wordsThroughDay({ day, time, forecast }) {
    const words = [];
    for (let hour = time.start; hour <= time.end; hour += 1) {
        let at;
        try { at = venueTimeAt(day.date, hour, day.timeZone); } catch { continue; /* skipped by daylight saving */ }
        words.push(wordsAt({ day, at, hour, isUp: at >= day.sunrise && at < day.sunset, live: time.live, forecast,
            kind: time.live && forecast ? forecastKindAt(forecast, hour * 60) : null }));
    }
    return words;
}

/**
 * @param {object} input
 * @param {ReturnType<import('./buildingSunPlan.js').stayBuildingSunDay>|null} input.day the date on the card
 * @param {ReturnType<import('./buildingSunPlan.js').buildingSunView>|null} input.plan that day at now or the hour picked
 * @param {Date} input.now
 * @param {object|null} [input.forecast] venueSunForecast() at the stay, for today
 * @param {object|null} [input.sky] skyNow(forecast)
 * @returns {null | (ReturnType<import('./venueAnswer.js').outsideAnswer> & { hold: { when: string, button: boolean, headlines: string[], lines: string[] } })}
 *   null when no side has an estimate, so the card keeps its open-sky line
 */
export function stayAnswer({ day, plan, now, forecast = null, sky = null }) {
    if (!plan?.view) return null;
    const { time, hour, observed, kind, view } = plan;
    const { live } = time;
    const at = observed ? now : venueTimeAt(day.date, hour, day.timeZone);
    const words = wordsAt({ day, at, hour, isUp: Boolean(view.sun), kind, raining: observed && sky?.rain === 'raining', live, forecast });
    const date = live ? null : formatGuestDate(at, day.timeZone);
    const label = text => (date ? `${date}, ${text}` : text);
    const when = observed ? 'Now' : label(formatHour(hour));
    const each = [words, ...wordsThroughDay({ day, time, forecast })];
    return {
        isNow: observed,
        when,
        spokenWhen: observed ? 'Right now' : date ? `On ${date} at ${formatHour(hour)}` : `At ${formatHour(hour)}`,
        ...words,
        slider: {
            range: { start: time.start, end: time.end },
            value: hour,
            valueText: `${when}: ${words.headline}`,
            track: sliderTrack(time, {
                stretches: sideStretches(day),
                // Another date's slider runs from its first light hour to its last.
                ...(live ? { sunrise: venueHour(day.sunrise, day.timeZone), sunset: venueHour(day.sunset, day.timeZone) } : {}),
                skyAt: at => (live && forecast ? forecastKindAt(forecast, at * 60) : null),
            }),
            hours: sliderHours(time),
        },
        // `button`: only today has a now to go back to.
        hold: { when: label('12pm'), button: live, headlines: unique(each.map(({ headline }) => headline)), lines: unique(each.map(({ line }) => line)) },
    };
}
