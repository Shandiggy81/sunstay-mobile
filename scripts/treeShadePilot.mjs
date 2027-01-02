#!/usr/bin/env node
/**
 * Tree shade pilot: how much of ten venues' building-clear sun falls behind trees?
 * Offline only. Reads no secrets, and writes nothing to Supabase or the app.
 *
 *   node scripts/treeShadePilot.mjs            rebuild the report from the saved snapshot
 *   node scripts/treeShadePilot.mjs --fetch    refresh the trees from Vicmap first
 *                                              (behind a proxy, set NODE_USE_ENV_PROXY=1)
 *
 * Snapshot: scripts/data/tree-shade-pilot.json. Horizons are production's
 * microclimate_profiles.sun_horizon_deg, read 1 January 2027, except six venues
 * worked out the same way at their corrected pins on 2 January. Trees are Vicmap
 * Vegetation Tree Urban (CC BY 4.0), via its public query service.
 * Report: docs/design/research/tree-shade-pilot.md
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { outdoorSunDay } from '../src/utils/sunMoments.js';
import { offsetPoint, splitSunByTrees, vicmapTrees, VICMAP_TREES_ATTRIBUTION } from '../src/utils/treeShade.js';
import { directionName } from '../src/utils/roomProfiles.js';
import { formatGuestTime } from '../src/utils/balconySunEngine.js';

const SERVICE = 'https://services-ap1.arcgis.com/P744lA0wf4LlBZ84/ArcGIS/rest/services/Vicmap_Vegetation_Tree_Urban/FeatureServer/0/query';
const TREE_RADIUS_M = 100;
// Most pins sit inside the building, so nearby spots are tested as well.
const SEAT_OFFSET_M = 8;
const DATES = [['2027-01-09', 'January'], ['2027-03-20', 'March'], ['2027-06-21', 'June']];
const ZONE = 'Australia/Melbourne';

const snapshotUrl = new URL('./data/tree-shade-pilot.json', import.meta.url);
const reportUrl = new URL('../docs/design/research/tree-shade-pilot.md', import.meta.url);
const snapshot = JSON.parse(readFileSync(snapshotUrl, 'utf8'));

async function fetchTrees({ lat, lng }) {
    const query = new URLSearchParams({
        where: '1=1', geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint', inSR: 4326, outSR: 4326,
        distance: TREE_RADIUS_M, units: 'esriSRUnit_Meter', outFields: 'height_m,canopy_radius_m', geometryPrecision: 6, f: 'json',
    });
    const response = await fetch(`${SERVICE}?${query}`, { signal: AbortSignal.timeout(30_000) });
    const body = await response.json();
    // ArcGIS reports query errors with HTTP 200.
    if (!response.ok || body.error || body.exceededTransferLimit) throw new Error(`Vicmap query failed: ${JSON.stringify(body.error ?? response.status)}`);
    return vicmapTrees(body).map(tree => ({ ...tree, heightM: Math.round(tree.heightM * 10) / 10, radiusM: Math.round(tree.radiusM * 10) / 10 }));
}

if (process.argv.includes('--fetch')) {
    for (const venue of snapshot.venues) venue.trees = await fetchTrees(venue);
    snapshot.note = `Tree shade pilot inputs. ${VICMAP_TREES_ATTRIBUTION}. Building horizons: SunStay production buildings; six venues worked out at their corrected pins, 2027-01-02.`;
    snapshot.treesFetched = new Date().toISOString().slice(0, 10);
    const venues = snapshot.venues.map(venue => `    ${JSON.stringify(venue)}`).join(',\n');
    writeFileSync(snapshotUrl, `{\n  "note": ${JSON.stringify(snapshot.note)},\n  "treesFetched": "${snapshot.treesFetched}",\n  "venues": [\n${venues}\n  ]\n}\n`);
}

const spotsAround = pin => [pin, ...Array.from({ length: 8 }, (_, i) => {
    const angle = i * Math.PI / 4;
    return offsetPoint(pin, SEAT_OFFSET_M * Math.sin(angle), SEAT_OFFSET_M * Math.cos(angle));
})];
const hours = minutes => (minutes / 60).toFixed(1);

const results = snapshot.venues.map(venue => {
    const spots = spotsAround({ lat: venue.lat, lng: venue.lng });
    const days = DATES.map(([date]) => {
        const day = outdoorSunDay({ ...venue, date });
        // The building horizon is the pin's for every spot: only the trees move.
        const splits = spots.map(point => splitSunByTrees({ day, point, trees: venue.trees }));
        const dappled = splits.map(split => split.dappledMinutes);
        return { date, day, splits, clear: day.totalMinutes, pin: dappled[0], low: Math.min(...dappled), high: Math.max(...dappled) };
    });
    return { venue, days };
});

// Something to confirm on site: are these trees there, and is there shade at these times?
function nearestTrees({ lat, lng, trees }) {
    const metres = 111_195, squash = Math.cos(lat * Math.PI / 180);
    return trees.filter(tree => tree.heightM >= 4).map(tree => {
        const east = (tree.lng - lng) * metres * squash, north = (tree.lat - lat) * metres;
        return { ...tree, away: Math.hypot(east, north), bearing: (Math.atan2(east, north) * 180 / Math.PI + 360) % 360 };
    }).sort((a, b) => a.away - b.away).slice(0, 3)
        .map(tree => `${Math.round(tree.heightM)} m tall, ${Math.round(tree.away)} m ${directionName(tree.bearing).toLowerCase()}`).join('; ');
}
const clock = instant => formatGuestTime(instant, ZONE, ZONE);
function shadeTimes(segments) {
    const long = segments.filter(({ kind, start, end }) => kind === 'dappled' && end - start >= 15 * 60_000);
    return long.map(({ start, end }) => `${clock(start)}–${clock(end)}`).join(', ') || 'None over 15 minutes';
}

const table = (head, rows) => [head, head.map(() => '---'), ...rows].map(row => `| ${row.join(' | ')} |`).join('\n');
const sums = table(
    ['Venue', 'Trees in 100 m', ...DATES.flatMap(([, label]) => [`${label}: sun now`, 'behind trees (range)'])],
    results.map(({ venue, days }) => [`${venue.name}, ${venue.suburb}${venue.pinInBuilding ? ' †' : ''}`, venue.trees.length,
        ...days.flatMap(({ clear, pin, low, high }) => [`${hours(clear)} h`, `${hours(pin)} h (${hours(low)}–${hours(high)})`])]),
);
const checks = table(['Venue', 'Nearest trees to the pin', 'Tree shade predicted at the pin'],
    results.map(({ venue, days }) => [venue.name, nearestTrees(venue), shadeTimes(days[0].splits[0].segments)]));

const marker = (name, text, source) => {
    const start = `<!-- ${name}:start -->`, end = `<!-- ${name}:end -->`;
    const from = source.indexOf(start), to = source.indexOf(end);
    if (from < 0 || to < from) throw new Error(`Report is missing the ${name} markers`);
    return `${source.slice(0, from + start.length)}\n${text}\n${source.slice(to)}`;
};
writeFileSync(reportUrl, marker('checks', checks, marker('results', sums, readFileSync(reportUrl, 'utf8'))));
console.log(`${sums}\n\nOn-site check, ${DATES[0][0]}\n${checks}`);
