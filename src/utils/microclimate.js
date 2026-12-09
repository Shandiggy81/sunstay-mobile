/**
 * Helpers for the `venues_in_bbox` RPC payload.
 *
 * The RPC returns each venue's microclimate profile, including
 * `sun_hour_fraction`: 24 slots of 0–1 sun availability indexed by
 * **Australia/Melbourne wall-clock hour** (AEST/AEDT via the TZ, not UTC),
 * slot 0 being 00:00 Melbourne. The time-of-day slider is also Melbourne
 * wall-clock minutes, so curve lookup is `floor(minutes / 60)` with no UTC
 * conversion.
 *
 * Map markers and map styling must read these cached columns
 * (`effective_sun`, `effective_wind`, `sun_now`, `sun_hour_fraction`) rather
 * than re-deriving sun/wind from client weather APIs when a profile exists.
 *
 * @module utils/microclimate
 */

import { MELBOURNE_TZ } from './sunPosition.js';
import { venueTimeParts } from './venueTime.js';

export const SUN_CURVE_SLOTS = 24;
export const FULL_SUN_FRACTION = 0.75;
export const PART_SUN_FRACTION = 0.4;

const clamp01 = (n) => Math.min(1, Math.max(0, n));

const asFiniteNumber = (value) => {
    if (value == null) return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
};

/**
 * Map Melbourne wall-clock minutes onto the hour that indexes the curve.
 *
 * Slider minutes *are* Melbourne local, so this is a direct hour extraction
 * — no UTC conversion, and DST does not shift the slot.
 *
 * @param {number} minutes - minutes past Melbourne midnight
 * @param {Date} [_now] - unused; kept so call sites that passed a reference date stay valid
 * @returns {number|null} 0–23, or null when `minutes` is not a number
 */
export function localHourForMinutes(minutes, _now = new Date()) {
    const mins = asFiniteNumber(minutes);
    if (mins == null) return null;
    const wrapped = ((Math.round(mins) % 1440) + 1440) % 1440;
    return Math.floor(wrapped / 60);
}

/**
 * Current Australia/Melbourne wall-clock hour (0–23), including DST.
 *
 * @param {Date} [now]
 * @returns {number|null}
 */
// Building an Intl.DateTimeFormat is far slower than using one, and the venue
// list sort calls this once per venue (902 venues: ~215 ms on a laptop per
// chip tap), so build it once.
let melbourneHourFormat = null;

export function melbourneHourNow(now = new Date()) {
    if (!melbourneHourFormat) {
        melbourneHourFormat = new Intl.DateTimeFormat('en-GB', {
            timeZone: MELBOURNE_TZ,
            hour: 'numeric',
            hourCycle: 'h23',
        });
    }
    const parts = melbourneHourFormat.formatToParts(now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date());
    const hour = Number(parts.find((part) => part.type === 'hour')?.value);
    return Number.isFinite(hour) ? hour : null;
}

function resolveSkylinePilotFraction(entry, minutes, now) {
    if (!entry?.skylinePilot || !(now instanceof Date) || !Number.isFinite(now.getTime())) return null;
    const { date, hour } = venueTimeParts(now, MELBOURNE_TZ);
    const pilot = entry.skylinePilot;
    if (pilot.date !== date) return null;
    return asFiniteNumber(pilot.hours[localHourForMinutes(minutes) ?? hour]);
}

/**
 * Sun availability at a given slider position.
 *
 * `effective_sun` is a live, cloud-adjusted reading for *now*, so it only
 * applies while the slider sits on the current Melbourne hour. Scrub away
 * from that and the precomputed curve is the honest answer. Without a curve
 * the only value available is `sun_now`, which the RPC already resolved for
 * a single hour, so it is returned as-is rather than pretending it covers
 * the whole day.
 *
 * @param {object|null} entry - one `venues_in_bbox` row
 * @param {number|null} minutes - slider minutes, or null for "now"
 * @param {Date} [now]
 * @returns {number|null} 0–1, or null when the venue has no profile
 */
export function resolveSunFraction(entry, minutes, now = new Date()) {
    if (!entry) return null;
    const pilot = resolveSkylinePilotFraction(entry, minutes, now);
    if (pilot != null) return pilot;

    const sunNow = asFiniteNumber(entry.sun_now);
    if (minutes == null) return sunNow == null ? null : clamp01(sunNow);

    const hourLocal = localHourForMinutes(minutes, now);
    if (hourLocal == null) return sunNow == null ? null : clamp01(sunNow);

    const effectiveSun = asFiniteNumber(entry.effective_sun);
    if (effectiveSun != null && hourLocal === melbourneHourNow(now)) {
        return clamp01(effectiveSun);
    }

    const curve = entry.sun_hour_fraction;
    if (Array.isArray(curve) && curve.length === SUN_CURVE_SLOTS) {
        const slot = asFiniteNumber(curve[hourLocal]);
        if (slot != null) return clamp01(slot);
    }

    return sunNow == null ? null : clamp01(sunNow);
}

/**
 * Whether the venue has enough of a profile to show a sun reading at all.
 *
 * @param {object|null} entry
 * @returns {boolean}
 */
export function hasSunProfile(entry) {
    if (!entry) return false;
    const curve = entry.sun_hour_fraction;
    if (Array.isArray(curve) && curve.length === SUN_CURVE_SLOTS) return true;
    return asFiniteNumber(entry.sun_now) != null;
}

/**
 * @param {number|null} fraction - 0–1
 * @returns {string} e.g. "80%", or "—" when unknown
 */
export function formatSunPercent(fraction) {
    const n = asFiniteNumber(fraction);
    if (n == null) return '—';
    return `${Math.round(clamp01(n) * 100)}%`;
}

/**
 * Short plain-language band for a sun fraction.
 *
 * @param {number|null} fraction - 0–1
 * @returns {string|null}
 */
export function describeSun(fraction) {
    const n = asFiniteNumber(fraction);
    if (n == null) return null;
    const v = clamp01(n);
    if (v >= FULL_SUN_FRACTION) return 'Full sun';
    if (v >= PART_SUN_FRACTION) return 'Partial sun';
    if (v > 0) return 'Mostly shaded';
    return 'In shade';
}

// Same threshold enrich-microclimate's comfortHint uses for "breezy".
export const BREEZY_WIND_MS = 4.5;
// Below this the air is near still, so exposure does not matter.
export const CALM_WIND_MS = 1.5;

/**
 * Units written by supabase/functions/enrich-microclimate:
 *   - `wind_shelter_score` is 0–1, 1 fully sheltered from the current wind
 *     direction (`1 − sector multiplier × 0.9`).
 *   - `effective_wind` is a wind speed in m/s: the 10 m speed times that
 *     sector multiplier, i.e. the wind felt at the venue.
 *
 * Exposure is read from `wind_shelter_score` only. A shelter score outside
 * 0–1 is treated as unusable rather than guessed at.
 *
 * @param {object|null} entry
 * @returns {number|null} 0–1, 0 fully sheltered and 1 fully exposed
 */
export function resolveWindExposure(entry) {
    if (!entry) return null;
    const shelter = asFiniteNumber(entry.wind_shelter_score);
    if (shelter == null || shelter < 0 || shelter > 1) return null;
    return 1 - shelter;
}

/**
 * `effective_wind` as the wind speed felt at the venue, in m/s.
 *
 * @param {object|null} entry
 * @returns {number|null} m/s, or null when absent or negative
 */
export function resolveEffectiveWindMs(entry) {
    if (!entry) return null;
    const ms = asFiniteNumber(entry.effective_wind);
    if (ms == null || ms < 0) return null;
    return ms;
}

/**
 * @param {number|null} exposure - 0–1
 * @param {number|null} [windMs] - effective wind at the venue; an exposed or
 *   breezy spot reads "Calm" when the wind there is near still
 * @returns {string|null}
 */
export function describeWindExposure(exposure, windMs = null) {
    const n = asFiniteNumber(exposure);
    if (n == null) return null;
    if (n < 0.33) return 'Sheltered';
    const ms = asFiniteNumber(windMs);
    if (ms != null && ms < CALM_WIND_MS) return 'Calm';
    return n >= 0.66 ? 'Exposed' : 'Breezy';
}

// enrich-microclimate writes machine codes ("shaded_calm"); show plain words.
const COMFORT_HINT_WORDS = Object.freeze({
    sunny_calm: 'Sunny and calm',
    sunny_breezy: 'Sunny but breezy',
    shaded_calm: 'Shaded and calm',
    shaded_breezy: 'Shaded and breezy',
});

/**
 * The server's comfort hint in plain words. Known codes are mapped, any
 * other snake_case code becomes "Words like this", and free text is trimmed.
 * Returns null for blank strings so callers can fall back rather than render
 * an empty row.
 *
 * @param {object|null} entry
 * @returns {string|null}
 */
export function resolveComfortHint(entry) {
    const hint = entry?.comfort_hint;
    if (typeof hint !== 'string') return null;
    const trimmed = hint.trim();
    if (trimmed === '') return null;
    const key = trimmed.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(COMFORT_HINT_WORDS, key)) return COMFORT_HINT_WORDS[key];
    if (/^[a-z]+(_[a-z]+)+$/.test(key)) {
        const words = key.replace(/_/g, ' ');
        return words.charAt(0).toUpperCase() + words.slice(1);
    }
    return trimmed;
}

// A bbox of exactly zero area matches nothing, and a single venue produces
// one. Pad by roughly a kilometre so a lone venue still resolves.
const MIN_BBOX_SPAN_DEG = 0.01;

/**
 * Bounding box covering a set of venues, for scoping the RPC when no map
 * viewport is available.
 *
 * @param {Array<{lat:*, lng:*}>|null|undefined} venues
 * @returns {{minLng:number,minLat:number,maxLng:number,maxLat:number}|null}
 */
export function boundsOfVenues(venues) {
    if (!Array.isArray(venues) || venues.length === 0) return null;

    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;
    let seen = 0;

    for (const venue of venues) {
        const lat = asFiniteNumber(venue?.lat);
        const lng = asFiniteNumber(venue?.lng);
        if (lat == null || lng == null) continue;
        if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
        minLng = Math.min(minLng, lng);
        maxLng = Math.max(maxLng, lng);
        seen += 1;
    }

    if (seen === 0) return null;

    const padLat = Math.max(0, (MIN_BBOX_SPAN_DEG - (maxLat - minLat)) / 2);
    const padLng = Math.max(0, (MIN_BBOX_SPAN_DEG - (maxLng - minLng)) / 2);

    return {
        minLng: minLng - padLng,
        minLat: minLat - padLat,
        maxLng: maxLng + padLng,
        maxLat: maxLat + padLat,
    };
}

/**
 * Label the time a reading applies to, for captions like
 * "Microclimate at 2:30 PM".
 *
 * @param {number|null} minutes - slider minutes, or null for "now"
 * @returns {string} 12-hour clock, or "now" when the slider is untouched
 */
export function formatReadingTime(minutes) {
    const mins = asFiniteNumber(minutes);
    if (mins == null) return 'now';
    const wrapped = ((Math.round(mins) % 1440) + 1440) % 1440;
    const h24 = Math.floor(wrapped / 60);
    const m = wrapped % 60;
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = ((h24 + 11) % 12) + 1;
    return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Collapse one RPC row into everything the UI needs for a given slider time.
 *
 * @param {object|null} entry
 * @param {number|null} minutes
 * @param {Date} [now]
 * @returns {{
 *   available: boolean,
 *   sunFraction: number|null,
 *   sunPercent: string,
 *   sunLabel: string|null,
 *   windExposure: number|null,
 *   windSpeedMs: number|null,
 *   windLabel: string|null,
 *   comfortHint: string|null,
 *   isLiveSun: boolean,
 *   confidence: number|null,
 * }}
 */
export function readMicroclimate(entry, minutes, now = new Date()) {
    const sunFraction = resolveSunFraction(entry, minutes, now);
    const windExposure = resolveWindExposure(entry);
    const windSpeedMs = resolveEffectiveWindMs(entry);
    const comfortHint = resolveComfortHint(entry);
    const hourLocal = localHourForMinutes(minutes, now);
    const isLiveSun = Boolean(
        entry
        && asFiniteNumber(entry.effective_sun) != null
        && resolveSkylinePilotFraction(entry, minutes, now) == null
        && (minutes == null || hourLocal === melbourneHourNow(now))
    );

    return {
        available: Boolean(entry) && (hasSunProfile(entry) || windExposure != null || comfortHint != null),
        sunFraction,
        sunPercent: formatSunPercent(sunFraction),
        sunLabel: describeSun(sunFraction),
        windExposure,
        windSpeedMs,
        windLabel: describeWindExposure(windExposure, windSpeedMs),
        comfortHint,
        isLiveSun,
        confidence: asFiniteNumber(entry?.geometry_confidence),
    };
}

/**
 * Mapbox pin key from cached microclimate. Returns null when the venue has
 * no profile so callers can fall back to existing client estimates.
 *
 * @param {ReturnType<typeof readMicroclimate>|null} reading
 * @returns {'sunshine'|'sunny'|'cloudy'|'windy'|'default'|null}
 */
export function pinStateFromMicroclimate(reading) {
    if (!reading?.available) return null;
    const sun = asFiniteNumber(reading.sunFraction);
    const wind = asFiniteNumber(reading.windExposure);
    const windMs = asFiniteNumber(reading.windSpeedMs);
    if (sun == null && wind == null) return null;
    if (sun != null && sun >= 0.75) return 'sunshine';
    // Exposed only matters when there is wind to be exposed to.
    if (wind != null && wind >= 0.66 && (windMs == null || windMs >= BREEZY_WIND_MS)) return 'windy';
    if (sun != null && sun >= 0.4) return 'sunny';
    if (sun != null && sun > 0) return 'cloudy';
    if (sun != null) return 'default';
    return null;
}

/**
 * 0–100 pin badge from the cached sun fraction. Null when unknown so the
 * map can keep its existing score fallback.
 *
 * @param {ReturnType<typeof readMicroclimate>|null} reading
 * @returns {number|null}
 */
export function markerScoreFromMicroclimate(reading) {
    const sun = asFiniteNumber(reading?.sunFraction);
    if (sun == null) return null;
    return Math.round(clamp01(sun) * 100);
}

/**
 * Merge a fresh `venues_in_bbox` response into the rows already held.
 *
 * Rows for venues in the new viewport replace their old copies; rows for
 * venues outside it are kept. Replacing the whole map made the score depend
 * on the camera: zoom in on one venue and every list row outside the
 * viewport lost its profile and fell back to the weather score (63 in the
 * list while the pin and card, in view, showed the profile's 13).
 *
 * @param {Record<string, object>|null|undefined} prev
 * @param {Array<object>|null|undefined} rows
 * @returns {Record<string, object>} `prev` itself when nothing changed
 */
export function mergeMicroclimateRows(prev, rows) {
    const list = Array.isArray(rows) ? rows.filter((row) => row?.id != null) : [];
    if (list.length === 0) return prev ?? Object.create(null);
    const next = Object.assign(Object.create(null), prev);
    for (const row of list) next[row.id] = row;
    return next;
}

/**
 * Resolve a `venues_in_bbox` row whether the caller keyed the id as a string
 * or a number. Map markers already try both; the venue sheet must too.
 *
 * @param {Record<string, object>|null|undefined} byId
 * @param {string|number|null|undefined} venueId
 * @returns {object|null}
 */
export function lookupMicroclimateEntry(byId, venueId) {
    if (venueId == null || !byId) return null;
    return byId[venueId] ?? byId[String(venueId)] ?? null;
}

/**
 * Format a sun-hour count for the sheet. Numeric zero must render as `0h`,
 * never `Oh` — `hours || 'O'` (letter O as a "zero" fallback) is the trap
 * that produced "Oh Sun Today".
 *
 * @param {number|null|undefined} hours
 * @param {{ digits?: number }} [options]
 * @returns {string}
 */
export function formatSunHours(hours, { digits } = {}) {
    const n = asFiniteNumber(hours);
    if (n == null) return '—';
    const text = Number.isFinite(digits) && digits >= 0
        ? n.toFixed(digits)
        : String(Math.round(n));
    return `${text}h`;
}

const PEAK_SLOT_THRESHOLD = 0.5;

function hourClockLabel(hour) {
    const rounded = Math.round(hour);
    if (rounded === 0 || rounded === 24) return '12am';
    if (rounded < 12) return `${rounded}am`;
    if (rounded === 12) return '12pm';
    return `${rounded - 12}pm`;
}

/**
 * Daily totals from a 24-slot `sun_hour_fraction` curve.
 *
 * Formula: each slot is the fraction (0–1) of that Melbourne-local hour
 * with sun, so the sum of slots ≈ hours of direct sun. The peak window is
 * the longest contiguous run of slots at or above 0.5 (at least half the
 * hour in sun), labelled with the start hour and the first hour after the
 * run (end-exclusive).
 *
 * @param {unknown} curve
 * @returns {{
 *   totalHours: number|null,
 *   peakWindow: string|null,
 *   peakStartHour: number|null,
 *   peakEndHour: number|null,
 * }}
 */
export function sunCurveTotals(curve) {
    const empty = {
        totalHours: null,
        peakWindow: null,
        peakStartHour: null,
        peakEndHour: null,
    };
    if (!Array.isArray(curve) || curve.length !== SUN_CURVE_SLOTS) return empty;

    let sum = 0;
    let bestStart = -1;
    let bestLen = 0;
    let curStart = -1;
    let curLen = 0;

    for (let i = 0; i < SUN_CURVE_SLOTS; i += 1) {
        const slot = asFiniteNumber(curve[i]);
        if (slot != null) sum += clamp01(slot);

        const high = slot != null && clamp01(slot) >= PEAK_SLOT_THRESHOLD;
        if (high) {
            if (curStart < 0) curStart = i;
            curLen += 1;
            if (curLen > bestLen) {
                bestLen = curLen;
                bestStart = curStart;
            }
        } else {
            curStart = -1;
            curLen = 0;
        }
    }

    const totalHours = Math.round(sum * 10) / 10;
    if (bestLen <= 0) {
        return {
            totalHours,
            peakWindow: null,
            peakStartHour: null,
            peakEndHour: null,
        };
    }

    const peakStartHour = bestStart;
    const peakEndHour = bestStart + bestLen;
    return {
        totalHours,
        peakWindow: `${hourClockLabel(peakStartHour)} – ${hourClockLabel(peakEndHour)}`,
        peakStartHour,
        peakEndHour,
    };
}
