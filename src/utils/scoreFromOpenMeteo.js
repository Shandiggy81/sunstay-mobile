/**
 * Pair live Open-Meteo weather + venue exposure with calculateSunstayScore.
 *
 * Keeps the cozy-index module free of React and suncalc. Sun geometry comes
 * from getSunPositionForMap (0=N clockwise), matching calculateSunstayScore.
 */
import { calculateSunstayScore } from './calculateSunstayScore.js';
import { getSunPositionForMap } from './sunPosition.js';
import { directSunScore } from './directSunScore.js';
import { describeSun } from './microclimate.js';
import { checkIfShaded } from './solarMath.js';
import { hasObstacleData } from './venueSun.js';
import { getVenueFacingBearing } from '../data/sunshineIntelligence.js';
import { getCurrentHourlyIndex, openMeteoLocalTimeToDate, wallClockHourKey } from './weatherService.js';
import { toWindKmh } from './windUnits.js';

const MELBOURNE_COORDS = { lat: -37.8136, lng: 144.9631 };
const UNAVAILABLE_COMFORT = { score: null, label: 'Score unavailable', unavailable: true };
const HOUR_MS = 60 * 60 * 1000;

const INDOOR_TAGS = new Set(['indoor', 'indoor warmth']);
const COVERED_TAGS = new Set(['covered', 'fireplace']);
const PARTIAL_TAGS = new Set(['shaded', 'umbrellas', 'shade']);

function toFiniteNumber(value, fallback = null) {
    if (value === null || value === undefined || value === '') return fallback;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function tagList(venue) {
    return (venue?.tags || []).map((t) => String(t).trim().toLowerCase());
}

/**
 * Map venue tags / shielding / explicit exposure onto OPEN|PARTIAL|COVERED|INDOOR.
 * @param {object|null|undefined} venue
 * @returns {'OPEN'|'PARTIAL'|'COVERED'|'INDOOR'}
 */
export function deriveVenueExposure(venue) {
    if (!venue) return 'OPEN';
    const explicit = venue.exposure ?? venue.exposureClass ?? venue.seatingExposure;
    if (explicit != null && String(explicit).trim() !== '') {
        return String(explicit).trim().toUpperCase();
    }

    const indoorPct = toFiniteNumber(venue.indoorPercentage ?? venue.indoor_percentage, 0) ?? 0;
    if (indoorPct >= 80) return 'INDOOR';

    const tags = tagList(venue);
    if (tags.some((t) => INDOOR_TAGS.has(t))) return 'INDOOR';

    const rainCover = toFiniteNumber(venue.shielding?.rainCover);
    const flaggedCovered = Boolean(
        venue.coveredOutdoor ??
        venue.covered_outdoor ??
        venue.hasCover,
    );
    if (
        tags.some((t) => COVERED_TAGS.has(t)) ||
        flaggedCovered ||
        (rainCover != null && rainCover >= 60)
    ) {
        return 'COVERED';
    }

    if (tags.some((t) => PARTIAL_TAGS.has(t))) return 'PARTIAL';
    return 'OPEN';
}

/**
 * Compass facing of the unshaded outdoor exposure.
 * Explicit fields win; otherwise infer (degrees 0=N).
 * @param {object|null|undefined} venue
 * @returns {string|number|null}
 */
export function deriveVenueFacing(venue) {
    if (!venue) return null;
    const explicit = venue.venueExposureFacing
        ?? venue.outdoorZone?.aspect
        ?? venue.outdoor_aspect
        ?? venue.outdoorAspect
        ?? venue.balcony_facing
        ?? venue.orientation
        ?? venue.roomTypes?.[0]?.orientation
        ?? venue.roomFacing;
    if (explicit != null && String(explicit).trim() !== '' && String(explicit).toLowerCase() !== 'open') {
        return explicit;
    }
    try {
        return getVenueFacingBearing(venue);
    } catch {
        return null;
    }
}

/**
 * Wind speed in km/h from the Open-Meteo-shaped weather object.
 * `wind.speed` is stored as m/s (OpenWeather-compatible); `windKmh` is native.
 */
export function windKmhFromWeather(weather) {
    return validWindKmh(weather?.windKmh) ?? validWindKmh(weather?.wind?.speed, { from: 'ms' });
}

function validWindKmh(value, options) {
    if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
    const kmh = toWindKmh(value, options);
    return Number.isFinite(kmh) ? kmh : null;
}

function windKmhForScoreTime(weather, at, now) {
    if (!at) return windKmhFromWeather(weather);

    const hourly = weather?.hourly;
    const tz = tzOffsetFromWeather(weather);
    const observedHour = openMeteoLocalTimeToDate(hourly?.time?.[hourly._currentIndex], tz) ?? now;
    if (wallClockHourKey(at, tz) === wallClockHourKey(observedHour, tz)) return windKmhFromWeather(weather);

    const index = getCurrentHourlyIndex(hourly, tz, at);
    const forecastHour = openMeteoLocalTimeToDate(hourly?.time?.[index], tz);
    // The index lookup can return an earlier slot when the requested hour is absent.
    if (!forecastHour || at < forecastHour || at - forecastHour >= HOUR_MS) return null;
    return validWindKmh(hourly?.wind_speed_10m?.[index]);
}

/**
 * Rain probability 0–100 from current hourly slot (or raining-now fallback).
 */
export function rainProbabilityFromWeather(weather) {
    if (!weather) return 0;
    const direct = toFiniteNumber(weather.precipProbability ?? weather.rainChance);
    if (direct != null) return direct;
    const idx = weather.hourly?._currentIndex;
    const hourly = weather.hourly?.precipitation_probability;
    if (Number.isFinite(idx) && Array.isArray(hourly) && Number.isFinite(hourly[idx])) {
        return hourly[idx];
    }
    if ((weather.precipitation ?? 0) > 0) return 70;
    return 0;
}

function sunPositionForVenue(venue, now) {
    const lat = toFiniteNumber(venue?.lat) ?? MELBOURNE_COORDS.lat;
    const lng = toFiniteNumber(venue?.lng ?? venue?.lon) ?? MELBOURNE_COORDS.lng;
    return getSunPositionForMap(lat, lng, now);
}

function tzOffsetFromWeather(weather) {
    return toFiniteNumber(weather?.hourly?._tzOffsetSeconds ?? weather?.utcOffsetSeconds, 36000) ?? 36000;
}

/**
 * True when `at` falls in the live “now” hourly slot (or the same Melbourne
 * wall-clock hour when hourly index metadata is missing).
 * @param {object|null|undefined} weather
 * @param {Date} at
 * @returns {boolean}
 */
export function isLiveScoreTimestamp(weather, at) {
    if (!(at instanceof Date) || Number.isNaN(at.getTime())) return true;
    const tz = tzOffsetFromWeather(weather);
    const hourly = weather?.hourly;
    if (hourly?.time?.length && Number.isFinite(hourly._currentIndex)) {
        return getCurrentHourlyIndex(hourly, tz, at) === hourly._currentIndex;
    }
    return wallClockHourKey(at, tz) === wallClockHourKey(new Date(), tz);
}

function overlayHourlyWeather(weather, idx) {
    const hourly = weather.hourly;
    const temp = toFiniteNumber(hourly.temperature_2m?.[idx]);
    const apparent = toFiniteNumber(hourly.apparent_temperature?.[idx]);
    const windKmh = toFiniteNumber(hourly.wind_speed_10m?.[idx]);
    const precip = toFiniteNumber(hourly.precipitation_probability?.[idx]);
    const uv = toFiniteNumber(hourly.uv_index?.[idx]);
    const clouds = toFiniteNumber(hourly.cloud_cover?.[idx]);
    const gusts = toFiniteNumber(hourly.wind_gusts_10m?.[idx]);

    return {
        ...weather,
        main: {
            ...weather.main,
            temp: temp ?? weather.main?.temp,
            feels_like: apparent ?? weather.main?.feels_like,
        },
        wind: {
            ...weather.wind,
            speed: windKmh != null ? windKmh / 3.6 : weather.wind?.speed,
        },
        windKmh: windKmh ?? weather.windKmh,
        windGusts: gusts ?? weather.windGusts,
        uvi: uv ?? weather.uvi,
        precipProbability: precip ?? weather.precipProbability,
        cloudCoverPct: clouds ?? weather.cloudCoverPct,
        clouds: { all: clouds ?? weather.clouds?.all },
        apparentTemp: apparent ?? weather.apparentTemp,
    };
}

/**
 * Weather object used for scoring at `at`. Live current-hour timestamps keep
 * the original current fields so the result matches today’s live score.
 * @param {object|null|undefined} weather
 * @param {Date|null|undefined} at
 * @returns {object|null|undefined}
 */
export function weatherForScoreTime(weather, at) {
    if (!weather || !(at instanceof Date) || Number.isNaN(at.getTime())) return weather;
    if (isLiveScoreTimestamp(weather, at)) return weather;
    const hourly = weather.hourly;
    if (!hourly?.time?.length) return weather;
    const idx = getCurrentHourlyIndex(hourly, tzOffsetFromWeather(weather), at);
    return overlayHourlyWeather(weather, idx);
}

/**
 * Build calculateSunstayScore input from live Open-Meteo weather + a venue.
 *
 * @param {object|null|undefined} weather
 * @param {object|null|undefined} venue
 * @param {object} [options]
 * @param {Date} [options.at] - settled Melbourne instant; pulls hourly forecast + sun at that time
 * @param {Date} [options.now]
 * @param {{ azimuth?: number, altitude?: number }|null} [options.sun] - skip suncalc when provided
 * @returns {import('./calculateSunstayScore').SunstayScoreInput}
 */
export function buildSunstayScoreInput(weather, venue, options = {}) {
    const explicitAt = options.at instanceof Date && !Number.isNaN(options.at.getTime())
        ? options.at
        : null;
    const useLiveNow = !explicitAt || isLiveScoreTimestamp(weather, explicitAt);
    const now = options.now instanceof Date && !Number.isNaN(options.now.getTime()) ? options.now : new Date();
    const scoredWeather = explicitAt ? weatherForScoreTime(weather, explicitAt) : weather;
    const sun = options.sun === null
        ? { azimuth: null, altitude: null }
        : options.sun ?? sunPositionForVenue(venue, useLiveNow ? now : explicitAt);

    return {
        temperatureC: toFiniteNumber(scoredWeather?.main?.temp ?? scoredWeather?.apparentTemp ?? scoredWeather?.temp),
        windKmh: windKmhForScoreTime(weather, explicitAt, now),
        rainProbability: rainProbabilityFromWeather(scoredWeather),
        uvIndex: toFiniteNumber(scoredWeather?.uvi ?? scoredWeather?.uvIndex),
        sunAzimuthDeg: toFiniteNumber(sun?.azimuth ?? sun?.azimuthDeg),
        sunAltitudeDeg: toFiniteNumber(sun?.altitude ?? sun?.altitudeDeg),
        venueExposureFacing: deriveVenueFacing(venue),
        exposure: deriveVenueExposure(venue),
    };
}

/**
 * @param {object|null|undefined} weather
 * @param {object|null|undefined} venue
 * @param {object} [options]
 * @param {Date} [options.at] - settled timestamp; hourly forecast + sun at that instant
 * @returns {{ score: number|null, label: string, unavailable?: boolean }}
 */
export function scoreVenueFromWeather(weather, venue, options = {}) {
    if (!weather) return { ...UNAVAILABLE_COMFORT };
    const input = buildSunstayScoreInput(weather, venue, options);
    return input.windKmh === null ? { ...UNAVAILABLE_COMFORT } : calculateSunstayScore(input);
}

/**
 * Direct-sun score (0–100) for a venue with no microclimate profile: sun
 * height at the venue × forecast cloud cover × seating exposure, at `at`
 * (the time-of-day slider) or now. Same meaning and scale as the cached
 * profile score, so the "Sun score" label holds for both.
 *
 * @param {object|null|undefined} weather
 * @param {object|null|undefined} venue
 * @param {object} [options]
 * @param {Date} [options.at] - settled Melbourne instant; hourly cloud + sun at that time
 * @param {Date} [options.now]
 * @param {{ altitude?: number }|null} [options.sun] - skip suncalc when provided
 * @returns {{ score: number|null, label: string|null, unavailable?: boolean }}
 */
export function sunScoreFromWeather(weather, venue, options = {}) {
    if (!weather) return { score: null, label: 'Score unavailable', unavailable: true };
    const explicitAt = options.at instanceof Date && !Number.isNaN(options.at.getTime())
        ? options.at
        : null;
    const useLiveNow = !explicitAt || isLiveScoreTimestamp(weather, explicitAt);
    const now = useLiveNow
        ? (options.now instanceof Date ? options.now : new Date())
        : explicitAt;
    const scoredWeather = explicitAt ? weatherForScoreTime(weather, explicitAt) : weather;
    const sun = options.sun ?? sunPositionForVenue(venue, now);
    const altitude = toFiniteNumber(sun?.altitude ?? sun?.altitudeDeg);
    const shaded = altitude != null && altitude > 0 && hasObstacleData(venue)
        && checkIfShaded(altitude, Number(venue.obstacle_height), Number(venue.obstacle_distance));

    const score = directSunScore({
        sunAltitudeDeg: altitude,
        cloudCoverPct: toFiniteNumber(scoredWeather?.cloudCoverPct ?? scoredWeather?.clouds?.all),
        exposure: deriveVenueExposure(venue),
        shaded,
    });
    if (score == null) return { score: null, label: 'Score unavailable', unavailable: true };
    return { score, label: describeSun(score / 100) };
}
