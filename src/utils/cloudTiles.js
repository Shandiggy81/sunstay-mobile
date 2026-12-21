/**
 * Same-origin proxy for OpenWeatherMap's cloud tiles, the map's "Cloud cover"
 * layer. netlify/edge-functions/cloud-tiles.js serves it at
 * /api/tiles/clouds/{z}/{x}/{y}.png.
 *
 * The key stays on the server: OPENWEATHER_KEY, a Netlify variable with the
 * Functions scope (never a VITE_ variable, which Vite compiles into the
 * bundle). Only tiles near greater Melbourne are served, so the proxy can't be
 * used as a free tile service for anywhere else, and the Netlify CDN keeps
 * each tile for ten minutes, so one upstream call serves every visitor.
 */
import { MAX_BOUNDS } from '../config/mapBounds.js';

export const CLOUD_TILE_PATH = '/api/tiles/clouds';
// The raster source in VenueMap asks for zoom 0-12 and overzooms beyond that.
export const CLOUD_TILE_MAX_ZOOM = 12;
export const CLOUD_TILE_SECONDS = 600;
// Pitched views show tiles past the camera bounds; about 100 km of margin.
const BOUNDS_MARGIN_DEG = 1;
const INVALID_PATH_CDN_SECONDS = 86_400;
const UPSTREAM_TIMEOUT_MS = 8000;
const MAX_TILE_BYTES = 1_000_000;

/** The raster source's tile URL. Mapbox fetches tiles from a worker, so the URL must be absolute. */
export function cloudTileTemplate(origin) {
    return `${origin}${CLOUD_TILE_PATH}/{z}/{x}/{y}.png`;
}

const tileLng = (x, z) => (x / 2 ** z) * 360 - 180;
const tileLat = (y, z) => (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - (2 * Math.PI * y) / 2 ** z));

/** `{ z, x, y }` for a valid tile near greater Melbourne, else null. No leading zeros, so each tile has one URL. */
export function parseCloudTilePath(pathname) {
    const match = /^\/api\/tiles\/clouds\/(0|[1-9]\d?)\/(0|[1-9]\d{0,4})\/(0|[1-9]\d{0,4})\.png$/.exec(pathname);
    if (!match) return null;
    const [z, x, y] = match.slice(1).map(Number);
    if (z > CLOUD_TILE_MAX_ZOOM || x >= 2 ** z || y >= 2 ** z) return null;
    const [[west, south], [east, north]] = MAX_BOUNDS;
    const margin = BOUNDS_MARGIN_DEG;
    const outside = tileLng(x + 1, z) < west - margin || tileLng(x, z) > east + margin
        || tileLat(y, z) < south - margin || tileLat(y + 1, z) > north + margin;
    return outside ? null : { z, x, y };
}

export function cloudTileUpstreamUrl({ z, x, y }, key) {
    return `https://tile.openweathermap.org/map/clouds_new/${z}/${x}/${y}.png?appid=${encodeURIComponent(key)}`;
}

function refuse(status, code, { cdnSeconds = 0, headers = {} } = {}) {
    const cdn = cdnSeconds ? { 'Netlify-CDN-Cache-Control': `public, s-maxage=${cdnSeconds}` } : {};
    return Response.json({ error: code }, { status, headers: { 'Cache-Control': 'no-store', ...cdn, ...headers } });
}

/**
 * Answers one tile request. `env(name)` reads a server-side variable. Errors
 * never include the upstream URL, which carries the key.
 */
export async function cloudTileResponse(request, { env, fetchImpl = fetch } = {}) {
    if (request.method !== 'GET') return refuse(405, 'method_not_allowed', { headers: { Allow: 'GET' } });
    const url = new URL(request.url);
    // The CDN keys its cache on the whole URL, so a query string (which Mapbox
    // never adds) would turn every request into an upstream call.
    const tile = url.search ? null : parseCloudTilePath(url.pathname);
    // An invalid URL never becomes valid, so the CDN can answer repeats.
    if (!tile) return refuse(404, 'not_found', { cdnSeconds: INVALID_PATH_CDN_SECONDS });
    const key = String(env?.('OPENWEATHER_KEY') ?? '').trim();
    if (!key) return refuse(503, 'not_configured');

    try {
        const upstream = await fetchImpl(cloudTileUpstreamUrl(tile, key), {
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
            redirect: 'error',
        });
        const type = upstream.headers.get('content-type') ?? '';
        const declaredBytes = Number(upstream.headers.get('content-length') ?? 0);
        if (!upstream.ok || !type.startsWith('image/') || declaredBytes > MAX_TILE_BYTES) return refuse(502, 'upstream_error');
        const body = await upstream.arrayBuffer();
        if (body.byteLength > MAX_TILE_BYTES) return refuse(502, 'upstream_error');
        return new Response(body, {
            status: 200,
            headers: {
                'Content-Type': type,
                'Cache-Control': `public, max-age=${CLOUD_TILE_SECONDS}`,
                'Netlify-CDN-Cache-Control': `public, s-maxage=${CLOUD_TILE_SECONDS}`,
            },
        });
    } catch {
        return refuse(502, 'upstream_error');
    }
}
