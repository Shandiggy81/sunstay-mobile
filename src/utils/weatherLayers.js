/**
 * The map's two Xweather layers, rain radar and wind: which one is on, how
 * each should look, and when its weather is out of date. Pure; the layers
 * themselves are added and removed by weatherLayerHost.js.
 */

const MINUTE = 60_000;

/** One at a time: tapping the lit switch turns it off, the other one takes over. */
export function nextWeatherLayer(current, tapped) {
    return current === tapped ? null : tapped;
}

/**
 * The map allows one resume per visit. Moving wind is the only layer that
 * redraws non-stop, so it stays off after the map has been lost.
 */
export function weatherLayerAfterMapLoss(current) {
    return current === 'rain' ? 'rain' : null;
}

// The wind data describes the city, not the gap between two buildings, so the
// streaks fade out as the city centre fills the screen.
const FADE_FROM_ZOOM = 11.5;
const GONE_BY_ZOOM = 13;

export function windOpacity(zoom) {
    if (!Number.isFinite(zoom)) return 1;
    return Math.min(1, Math.max(0, (GONE_BY_ZOOM - zoom) / (GONE_BY_ZOOM - FADE_FROM_ZOOM)));
}

/**
 * The library spreads a fixed number of streaks over each map tile, and tiles
 * double in size between whole zooms. This keeps the share of the map they
 * cover about the same. Steps of 4, because a change restarts the streaks.
 */
export function windDensity(zoom) {
    if (!Number.isFinite(zoom)) return 32;
    return 4 * Math.round(4 * 2 ** (zoom - Math.floor(zoom)));
}

const STREAK_SPEED = 5;
const STEADY_FROM_KMH = 18;

/**
 * Each streak moves at the speed of the wind data under it, times this factor.
 * Streaks speed up with the wind until the fastest wind on screen passes
 * 18 km/h, then hold, which is as fast as the fastest streaks in the approved
 * calm look went: any faster and the fastest lines break into dots. The library
 * also multiplies the speed by half the screen's pixel ratio, which would run
 * an iPhone 1.5 times too fast.
 * @param {number | null} kmh the fastest wind on screen; the header's reading until the wind data arrives
 */
export function windSpeedFactor(kmh, pixelRatio) {
    const ratio = pixelRatio > 0 ? pixelRatio : 2;
    const factor = kmh > STEADY_FROM_KMH ? STREAK_SPEED * STEADY_FROM_KMH / kmh : STREAK_SPEED;
    return factor * 2 / ratio;
}

/** Where to read the wind data: a 9 by 9 grid over the map on screen, edges included. */
export function windSamplePoints({ west, south, east, north }) {
    const points = [];
    for (let i = 0; i <= 8; i++) {
        for (let j = 0; j <= 8; j++) points.push({ lat: south + (north - south) * j / 8, lon: west + (east - west) * i / 8 });
    }
    return points;
}

/**
 * The fastest wind in the library's answers at those points, in whole km/h
 * rounded up, or null with nothing to go on. Each answer maps a layer to
 * `{ value, angle, nodata }`, where the value is the speed in metres per second.
 */
export function fastestWindKmh(answers) {
    let fastest = null;
    for (const answer of answers) {
        for (const reading of Object.values(answer ?? {})) {
            if (reading?.nodata || !Number.isFinite(reading?.value)) continue;
            fastest = Math.max(fastest ?? 0, Math.ceil(Math.round(reading.value * 36) / 10));
        }
    }
    return fastest;
}

// Metres per second to colour: the wind blues of the venue card, darker where
// it's stronger, and paler ones for the After Dark map.
const WIND_RANGE = { min: 0, max: 17 };
const DAY_STOPS = [0, '#0ea5e9', 3, '#0284c7', 8, '#075985', 17, '#082f49'];
const NIGHT_STOPS = [0, '#bae6fd', 3, '#7dd3fc', 8, '#38bdf8', 17, '#0ea5e9'];

/**
 * What the library needs to draw a layer.
 * @returns {{ id: string, options: object | undefined, live: Record<string, unknown> }}
 *   `options` is used when the layer is added. `live` is the paint that can
 *   change on a layer already showing, by the library's own paint path.
 */
export function weatherLayerSpec({ layer, night = false, still = false, windKmh = null, zoom, pixelRatio }) {
    if (layer === 'rain') return { id: 'radar', options: undefined, live: {} };
    const stops = night ? NIGHT_STOPS : DAY_STOPS;
    const sample = { colorscale: { range: WIND_RANGE, stops } };
    const look = { opacity: windOpacity(zoom), 'sample.colorscale.stops': stops };
    if (still) {
        return {
            id: 'wind-dir', live: look,
            options: { paint: { sample, grid: { spacing: 64 }, icon: { size: { width: 36, height: 18 } } } },
        };
    }
    const density = windDensity(zoom), speedFactor = windSpeedFactor(windKmh, pixelRatio);
    return {
        id: 'wind-particles',
        live: { ...look, 'particle.density': density, 'particle.speedFactor': speedFactor },
        options: { paint: { sample, particle: { density, speedFactor, size: 2, trailsFadeFactor: 0.99, trails: true } } },
    };
}

// Left alone, a layer keeps the weather from the moment it was switched on.
const MAX_AGE = { rain: 10 * MINUTE, wind: 30 * MINUTE };

export function layerIsOld(layer, clockAt, now) {
    return now - clockAt > MAX_AGE[layer];
}

/** What can honestly be said about the layer that's switched on. The map comes first: with no map there's no layer. */
export function weatherLayerStatus({ mapError = false, mapPaused = false, mapReady = false, host = null }) {
    if (mapError) return 'unavailable';
    if (mapPaused) return 'paused';
    return mapReady && host ? host : 'loading';
}
