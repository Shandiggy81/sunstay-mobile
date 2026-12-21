import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    CLOUD_TILE_PATH, cloudTileResponse, cloudTileTemplate, cloudTileUpstreamUrl, parseCloudTilePath,
} from './cloudTiles.js';

const KEY = 'test-key-not-real';
const env = name => (name === 'OPENWEATHER_KEY' ? KEY : undefined);
const tileRequest = (path, init) => new Request(`https://sunstay.example${path}`, init);
const CBD_TILE = '/api/tiles/clouds/10/924/628.png';
const png = (bytes = 64) => new Uint8Array(bytes).fill(7);
const upstreamOk = (body = png(), headers = { 'content-type': 'image/png' }) => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, init });
        return new Response(body, { status: 200, headers });
    };
    return { calls, fetchImpl };
};

test('the template is absolute and matches the edge function path', () => {
    assert.equal(cloudTileTemplate('https://sunstay.example'), 'https://sunstay.example/api/tiles/clouds/{z}/{x}/{y}.png');
    const edge = readFileSync(new URL('../../netlify/edge-functions/cloud-tiles.js', import.meta.url), 'utf8');
    assert.match(edge, new RegExp(`path: '${CLOUD_TILE_PATH}/\\*'`));
});

test('tiles over Melbourne parse, at every zoom the map asks for', () => {
    assert.deepEqual(parseCloudTilePath('/api/tiles/clouds/0/0/0.png'), { z: 0, x: 0, y: 0 });
    assert.deepEqual(parseCloudTilePath(CBD_TILE), { z: 10, x: 924, y: 628 });
    assert.deepEqual(parseCloudTilePath('/api/tiles/clouds/12/3697/2513.png'), { z: 12, x: 3697, y: 2513 });
});

test('the margin admits tiles just outside the camera bounds and no further', () => {
    // MAX_BOUNDS starts at 144.5° E; the margin reaches 143.5° E.
    assert.ok(parseCloudTilePath('/api/tiles/clouds/12/3681/2517.png'), '143.52° E is inside the margin');
    assert.equal(parseCloudTilePath('/api/tiles/clouds/12/3679/2517.png'), null, '143.44° E is outside it');
});

test('tiles elsewhere are refused, so the proxy is not a free tile service', () => {
    assert.equal(parseCloudTilePath('/api/tiles/clouds/10/942/614.png'), null, 'Sydney');
    assert.equal(parseCloudTilePath('/api/tiles/clouds/4/0/0.png'), null, 'the North Pacific');
});

test('malformed and out-of-range paths are refused', () => {
    for (const path of [
        '/api/tiles/clouds/13/7394/5026.png', // past the source maxzoom
        '/api/tiles/clouds/10/0924/628.png', // leading zero: one URL per tile, for the CDN
        '/api/tiles/clouds/01/1/1.png',
        '/api/tiles/clouds/2/4/1.png', // x past 2^z - 1
        '/api/tiles/clouds/2/1/4.png',
        '/api/tiles/clouds/10/924/628.jpg',
        '/api/tiles/clouds/10/924/628.png/extra',
        '/api/tiles/clouds/10/924.png',
        '/api/tiles/clouds/-1/0/0.png',
        '/api/tiles/clouds/10/924/628.png?appid=x', // a pathname never holds the query
        '/api/tiles/rain/10/924/628.png',
    ]) {
        assert.equal(parseCloudTilePath(path), null, path);
    }
});

test('the upstream URL is OpenWeatherMap clouds_new with the key encoded', () => {
    assert.equal(
        cloudTileUpstreamUrl({ z: 10, x: 924, y: 628 }, 'a b&c'),
        'https://tile.openweathermap.org/map/clouds_new/10/924/628.png?appid=a%20b%26c',
    );
});

test('a tile is fetched with the server key and cached at the CDN for ten minutes', async () => {
    const { calls, fetchImpl } = upstreamOk();
    const response = await cloudTileResponse(tileRequest(CBD_TILE), { env, fetchImpl });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(response.headers.get('cache-control'), 'public, max-age=600');
    assert.equal(response.headers.get('netlify-cdn-cache-control'), 'public, s-maxage=600');
    assert.equal(response.headers.get('access-control-allow-origin'), null, 'same-origin only');
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), png());
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, cloudTileUpstreamUrl({ z: 10, x: 924, y: 628 }, KEY));
    assert.equal(calls[0].init.redirect, 'error');
    assert.ok(calls[0].init.signal instanceof AbortSignal);
});

test('a query string is refused, so it cannot bust the CDN cache', async () => {
    const { calls, fetchImpl } = upstreamOk();
    for (const query of ['?x=1', '?appid=someone-elses', '?']) {
        const response = await cloudTileResponse(tileRequest(`${CBD_TILE}${query}`), { env, fetchImpl });
        assert.equal(response.status, query === '?' ? 200 : 404, query);
    }
    assert.equal(calls.length, 1, 'only the bare "?" (an empty search) reaches upstream');
});

test('only GET is served', async () => {
    const { calls, fetchImpl } = upstreamOk();
    for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) {
        const response = await cloudTileResponse(tileRequest(CBD_TILE, { method }), { env, fetchImpl });
        assert.equal(response.status, 405, method);
        assert.equal(response.headers.get('allow'), 'GET');
    }
    assert.equal(calls.length, 0);
});

test('a refused path is a 404 the CDN can keep, with no upstream call', async () => {
    const { calls, fetchImpl } = upstreamOk();
    const response = await cloudTileResponse(tileRequest('/api/tiles/clouds/10/942/614.png'), { env, fetchImpl });
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('netlify-cdn-cache-control'), 'public, s-maxage=86400');
    assert.equal(calls.length, 0);
});

test('without OPENWEATHER_KEY the tile is a 503 that nothing caches', async () => {
    const { calls, fetchImpl } = upstreamOk();
    for (const missing of [() => undefined, () => '', () => '   ']) {
        const response = await cloudTileResponse(tileRequest(CBD_TILE), { env: missing, fetchImpl });
        assert.equal(response.status, 503);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('netlify-cdn-cache-control'), null);
        assert.deepEqual(await response.json(), { error: 'not_configured' });
    }
    assert.equal(calls.length, 0);
});

test('upstream failures are a 502 that nothing caches and that never shows the key', async () => {
    const cases = {
        'upstream 401': async () => new Response(`{"cod":401,"message":"Invalid API key ${KEY}"}`, { status: 401, headers: { 'content-type': 'application/json' } }),
        'upstream 429': async () => new Response('slow down', { status: 429 }),
        'not an image': async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }),
        'declared too large': async () => new Response(png(), { status: 200, headers: { 'content-type': 'image/png', 'content-length': '5000000' } }),
        'actually too large': async () => new Response(png(1_000_001), { status: 200, headers: { 'content-type': 'image/png' } }),
        'network error': async () => { throw new TypeError(`fetch failed for https://tile.openweathermap.org/?appid=${KEY}`); },
        timeout: async () => { throw new DOMException('The operation timed out.', 'TimeoutError'); },
    };
    for (const [name, fetchImpl] of Object.entries(cases)) {
        const response = await cloudTileResponse(tileRequest(CBD_TILE), { env, fetchImpl });
        assert.equal(response.status, 502, name);
        assert.equal(response.headers.get('cache-control'), 'no-store', name);
        assert.equal(response.headers.get('netlify-cdn-cache-control'), null, name);
        const text = await response.text();
        assert.equal(text, '{"error":"upstream_error"}', name);
        assert.ok(!text.includes(KEY) && !text.includes('openweathermap'), name);
        for (const [, value] of response.headers) assert.ok(!value.includes(KEY), name);
    }
});
