import { DEFAULT_TIME_ZONE } from './balconySunEngine.js';
import { calculateSkylinePilot, SKYLINE_PILOT_REFRESH_MS, SKYLINE_PILOT_VENUE_IDS } from './skylinePilot.js';
import { venueTimeParts } from './venueTime.js';
import { fetchOpenMeteoWeatherLive } from './weatherService.js';

const MELBOURNE = { lat: -37.8136, lng: 144.9631 };
const HOUR_MS = 60 * 60_000;

export function skylinePilotCacheHeaders(lifetimeMs) {
    const headers = { 'Cache-Control': 'no-store' };
    const seconds = Math.min(60, Math.floor(lifetimeMs / 1000));
    if (seconds >= 1) {
        headers['Netlify-CDN-Cache-Control'] = `public, s-maxage=${seconds}, must-revalidate`;
    }
    return headers;
}

function reply(body, status, lifetimeMs = 0) {
    return Response.json(body, { status, headers: skylinePilotCacheHeaders(lifetimeMs) });
}

async function loadProfiles({ supabaseUrl, anonKey, signal, fetchImpl }) {
    const url = new URL('/rest/v1/microclimate_profiles', supabaseUrl);
    url.searchParams.set('select', 'venue_id,geometry_confidence,sun_horizon_deg,venues!inner(id,lat,lng,typeLabel,typeCategory,obstacle_height,obstacle_distance)');
    url.searchParams.set('venue_id', `in.(${SKYLINE_PILOT_VENUE_IDS.join(',')})`);
    const response = await fetchImpl(url, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` }, signal, redirect: 'error',
    });
    if (!response.ok) throw new Error('Profile read failed');
    const profiles = await response.json();
    if (!Array.isArray(profiles)) throw new Error('Invalid profile response');
    return profiles;
}

function serialiseReading(reading) {
    const { date, timeZone, dayStart, dayEnd, sunrise, sunset, totalMinutes, windows } = reading.daily;
    return {
        ...reading,
        daily: { date, timeZone, dayStart: +dayStart, dayEnd: +dayEnd,
            sunrise: sunrise ? +sunrise : null, sunset: sunset ? +sunset : null, totalMinutes,
            windows: windows.map(({ start, end }) => ({ start: +start, end: +end })) },
    };
}

/** Read-only endpoint. The runtime flag can turn off the deploy-preview pilot. */
export async function skylinePilotResponse(request, { context, env, now = () => new Date(),
    fetchImpl = fetch, loadWeather = fetchOpenMeteoWeatherLive }) {
    if (request.method !== 'GET') return reply({ status: 'method_not_allowed' }, 405);
    const flag = env('SUNSTAY_SKYLINE_PILOT');
    const enabled = context === 'deploy-preview' && flag !== 'off' || context === 'production' && flag === 'on';
    if (!enabled) return reply({ status: 'disabled' }, 404);

    const supabaseUrl = env('VITE_SUPABASE_URL');
    const anonKey = env('VITE_SUPABASE_ANON_KEY');
    if (!supabaseUrl || !anonKey) return reply({ status: 'unconfigured' }, 503);

    try {
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
        const [profiles, weather] = await Promise.all([
            loadProfiles({ supabaseUrl, anonKey, signal, fetchImpl }),
            loadWeather(MELBOURNE.lat, MELBOURNE.lng, signal, { supabaseUrl, anonKey, fetchImpl }),
        ]);
        const at = now();
        const { date } = venueTimeParts(at, DEFAULT_TIME_ZONE);
        const expiresAt = Math.min(+at + SKYLINE_PILOT_REFRESH_MS, (Math.floor(+at / HOUR_MS) + 1) * HOUR_MS);
        const venues = {};
        for (const row of profiles) {
            if (row.venue_id !== row.venues?.id) continue;
            const reading = calculateSkylinePilot({ venue: row.venues, confidence: row.geometry_confidence,
                horizon: row.sun_horizon_deg, weather, now: at });
            if (reading) venues[row.venue_id] = serialiseReading(reading);
        }
        return reply({ date, generatedAt: +at, expiresAt, venues }, 200, expiresAt - at);
    } catch {
        return reply({ status: 'unavailable' }, 503);
    }
}
