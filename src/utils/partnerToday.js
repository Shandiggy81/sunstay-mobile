/**
 * Partner preview "Today": the venue's next service, the weather for it, and
 * what to do before it opens. Pure: `now` and the forecast are passed in.
 *
 * Hours come from the partner's own weekly map (`venue.hours`, set with
 * "Preview service hours") or, failing that, from the listing's opening-hours
 * text when every part of it reads plainly ("Mon–Fri 8am–5pm; closed Sun").
 * Anything else ("Daily from 4pm", "Seasonal operation") is not guessed at:
 * the manager is asked for their hours instead.
 */
import { DEFAULT_TIME_ZONE } from './balconySunEngine.js';
import { getBadgeState } from './dataBadgeState.js';
import { isMicroclimateEntryExpired, isMicroclimateEntryStale, timestampMs } from './microclimateProvenance.js';
import { finiteOrNull } from './finiteOrNull.js';
import { outdoorChips, upcomingPartnerEvents } from './partnerTools.js';
import { partnerWeatherTips } from './partnerWeatherTips.js';
import { parseVenueDateTime, venueTimeAt, venueTimeParts } from './venueTime.js';
import { venueHoursView } from './venueHours.js';
import { venueOfferings } from './venueOfferings.js';

export const PARTNER_DAY_KEYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const SUN_FIRST = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_WORDS = {
    mon: 'mon', monday: 'mon', tue: 'tue', tues: 'tue', tuesday: 'tue', wed: 'wed', wednesday: 'wed',
    thu: 'thu', thur: 'thu', thurs: 'thu', thursday: 'thu', fri: 'fri', friday: 'fri',
    sat: 'sat', saturday: 'sat', sun: 'sun', sunday: 'sun',
};
const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
const HOUR = 3_600_000;
const DAY_MINUTES = 1440;
/** How much of a long service the weather line speaks for. */
const WEATHER_WINDOW_HOURS = 6;

const pad = value => String(value).padStart(2, '0');

function parseDays(spec) {
    const words = spec.trim();
    if (words === 'daily' || words === 'every day') return [...PARTNER_DAY_KEYS];
    if (words === 'weekdays') return PARTNER_DAY_KEYS.slice(0, 5);
    if (words === 'weekends') return ['sat', 'sun'];
    const days = [];
    for (const piece of words.split(/\s*(?:,|&|\band\b)\s*/)) {
        const range = /^([a-z]+)-([a-z]+)$/.exec(piece);
        if (range) {
            const from = DAY_WORDS[range[1]], to = DAY_WORDS[range[2]];
            if (!from || !to) return null;
            for (let index = PARTNER_DAY_KEYS.indexOf(from), step = 0; step < 7; step++, index = (index + 1) % 7) {
                days.push(PARTNER_DAY_KEYS[index]);
                if (PARTNER_DAY_KEYS[index] === to) break;
            }
            continue;
        }
        if (!DAY_WORDS[piece]) return null;
        days.push(DAY_WORDS[piece]);
    }
    return days.length ? days : null;
}

// Where a part's day words start, so a short area name in front ("Rooftop bar Tue–Sun…") can be read off.
const DAY_START = /\b(?:daily|every day|weekdays|weekends|mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/;

/** The days part of "rooftop bar tue-sun", with the area it names (one to three plain words), or null. */
function splitArea(spec) {
    if (parseDays(spec)) return { area: null, days: spec };
    const start = DAY_START.exec(spec);
    if (!start || start.index === 0) return null;
    const area = spec.slice(0, start.index).trim();
    if (!/^[a-z][a-z' ]*$/.test(area) || area.split(' ').length > 3) return null;
    return { area, days: spec.slice(start.index) };
}

function parseClock(token, closing) {
    if (token === 'midday' || token === 'noon') return '12:00';
    if (token === 'midnight') return closing ? '24:00' : '00:00';
    if (token === 'late') return closing ? 'late' : null;
    const match = /^(\d{1,2})(?::(\d{2}))?(am|pm)$/.exec(token);
    if (!match) return null;
    const hour = Number(match[1]), minute = Number(match[2] ?? 0);
    if (hour < 1 || hour > 12 || minute > 59) return null;
    const hour24 = match[3] === 'am' ? hour % 12 : hour % 12 + 12;
    return `${pad(hour24)}:${pad(minute)}`;
}

/**
 * A listing's opening-hours text as a weekly map, or null unless every part
 * reads plainly. "late" closes become `{ close: '24:00', late: true }`, so the
 * weather for a late night is read up to midnight. Days the text doesn't
 * mention stay unknown (absent), not closed. One area named in front of the
 * days ("Rooftop bar Tue–Sun 12pm–late") is read off and returned as `area`;
 * two different areas mean the text isn't one service, so it isn't read.
 * @returns {{ hours: object, area: string|null } | null}
 */
export function parseListedService(text) {
    if (typeof text !== 'string' || !text.trim()) return null;
    const clean = text.toLowerCase().replace(/[–—]/g, '-').replace(/\s*-\s*/g, '-').replace(/\.\s*$/, '').trim();
    const out = {};
    const areas = new Set();
    for (const raw of clean.split(';')) {
        const part = raw.trim();
        if (!part) continue;
        const closed = /^closed (.+)$/.exec(part);
        if (closed) {
            const days = parseDays(closed[1]);
            if (!days) return null;
            for (const day of days) out[day] = { open: '', close: '', closed: true };
            continue;
        }
        const match = /^(.+?) (\S+)-(\S+)$/.exec(part);
        const split = match && splitArea(match[1]);
        const days = split && parseDays(split.days);
        const open = match && parseClock(match[2], false);
        const close = match && parseClock(match[3], true);
        if (!days || !open || !close || open === close) return null;
        if (split.area) areas.add(split.area);
        for (const day of days) out[day] = close === 'late' ? { open, close: '24:00', closed: false, late: true } : { open, close, closed: false };
    }
    if (!Object.keys(out).length || areas.size > 1) return null;
    const [area = null] = areas;
    return { hours: out, area: area && `${area[0].toUpperCase()}${area.slice(1)}` };
}

/** The weekly map from parseListedService, without the area. */
export function parseListedHours(text) {
    return parseListedService(text)?.hours ?? null;
}

function hasWeeklyMap(hours) {
    return Boolean(hours) && typeof hours === 'object' && !Array.isArray(hours)
        && PARTNER_DAY_KEYS.some(day => hours[day] && typeof hours[day] === 'object' && (hours[day].open || hours[day].closed === true));
}

/**
 * The hours to plan the next service from: the partner's own map first, then
 * the listing text. `source` says which, and whether the listing was checked;
 * `area` names the part of the venue the listing's hours are for, if it says.
 * @returns {{ hours: object, source: 'set'|'listing'|'listing-unconfirmed', area: string|null } | null}
 */
export function partnerServiceHours(venue) {
    if (hasWeeklyMap(venue?.hours)) return { hours: venue.hours, source: 'set', area: null };
    const text = [venue?.opening_hours, venue?.openingHours, venue?.hours].find(value => typeof value === 'string' && value.trim());
    const listed = parseListedService(text);
    if (!listed) return null;
    return { hours: listed.hours, source: venueHoursView(venue).verified ? 'listing' : 'listing-unconfirmed', area: listed.area };
}

function clockMinutes(value, closing = false) {
    const match = typeof value === 'string' ? /^(\d{2}):(\d{2})$/.exec(value) : null;
    if (!match) return null;
    const hour = Number(match[1]), minute = Number(match[2]);
    if (minute > 59 || hour > 23 && !(closing && hour === 24 && minute === 0)) return null;
    return hour * 60 + minute;
}

/** One day's service in minutes from that day's midnight; an overnight close runs past 1440. */
function servicePeriod(record) {
    if (!record || typeof record !== 'object' || record.closed === true) return null;
    const open = clockMinutes(record.open), close = clockMinutes(record.close, true);
    if (open === null || close === null || open === close) return null;
    return { open, close: close < open ? close + DAY_MINUTES : close, late: record.late === true };
}

/** "5pm", "8:30am", "midnight". */
export function clockLabel(minutes) {
    const inDay = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
    if (inDay === 0 && minutes > 0) return 'midnight';
    const hour = Math.floor(inDay / 60), minute = inDay % 60;
    return `${hour % 12 || 12}${minute ? `:${pad(minute)}` : ''}${hour < 12 ? 'am' : 'pm'}`;
}

function addDays(date, days) {
    const d = new Date(`${date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}
const dayKey = date => SUN_FIRST[new Date(`${date}T12:00:00Z`).getUTCDay()];
const instantAt = (date, minutes, timeZone) => venueTimeAt(addDays(date, Math.floor(minutes / DAY_MINUTES)), (minutes % DAY_MINUTES) / 60, timeZone);

/**
 * The service on now, or the next one within a week.
 * @returns {{ status: 'open'|'today'|'tomorrow'|'later', start: Date, end: Date, late: boolean,
 *             label: string, span: string, opens: string, closes: string } | null}
 *   `opens` and `closes` are the span's two ends ("12pm", "11pm" or "late").
 */
export function nextService({ hours, now, timeZone = DEFAULT_TIME_ZONE }) {
    const at = now == null ? NaN : new Date(now).getTime();
    if (!hours || typeof hours !== 'object' || !Number.isFinite(at)) return null;
    try {
        const local = venueTimeParts(at, timeZone);
        const nowMinutes = local.hour * 60 + local.minute;
        const build = (status, date, period, startMinutes) => {
            const close = period.late ? 'late' : clockLabel(period.close);
            const span = `${clockLabel(period.open)}–${close}`;
            const opens = clockLabel(period.open);
            const weekday = WEEKDAY_NAMES[new Date(`${date}T12:00:00Z`).getUTCDay()].slice(0, 3);
            const label = status === 'open' ? `Open now · until ${close}`
                : status === 'today' ? `Opens ${opens} ${period.open >= 17 * 60 ? 'tonight' : 'today'}`
                : status === 'tomorrow' ? `Opens ${opens} tomorrow` : `Opens ${weekday} ${opens}`;
            return { status, start: instantAt(date, startMinutes, timeZone), end: instantAt(date, period.close, timeZone), late: period.late, label, span,
                opens, closes: close };
        };
        const yesterday = addDays(local.date, -1);
        const overnight = servicePeriod(hours[dayKey(yesterday)]);
        if (overnight && overnight.close > DAY_MINUTES && nowMinutes < overnight.close - DAY_MINUTES) {
            return { ...build('open', yesterday, overnight, overnight.open), start: new Date(at) };
        }
        const today = servicePeriod(hours[dayKey(local.date)]);
        if (today && nowMinutes >= today.open && nowMinutes < today.close) return { ...build('open', local.date, today, today.open), start: new Date(at) };
        if (today && nowMinutes < today.open) return build('today', local.date, today, today.open);
        for (let ahead = 1; ahead <= 7; ahead++) {
            const date = addDays(local.date, ahead);
            const period = servicePeriod(hours[dayKey(date)]);
            if (period) return build(ahead === 1 ? 'tomorrow' : 'later', date, period, period.open);
        }
    } catch { return null; } // A time that doesn't exist in the venue's zone can't anchor a plan.
    return null;
}

/** Usable for advice: a real forecast with hourly times, not demo or failed data. */
export function usableForecast(forecast) {
    return Boolean(forecast) && forecast.source !== 'demo' && !forecast.unavailable && Array.isArray(forecast.hourly?.time);
}

/**
 * One line on the weather for the service, read from up to six forecast hours
 * from its start (or now, if it's already open).
 * @returns {{ kind: 'rain'|'sun'|'clear'|'cloud'|'beyond', icon: string, text: string, detail: string|null, warmest?: number|null, through?: string } | null}
 *   null when there is no usable forecast; `beyond` when the forecast stops before the service.
 */
export function serviceWeather({ forecast, start, end, now, timeZone = DEFAULT_TIME_ZONE }) {
    if (!usableForecast(forecast) || !start || !end) return null;
    const from = Math.max(new Date(start).getTime(), new Date(now ?? start).getTime());
    const to = Math.min(new Date(end).getTime(), from + WEATHER_WINDOW_HOURS * HOUR);
    const hourly = forecast.hourly;
    const samples = [];
    hourly.time.forEach((time, index) => {
        const instant = parseVenueDateTime(time, timeZone);
        if (instant && instant.getTime() + HOUR > from && instant.getTime() < to) samples.push({ index, instant });
    });
    if (!samples.length) return { kind: 'beyond', icon: 'sun-cloud', text: 'Too far ahead for the forecast yet.', detail: null };
    const read = ({ index }) => ({
        rain: finiteOrNull(hourly.precipitation_probability?.[index]),
        code: finiteOrNull(hourly.weather_code?.[index] ?? hourly.weathercode?.[index]),
        temp: finiteOrNull(hourly.temperature_2m?.[index]),
        day: hourly.is_day?.[index] === 1,
    });
    const hours = samples.map(sample => ({ ...sample, ...read(sample) }));
    const wet = hours.findIndex(hour => (hour.rain !== null && hour.rain >= 50) || RAIN_CODES.has(hour.code));
    const temps = hours.map(hour => hour.temp).filter(temp => temp !== null);
    const warmest = temps.length ? Math.round(Math.max(...temps)) : null;
    if (wet >= 0) {
        const chance = Math.max(...hours.slice(wet).map(hour => hour.rain ?? 0));
        const time = venueTimeParts(hours[wet].instant, timeZone);
        const temp = hours[wet].temp === null ? null : Math.round(hours[wet].temp);
        return {
            kind: 'rain', icon: 'rain',
            text: wet === 0 ? 'Rain likely during service' : `Rain likely from ${clockLabel(time.hour * 60 + time.minute)}`,
            detail: [chance > 0 ? `${chance}% chance` : null, temp !== null ? `${temp}°` : null].filter(Boolean).join(' · ') || null,
        };
    }
    const clear = hours.every(hour => hour.code !== null && hour.code <= 1);
    const degrees = warmest === null ? '' : `, ${warmest}°`;
    if (clear && hours[0].day) {
        // How far the sun is promised: never past sunset, or past the hours read here.
        const last = venueTimeParts(to, timeZone);
        const through = !hours.every(hour => hour.day) ? 'until sunset'
            : to === new Date(end).getTime() ? 'through service' : `until at least ${clockLabel(last.hour * 60)}`;
        return { kind: 'sun', icon: 'sun', text: `Sunny${degrees}`, detail: 'Dry through service', warmest, through };
    }
    if (clear) return { kind: 'clear', icon: 'night', text: `Clear and dry${degrees}`, detail: null, warmest };
    return { kind: 'cloud', icon: 'cloud', text: `Cloudy and dry${degrees}`, detail: null, warmest };
}

/** "Monday 19 October" in the venue's time zone, built by hand so every browser agrees. */
export function venueDateLabel(now, timeZone = DEFAULT_TIME_ZONE) {
    try {
        const { date } = venueTimeParts(now, timeZone);
        const d = new Date(`${date}T12:00:00Z`);
        return `${WEEKDAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`;
    } catch { return null; }
}

/**
 * The Today card: date, next service, its weather and the first service tip.
 * `weather` is null when the forecast is missing; `service` is null when the
 * hours can't be read, and the card asks for them.
 */
export function partnerTodayView({ venue, forecast, now, timeZone = venue?.timeZone ?? venue?.timezone ?? DEFAULT_TIME_ZONE }) {
    const hours = partnerServiceHours(venue);
    const service = hours ? nextService({ hours: hours.hours, now, timeZone }) : null;
    const weather = service ? serviceWeather({ forecast, start: service.start, end: service.end, now, timeZone }) : null;
    const tip = service && usableForecast(forecast) ? partnerWeatherTips({ venue, forecast, hours: hours.hours, now, timeZone })[0] ?? null : null;
    return {
        dateLabel: venueDateLabel(now, timeZone),
        service: service ? { ...service, source: hours.source, area: hours.area } : null,
        weather,
        forecastMissing: !usableForecast(forecast),
        tip: tip ? { key: tip.key, icon: tip.icon, text: tip.text, time: tip.time, timeLabel: tip.timeLabel } : null,
    };
}

/** "Sunny, 23°, dry through service"; "Rain likely from 3pm · 60% chance · 18°". */
function weatherWords(weather) {
    if (!weather) return 'Forecast unavailable right now';
    const text = weather.text.replace(/\.$/, '');
    if (weather.kind === 'sun' && weather.detail) return `${text}, ${weather.detail[0].toLowerCase()}${weather.detail.slice(1)}`;
    return [text, weather.detail].filter(Boolean).join(' · ');
}

/**
 * The Today board's headline, from partnerTodayView(): the weather for a
 * service that's on or opens today ("Sunny through service", "Rain likely from
 * 6pm"), since the tag on the picture already says when it opens. A service on
 * another day leads with that day; without hours the board asks for them.
 * `loading` is the forecast still on its way, which is not a failed one.
 * @returns {{ title: string, detail: string|null }}
 */
export function partnerBoardHeadline(view, { loading = false, feelsLike = null } = {}) {
    const service = view?.service ?? null;
    if (!service) return { title: 'Hours not set', detail: 'Add your service hours to see your next service and its weather.' };
    const { weather } = view;
    if (service.status !== 'open' && service.status !== 'today' || weather?.kind === 'beyond') {
        return { title: service.label, detail: `${service.opens} to ${service.closes} · ${loading && !weather ? 'Checking the forecast' : weatherWords(weather)}` };
    }
    if (!weather) return loading ? { title: 'Checking the forecast', detail: null }
        : { title: 'Forecast unavailable right now', detail: 'We won’t guess the weather for your service.' };
    const feels = service.status === 'open' && finiteOrNull(feelsLike) != null ? `Feels like ${Math.round(feelsLike)}° now.` : null;
    if (weather.kind === 'rain') return { title: weather.text, detail: weather.detail };
    const title = weather.kind === 'sun' ? `Sunny ${weather.through}` : weather.kind === 'clear' ? 'Clear and dry' : 'Cloudy and dry';
    const warm = weather.warmest == null ? null : `${weather.kind === 'sun' ? `${weather.warmest}° and dry` : `Up to ${weather.warmest}°`}.`;
    return { title, detail: [warm, feels].filter(Boolean).join(' ') || null };
}

/**
 * Where the board's hours and weather come from, and how old they are, as one
 * line: "Rooftop bar hours from your listing · Open-Meteo forecast updated 2 min ago".
 */
export function partnerSourceLine({ service = null, forecast = null }) {
    const unconfirmed = service?.source === 'listing-unconfirmed' ? ', not yet confirmed' : '';
    const hours = !service ? null : service.source === 'set' ? 'Hours you set in this preview'
        : `${service.area ? `${service.area} hours` : 'Hours'} from your listing${unconfirmed}`;
    const age = forecast?.sublabel ? `Open-Meteo forecast ${forecast.sublabel.toLowerCase()}` : null;
    return [hours, age].filter(Boolean).join(' · ') || null;
}

const SHORT_DAYS = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
// More runs than this reads as a timetable, not a line.
const MAX_HOUR_RUNS = 3;

/** "Mon", "Sat and Sun", "Mon to Fri". */
function dayRun(days) {
    const first = SHORT_DAYS[days[0]], last = SHORT_DAYS[days.at(-1)];
    return days.length === 1 ? first : days.length === 2 ? `${first} and ${last}` : `${first} to ${last}`;
}

/**
 * The week's service hours in a few words, Monday first, for the Listing tab:
 * "Every day 12pm to 11pm", "Mon to Sat 12pm to 11pm · Sun closed", or "Hours
 * vary by day" past three runs. Days the map doesn't mention are left out,
 * never called closed. Null when no day reads.
 * @param {object|null} hours a weekly map, as partnerServiceHours() gives
 * @returns {string|null}
 */
export function serviceHoursSummary(hours) {
    if (!hours || typeof hours !== 'object') return null;
    const runs = [];
    let previous = null;
    for (const day of PARTNER_DAY_KEYS) {
        const record = hours[day];
        const period = record && typeof record === 'object' ? servicePeriod(record) : null;
        const words = !record || typeof record !== 'object' ? null
            : record.closed === true ? 'closed'
                : period ? `${clockLabel(period.open)} to ${period.late ? 'late' : clockLabel(period.close)}` : null;
        if (words === null) { previous = null; continue; }
        if (previous && previous.words === words) previous.days.push(day);
        else { previous = { words, days: [day] }; runs.push(previous); }
    }
    if (!runs.length) return null;
    if (runs.length === 1 && runs[0].days.length === 7) return runs[0].words === 'closed' ? 'Closed every day' : `Every day ${runs[0].words}`;
    if (runs.length > MAX_HOUR_RUNS) return 'Hours vary by day';
    return runs.map(run => `${dayRun(run.days)} ${run.words}`).join(' · ');
}

const LEFT_OFF = 'left off your guest card until it refreshes';

/** "11:40am" on the venue's today; "Wed 18 Nov, 11:40am" on any other day, so a days-old reading never reads as this morning's. */
function readingTime(ms, now, timeZone) {
    const at = venueTimeParts(ms, timeZone);
    const time = clockLabel(at.hour * 60 + at.minute);
    if (at.date === venueTimeParts(now, timeZone).date) return { today: true, text: time };
    const day = new Date(`${at.date}T12:00:00Z`);
    return { today: false, text: `${WEEKDAY_NAMES[day.getUTCDay()].slice(0, 3)} ${day.getUTCDate()} ${MONTH_NAMES[day.getUTCMonth()].slice(0, 3)}, ${time}` };
}

/** "over an hour old", "5 hours old", "a day old", "4 days old". */
function readingAge(ms, nowMs) {
    const hours = Math.floor((nowMs - ms) / HOUR);
    if (hours >= 48) return `${Math.floor(hours / 24)} days old`;
    if (hours >= 24) return 'a day old';
    return hours >= 2 ? `${hours} hours old` : 'over an hour old';
}

/**
 * The service forecast and the venue's own SunStay reading (its venues_in_bbox
 * row), judged apart: an expired reading never ages the forecast, and a fresh
 * forecast never makes the reading look live. The guest card shows a reading
 * only while it's fresh (freshMicroclimateEntry), the same rule as the map pin.
 * @returns {{ forecast: object|null, reading: { status: 'fresh'|'expired'|'stale', updatedAt: number|null, text: string }|null }}
 */
export function partnerDataStatus({ forecastFetchedAt = null, reading = null, now, timeZone = DEFAULT_TIME_ZONE }) {
    const fetchedAt = timestampMs(forecastFetchedAt);
    const forecast = fetchedAt == null ? null : getBadgeState({ kind: 'forecast', updatedAt: fetchedAt, now });
    if (!reading) return { forecast, reading: null };
    const updatedAt = timestampMs(reading.weather_computed_at);
    if (isMicroclimateEntryExpired(reading, now)) {
        const when = readingTime(timestampMs(reading.expires_at), now, timeZone);
        return { forecast, reading: { status: 'expired', updatedAt, text: `Venue reading expired ${when.today ? 'at ' : ''}${when.text} · ${LEFT_OFF}` } };
    }
    if (isMicroclimateEntryStale(reading, now)) {
        const text = updatedAt == null ? `Venue reading has no update time · ${LEFT_OFF}`
            : `Venue reading from ${readingTime(updatedAt, now, timeZone).text} is ${readingAge(updatedAt, timestampMs(now))} · ${LEFT_OFF}`;
        return { forecast, reading: { status: 'stale', updatedAt, text } };
    }
    return { forecast, reading: { status: 'fresh', updatedAt, text: 'Venue reading · on your guest card' } };
}

/**
 * What to do before service, in order. `target` names the section a row opens.
 * @returns {Array<{ key: string, title: string, detail: string, icon: string, done: boolean, target: string }>}
 */
export function partnerTodayTasks({ venue, tools = null, heatingConflict = null, heatingAnswered = false, hoursKnown = true, guestChecked = false, eventsTask = false, today = null }) {
    const tasks = [];
    if (heatingConflict) {
        tasks.push({ key: 'heating', icon: 'heater', target: 'heating', done: heatingAnswered,
            title: heatingAnswered ? 'Heating info fixed' : 'Fix your heating info',
            detail: heatingAnswered ? 'Your guest card matches your answer' : 'Guests are told you have outdoor heaters' });
    }
    if (!hoursKnown) {
        tasks.push({ key: 'hours', icon: 'clock', target: 'hours', done: false,
            title: 'Add your service hours', detail: 'To see your next service and its weather' });
    }
    const deal = typeof tools?.happyHour?.deal === 'string' ? tools.happyHour.deal.trim() : '';
    tasks.push({ key: 'special', icon: 'pint', target: 'special', done: Boolean(deal),
        title: deal ? 'Special added' : 'Add a special', detail: deal ? `“${deal}”` : 'Shows on your guest card under Specials' });
    // Pubs and bars live by what's on: the event editor is one tap from the first screen.
    if (eventsTask) {
        const event = upcomingPartnerEvents(tools?.events, { today, nowMinutes: 0, limit: 1 })[0] ?? null;
        tasks.push({ key: 'events', icon: 'live-music', target: 'events', done: Boolean(event),
            title: event ? 'Event added' : 'Add what’s on tonight', detail: event ? `“${event.title}” · ${event.when}` : 'Shows on your guest card under On here' });
    }
    if (!venueOfferings(venue).length && !outdoorChips(tools?.outdoor).length) {
        tasks.push({ key: 'setup', icon: 'garden-table', target: 'outdoor', done: false,
            title: 'Add your outdoor setup', detail: 'Your guest card lists no features yet' });
    }
    tasks.push({ key: 'guest', icon: 'sparkles', target: 'guest', done: guestChecked,
        title: guestChecked ? 'Guest card checked' : 'Check your guest card', detail: 'See it the way guests do' });
    return tasks;
}
