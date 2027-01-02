/**
 * Pure helpers for Sunny's chat: the venue rows under a reply, the
 * time-of-day quick-reply chips, and the compact forecast / sun-window
 * context posted to chat-sunny.
 */

import { dogsOutsideOnly, normaliseTag } from './venueOfferings.js';
import { formatHour } from './sunForecastState.js';
import { rainClauseWord, skyNow } from './skyNow.js';
import { venueSubtitle } from './venueSubtitle.js';
import { foodAndDrinkVenues } from './sunnyAsk.js';

export const MAX_SUGGESTIONS = 3;

/**
 * A suggestion row: the venue's name and its "type · suburb" line, like the
 * venue list. There is no sun line: the chat's forecast is the city's, which
 * can disagree with the venue's own sun. The accessible name says what the row
 * shows, in the same order (Label in Name).
 */
export function suggestionCardDetails(venue) {
    const name = venue?.venueName ?? venue?.name ?? 'Venue';
    const subtitle = venueSubtitle(venue);
    return { name, subtitle, accessibleName: subtitle ? `Open ${name}. ${subtitle}` : `Open ${name}` };
}

// Tag aliases, so "Pet Friendly" also finds venues tagged "dog-friendly".
const TAG_ALIASES = Object.freeze({
    'pet friendly': ['pet friendly', 'dog friendly'],
    'dog friendly': ['pet friendly', 'dog friendly'],
    'live music': ['live music'],
});

export function venueHasTag(venue, tag) {
    const wanted = normaliseTag(tag);
    if (!wanted || !Array.isArray(venue?.tags)) return false;
    const accept = TAG_ALIASES[wanted] ?? [wanted];
    return venue.tags.some((t) => accept.includes(normaliseTag(t)));
}

function byScore(venues, scoreFn) {
    const scored = venues.map((venue, index) => {
        const raw = typeof scoreFn === 'function' ? scoreFn(venue) : null;
        return { venue, index, score: Number.isFinite(raw) ? raw : -1 };
    });
    // Stable: equal scores keep list order.
    scored.sort((a, b) => b.score - a.score || a.index - b.index);
    return scored.map((s) => s.venue);
}

/**
 * Up to three venues for a quick action, best sun score first. A null tag
 * (the "sunny" and lunch actions) ranks every venue to eat or drink by score:
 * a gallery or a public square's open site scores high for sun, but it isn't
 * a lunch or a sunny table.
 *
 * @param {object[]} venues
 * @param {string|null} tag
 * @param {(venue: object) => number|null} [scoreFn]
 */
export function suggestVenuesForTag(venues, tag, scoreFn) {
    if (!Array.isArray(venues)) return [];
    const pool = tag ? venues.filter((v) => venueHasTag(v, tag)) : foodAndDrinkVenues(venues);
    return byScore(pool, scoreFn).slice(0, MAX_SUGGESTIONS);
}

/**
 * The venues Sunny named with panToVenue, in the order it named them,
 * skipping unknown and repeated ids.
 *
 * @param {string[]} ids
 * @param {object[]} venues
 */
export function resolveSuggestedVenues(ids, venues) {
    if (!Array.isArray(ids) || !Array.isArray(venues)) return [];
    const byId = new Map(venues.filter((v) => v?.id != null).map((v) => [String(v.id), v]));
    const out = [];
    const seen = new Set();
    for (const id of ids) {
        const key = String(id ?? '');
        if (!key || seen.has(key) || !byId.has(key)) continue;
        seen.add(key);
        out.push(byId.get(key));
        if (out.length >= MAX_SUGGESTIONS) break;
    }
    return out;
}

export function isDogIntent(text) {
    return typeof text === 'string' && /\b(dogs?|pets?|pupp(y|ies)|pups?|doggo|pooch|brucey)\b|dog-friendly|pet-friendly/i.test(text);
}

export const BRUCEY_LINE = "Brucey's sniffed these out 🐾";

/** Brucey's line above his picks. It names any that allow dogs outside only, so nobody plans to sit inside with theirs. */
export function bruceyLine(venues) {
    const outside = (Array.isArray(venues) ? venues : []).filter(dogsOutsideOnly).map((venue) => suggestionCardDetails(venue).name);
    return outside.length ? `${BRUCEY_LINE} Dogs are welcome outside only at ${new Intl.ListFormat('en-AU').format(outside)}.` : BRUCEY_LINE;
}

// One chip per part of the day, each with a clay icon and the filter it applies.
const TIME_CHIPS = Object.freeze([
    { from: 5, to: 11, chip: { intent: 'morning', text: 'Morning coffee in the sun', icon: 'coffee', tag: 'Specialty Coffee', response: 'Coffee and a bit of sun, coming up. Here are a few good spots.' } },
    { from: 11, to: 15, chip: { intent: 'lunch', text: 'Lunch in the sun', icon: 'dining', tag: null, response: 'Lunch outside it is. These are getting the best sun right now.' } },
    { from: 15, to: 18, chip: { intent: 'after-work', text: 'After-work drinks', icon: 'pint', tag: 'Beer Garden', response: 'Knock-off time. A few beer gardens worth a look.' } },
    { from: 18, to: 21, chip: { intent: 'sunset', text: 'Sunset spots', icon: 'sunset', tag: 'Views', response: 'Good call. These have the views for sunset.' } },
]);

/**
 * The time-of-day chip for a Melbourne wall-clock hour, or null late at night.
 * @param {number} hour 0–23
 */
export function timeOfDayChip(hour) {
    const h = Number(hour);
    if (!Number.isFinite(h)) return null;
    const match = TIME_CHIPS.find((c) => h >= c.from && h < c.to);
    return match ? { ...match.chip } : null;
}

const SUN_SLOT = 0.5;

/**
 * When one venue gets sun in what's left of today: the runs of hours where its
 * microclimate curve has the venue in sun AND the forecast has direct sun.
 * Falls back to whichever of the two is available. Sun that has been and gone
 * is left out, so Sunny can't offer this morning's sun in the afternoon.
 *
 * @param {number[]|null} curve 24 Melbourne-hour sun fractions (sun_hour_fraction)
 * @param {object|null} forecast deriveSunForecast() result
 * @param {number} nowHour the time now, as a decimal Melbourne hour
 * @returns {string|null} e.g. "now–2pm, 4pm–7pm", "none" when there's no more sun today, null when nothing is known
 */
export function venueSunLeftToday(curve, forecast, nowHour) {
    const hasCurve = Array.isArray(curve) && curve.length === 24;
    const hasForecast = Boolean(forecast?.hasHourly && Array.isArray(forecast.hours));
    if (!hasCurve && !hasForecast) return null;

    // Like heroSunChip: the first and last sunny hours end at sunrise and sunset.
    const first = Math.max(nowHour, forecast?.sunriseHour ?? 0);
    const last = forecast?.sunsetHour ?? 24;
    const runs = [];
    let start = null;
    for (let h = Math.floor(nowHour); h <= 24; h += 1) {
        const inCurve = h < 24 && (!hasCurve || Number(curve[h]) >= SUN_SLOT);
        const inForecast = h < 24 && (!hasForecast || forecast.hours[h]?.kind === 'sun');
        const sunny = inCurve && inForecast;
        if (sunny && start == null) start = h;
        if (!sunny && start != null) {
            const from = Math.max(start, first);
            const to = Math.min(h, last);
            if (to > from) runs.push([from, to]);
            start = null;
        }
    }
    // The three longest, in order: on a day of broken cloud a full list would take the context over its size limit.
    return runs.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, 3).sort((a, b) => a[0] - b[0])
        .map(([from, to]) => `${from === nowHour ? 'now' : formatHour(from)}–${formatHour(to)}`).join(', ') || 'none';
}

const KIND_WORD = Object.freeze({ sun: 'sun', cloud: 'cloud', rain: 'rain', night: 'night', day: 'day', shaded: 'shade' });

/**
 * Compact forecast for the rest of today, e.g.
 * { sunrise: '6:38am', sunset: '7:36pm', now: 'cloud', sunLeftMin: 0, nextSun: '5pm',
 *   hours: ['2pm cloud 13° 2%', …] }
 * While the top bar's verdict (skyNow.js) says rain it also has `rainNow`:
 * 'raining' with rain in the current reading, otherwise 'rain likely'.
 *
 * @param {object|null} forecast deriveSunForecast() result
 * @param {object|null} weather WeatherContext weather (for temperature and rain chance)
 * @param {{ maxHours?: number, now?: Date }} [options] `now` must be the one the forecast was built with
 */
export function forecastSummary(forecast, weather, { maxHours = 12, now = new Date() } = {}) {
    if (!forecast || forecast.sunriseHour == null || forecast.sunsetHour == null) return null;
    const hourly = weather?.hourly;
    const times = Array.isArray(hourly?.time) ? hourly.time : [];
    const offset = Number.isFinite(forecast.utcOffsetSeconds) ? forecast.utcOffsetSeconds : 0;
    const today = new Date(now.getTime() + offset * 1000).toISOString().slice(0, 10);

    const hours = [];
    if (forecast.hasHourly) {
        for (let h = Math.floor(forecast.nowHour); h < 24 && hours.length < maxHours; h += 1) {
            const i = times.indexOf(`${today}T${String(h).padStart(2, '0')}:00`);
            const temp = i >= 0 ? Number(hourly.temperature_2m?.[i]) : NaN;
            const rain = i >= 0 ? Number(hourly.precipitation_probability?.[i]) : NaN;
            const parts = [formatHour(h), KIND_WORD[forecast.hours[h]?.kind] ?? 'day'];
            if (Number.isFinite(temp)) parts.push(`${Math.round(temp)}°`);
            if (Number.isFinite(rain)) parts.push(`${Math.round(rain)}%`);
            hours.push(parts.join(' '));
        }
    }
    const rain = skyNow(forecast)?.rain;
    return {
        sunrise: formatHour(forecast.sunriseHour),
        sunset: formatHour(forecast.sunsetHour),
        now: KIND_WORD[forecast.now?.kind] ?? 'unknown',
        ...(rain ? { rainNow: rainClauseWord(rain) } : {}),
        sunLeftMin: forecast.sunMinutesLeft ?? null,
        nextSun: forecast.nextSunHour != null ? formatHour(forecast.nextSunHour) : null,
        hours,
    };
}

// Conditions, not amenities: the forecast already says whether it's sunny.
const SKIP_TAGS = new Set(['sunny', 'sunny now', 'windy', 'calm', 'exposed']);

/** The venue's first few amenity tags, as written. */
export function topTags(venue, n = 3) {
    if (!Array.isArray(venue?.tags)) return [];
    const out = [];
    for (const tag of venue.tags) {
        if (typeof tag !== 'string') continue;
        const key = normaliseTag(tag);
        if (!key || SKIP_TAGS.has(key)) continue;
        out.push(tag.trim().slice(0, 32));
        if (out.length >= n) break;
    }
    return out;
}
