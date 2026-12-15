import { DEFAULT_TIME_ZONE, venueDayBounds } from './balconySunEngine.js';
import { calculateSkylineGeometry, SKYLINE_PILOT_REFRESH_MS, SKYLINE_PILOT_VENUE_IDS } from './skylinePilot.js';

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
    url.searchParams.set('select', 'venue_id,geometry_confidence,sun_horizon_deg,venues!inner(id,lat,lng,typeLabel,typeCategory)');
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
        date, horizon: reading.horizon, clearHours: reading.clearHours,
        daily: { date, timeZone, dayStart: +dayStart, dayEnd: +dayEnd,
            sunrise: sunrise ? +sunrise : null, sunset: sunset ? +sunset : null, totalMinutes,
            windows: windows.map(({ start, end }) => ({ start: +start, end: +end })) },
    };
}

/** Read-only endpoint. The runtime flag can turn off the deploy-preview pilot. */
export async function skylinePilotResponse(request, { context, env, now = () => new Date(), fetchImpl = fetch }) {
    if (request.method !== 'GET') return reply({ status: 'method_not_allowed' }, 405);
    const flag = env('SUNSTAY_SKYLINE_PILOT');
    const enabled = context === 'deploy-preview' && flag !== 'off' || context === 'production' && flag === 'on';
    if (!enabled) return reply({ status: 'disabled' }, 404);

    const supabaseUrl = env('VITE_SUPABASE_URL');
    const anonKey = env('VITE_SUPABASE_ANON_KEY');
    if (!supabaseUrl || !anonKey) return reply({ status: 'unconfigured' }, 503);

    try {
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
        const profiles = await loadProfiles({ supabaseUrl, anonKey, signal, fetchImpl });
        const at = now();
        const { date, end } = venueDayBounds(at, DEFAULT_TIME_ZONE);
        const expiresAt = Math.min(+at + SKYLINE_PILOT_REFRESH_MS, +end);
        const venues = {};
        for (const row of profiles) {
            if (row.venue_id !== row.venues?.id) continue;
            const reading = calculateSkylineGeometry({ venue: row.venues, confidence: row.geometry_confidence,
                horizon: row.sun_horizon_deg, now: at });
            if (reading) venues[row.venue_id] = serialiseReading(reading);
        }
        return reply({ date, generatedAt: +at, expiresAt, venues }, 200, expiresAt - at);
    } catch {
        return reply({ status: 'unavailable' }, 503);
    }
}
