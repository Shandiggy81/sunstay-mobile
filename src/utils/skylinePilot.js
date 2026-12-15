import { DEFAULT_TIME_ZONE } from './balconySunEngine.js';
import { isCafeVenue } from './cafeCardTiles.js';
import { freshMicroclimateEntry } from './microclimateProvenance.js';
import { shadeByHour } from './outsideToday.js';
import { slotForecastShare } from './sunForecastState.js';
import { outdoorSunDay, parseSunHorizon } from './sunMoments.js';
import { SUN_CONFIDENCE_THRESHOLDS } from './sunSourceConfidence.js';
import { roundedSunDay } from './sunWindowsCard.js';
import { venueSunForecast } from './venueSun.js';
import { venueTimeParts } from './venueTime.js';

export const SKYLINE_PILOT_VENUE_IDS = Object.freeze(['clue-2024-105929-383', 'dv-20', 'dv-22']);
export const SKYLINE_PILOT_REFRESH_MS = 5 * 60_000;
export const SKYLINE_PILOT_FETCH_TIMEOUT_MS = 8_000;
export const SKYLINE_PILOT_GRACE_MS = 30_000;

/** Shared clear-sky windows and forecast scores for the venue's Melbourne day. */
export function calculateSkylinePilot({ venue, confidence, horizon, weather, now }) {
    if (!SKYLINE_PILOT_VENUE_IDS.includes(venue?.id) || !weather
        || weather.source === 'demo' || weather.unavailable || weather.error) return null;
    const zone = venue.timeZone ?? venue.timezone ?? DEFAULT_TIME_ZONE;
    if (zone !== DEFAULT_TIME_ZONE || venue.lat == null || venue.lng == null
        || !Number.isFinite(confidence) || confidence < SUN_CONFIDENCE_THRESHOLDS.calculated || confidence > 1) return null;
    const { date, hour: nowHour } = venueTimeParts(now, zone);
    const parsed = parseSunHorizon(horizon);
    const original = outdoorSunDay({ lat: venue.lat, lng: venue.lng, horizon: parsed, date, timeZone: zone });
    const daily = isCafeVenue(venue) ? roundedSunDay(original) : original;
    if (!daily) return null;

    const forecast = venueSunForecast({ venue, weather, now });
    if (!forecast.hasHourly) return null;
    const clearHours = shadeByHour({ windows: daily.windows, timeZone: zone }).hours;
    const hours = clearHours.map((fraction, hour) => {
        if (fraction === 0 || (hour === nowHour && forecast.now.rain === 'raining')) return 0;
        const share = slotForecastShare(forecast.hours[hour]);
        return share == null ? null : fraction * share;
    });
    return { date, daily, horizon: parsed, hours, forecast };
}

const isScore = value => value === null || Number.isFinite(value) && value >= 0 && value <= 1;
const asDate = value => typeof value === 'number' && Math.abs(value) <= 8.64e15 ? new Date(value) : null;

function readDay(day, date) {
    if (day?.date !== date || day.timeZone !== DEFAULT_TIME_ZONE || !Array.isArray(day.windows)
        || !Number.isFinite(day.totalMinutes) || day.totalMinutes < 0) return null;
    const dayStart = asDate(day.dayStart);
    const dayEnd = asDate(day.dayEnd);
    if (!dayStart || !dayEnd || !(dayEnd > dayStart)) return null;
    const windows = day.windows.map(window => ({ start: asDate(window?.start), end: asDate(window?.end) }));
    if (windows.some(({ start, end }) => !start || !end || start < dayStart || end > dayEnd || start >= end)) return null;
    return { date, timeZone: day.timeZone, dayStart, dayEnd, windows, totalMinutes: day.totalMinutes,
        sunrise: asDate(day.sunrise), sunset: asDate(day.sunset) };
}

export function skylinePilotAgeMs(headerValue) {
    return typeof headerValue === 'string' && /^\d+$/.test(headerValue) ? Number(headerValue) * 1000 : 0;
}

/** Apply the lifetime remaining after CDN caching to receivedAt on the client's clock. */
export function readServerSkylinePilot(payload, receivedAt, ageMs = 0) {
    if (!payload || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date) || !Number.isFinite(payload.expiresAt)
        || !Number.isFinite(payload.generatedAt) || !Number.isFinite(receivedAt)
        || !payload.venues || typeof payload.venues !== 'object') return null;
    const lifetime = payload.expiresAt - payload.generatedAt;
    if (lifetime <= 0 || lifetime > SKYLINE_PILOT_REFRESH_MS) return null;

    const venues = {};
    for (const id of SKYLINE_PILOT_VENUE_IDS) {
        const reading = payload.venues[id];
        if (reading?.date !== payload.date || !Array.isArray(reading.hours) || reading.hours.length !== 24
            || !reading.hours.every(isScore) || !Array.isArray(reading.forecast?.hours)
            || reading.forecast.hours.length !== 24) continue;
        const daily = readDay(reading.daily, payload.date);
        const horizon = parseSunHorizon(reading.horizon);
        if (!daily || !horizon) continue;
        venues[id] = { ...reading, daily, horizon };
    }
    return { date: payload.date, expiresAt: receivedAt + Math.max(0, lifetime - ageMs), venues };
}

export function skylinePilotRefreshDelay(result, nowMs) {
    if (!result) return SKYLINE_PILOT_REFRESH_MS;
    return Math.max(5_000, Math.min(SKYLINE_PILOT_REFRESH_MS, result.expiresAt - nowMs));
}

/** Keep the current day's reading briefly while its replacement is loading. */
export function withServerSkylinePilot(byId, result, now) {
    if (!result || result.expiresAt + SKYLINE_PILOT_GRACE_MS <= +now
        || result.date !== venueTimeParts(now, DEFAULT_TIME_ZONE).date) return byId;
    const adjusted = {};
    for (const id of SKYLINE_PILOT_VENUE_IDS) {
        const skylinePilot = result.venues[id];
        if (!skylinePilot) continue;
        const entry = freshMicroclimateEntry(byId, id, now);
        if (entry) adjusted[id] = { ...entry, skylinePilot };
    }
    return Object.keys(adjusted).length ? { ...byId, ...adjusted } : byId;
}
