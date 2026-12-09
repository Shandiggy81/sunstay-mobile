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

const PILOT_VENUE_IDS = new Set(['clue-2024-105929-383', 'dv-20', 'dv-22']);

/** Date-specific sun estimates for the deploy preview, using the card's shade calculation. */
export function withSkylinePilot(byId, { venues, horizons, weather, now }) {
    if (!weather || weather.source === 'demo' || weather.unavailable || weather.error || !horizons.size) return byId;

    const { date, hour: nowHour } = venueTimeParts(now, DEFAULT_TIME_ZONE);
    const adjusted = {};
    for (const venue of venues) {
        if (!PILOT_VENUE_IDS.has(venue.id)) continue;
        const zone = venue.timeZone ?? venue.timezone ?? DEFAULT_TIME_ZONE;
        if (zone !== DEFAULT_TIME_ZONE || venue.lat == null || venue.lng == null) continue;
        const entry = freshMicroclimateEntry(byId, venue.id, now);
        const confidence = entry?.geometry_confidence;
        if (!Number.isFinite(confidence) || confidence < SUN_CONFIDENCE_THRESHOLDS.calculated || confidence > 1) continue;
        const horizon = parseSunHorizon(horizons.get(venue.id));
        const original = outdoorSunDay({ lat: venue.lat, lng: venue.lng, horizon, date, timeZone: zone });
        const daily = isCafeVenue(venue) ? roundedSunDay(original) : original;
        if (!daily) continue;

        const forecast = venueSunForecast({ venue, weather, now });
        if (!forecast.hasHourly) continue;
        const clearHours = shadeByHour({ windows: daily.windows, timeZone: zone }).hours;
        const hours = clearHours.map((fraction, hour) => {
            if (fraction === 0 || (hour === nowHour && forecast.now.rain === 'raining')) return 0;
            const share = slotForecastShare(forecast.hours[hour]);
            return share == null ? null : fraction * share;
        });
        adjusted[venue.id] = { ...entry, skylinePilot: { date, daily, horizon, hours } };
    }

    return Object.keys(adjusted).length ? { ...byId, ...adjusted } : byId;
}
