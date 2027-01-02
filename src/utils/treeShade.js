/**
 * Tree shade for a venue's outdoor area, from Vicmap Vegetation "Tree Urban".
 *
 * Pilot only: scripts/treeShadePilot.mjs uses this; the app does not. Results
 * and limits are in docs/design/research/tree-shade-pilot.md.
 *
 * Source: https://discover.data.vic.gov.au/dataset/vicmap-vegetation-tree-urban-point
 * Licence: CC BY 4.0. Show VICMAP_TREES_ATTRIBUTION wherever this data informs
 * what users see.
 *
 * Each tree is a cylinder of leaves: its canopy radius, from a share of its
 * height up to the top. Light under a tree is patchy, so time behind one is
 * "dappled", never "no sun".
 */
import SunCalc from 'suncalc';

export const VICMAP_TREES_ATTRIBUTION = 'Tree data © State of Victoria (Vicmap, CC BY 4.0)';

// The detector was trained on trees over about 2 m; smaller records are shrubs or noise.
const MIN_TREE_HEIGHT_M = 2;
// The same observer height seed_venue_morphology uses for the building horizon.
const EYE_HEIGHT_M = 1.5;
// Assumed: Vicmap has no crown base. Street trees are pruned clear of the footpath.
const CANOPY_BASE_SHARE = 0.3;

const MINUTE = 60_000;
const RAD = Math.PI / 180;
const METRES_PER_DEGREE = 6371008.8 * RAD;
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;

/** ArcGIS query response (outSR=4326) → trees the shade model can use. */
export function vicmapTrees(response) {
    return (response?.features ?? []).flatMap(({ attributes, geometry } = {}) => {
        const { height_m: heightM, canopy_radius_m: radiusM } = attributes ?? {};
        if (!positive(heightM) || heightM < MIN_TREE_HEIGHT_M || !positive(radiusM)
            || !Number.isFinite(geometry?.x) || !Number.isFinite(geometry?.y)) return [];
        return [{ lat: geometry.y, lng: geometry.x, heightM, radiusM }];
    });
}

/** A point moved by metres east and north. */
export function offsetPoint({ lat, lng }, east, north) {
    return { lat: lat + north / METRES_PER_DEGREE, lng: lng + east / (METRES_PER_DEGREE * Math.cos(lat * RAD)) };
}

/**
 * Does the line from a seated person to the sun pass through a tree's leaves?
 * @param {{ lat: number, lng: number }} point
 * @param {{ bearing: number, altitude: number }} sun degrees; bearing clockwise from north
 * @param {ReturnType<typeof vicmapTrees>} trees
 */
export function isBehindTree(point, sun, trees, { canopyBaseShare = CANOPY_BASE_SHARE } = {}) {
    if (!(sun.altitude > 0)) return false;
    const east = Math.sin(sun.bearing * RAD), north = Math.cos(sun.bearing * RAD);
    const rise = Math.tan(sun.altitude * RAD);
    return trees.some(tree => {
        const x = (tree.lng - point.lng) * METRES_PER_DEGREE * Math.cos(point.lat * RAD);
        const y = (tree.lat - point.lat) * METRES_PER_DEGREE;
        const along = x * east + y * north, aside = Math.abs(x * north - y * east);
        if (aside >= tree.radiusM) return false;
        const half = Math.sqrt(tree.radiusM ** 2 - aside ** 2);
        const enter = Math.max(0, along - half), leave = along + half;
        if (leave <= 0) return false;
        // Blocked unless the line clears the top going in, or is still below the leaves coming out.
        return EYE_HEIGHT_M + enter * rise < tree.heightM
            && EYE_HEIGHT_M + leave * rise > tree.heightM * canopyBaseShare;
    });
}

/**
 * Splits a day's building-clear sun (outdoorSunDay) into open sun and dappled shade.
 * @returns {{ sunMinutes: number, dappledMinutes: number, segments: Array<{ kind: 'sun'|'dappled', start: Date, end: Date }> }}
 */
export function splitSunByTrees({ day, point, trees, stepMinutes = 5, ...options }) {
    const segments = [];
    const totals = { sun: 0, dappled: 0 };
    for (const window of day?.windows ?? []) {
        const to = window.end.getTime();
        for (let t = window.start.getTime(); t < to;) {
            const next = Math.min(t + stepMinutes * MINUTE, to);
            const position = SunCalc.getPosition(new Date((t + next) / 2), point.lat, point.lng);
            const sun = { bearing: position.azimuth / RAD + 180, altitude: position.altitude / RAD };
            const kind = isBehindTree(point, sun, trees, options) ? 'dappled' : 'sun';
            totals[kind] += next - t;
            const last = segments.at(-1);
            if (last?.kind === kind && last.end.getTime() === t) last.end = new Date(next);
            else segments.push({ kind, start: new Date(t), end: new Date(next) });
            t = next;
        }
    }
    return { sunMinutes: Math.round(totals.sun / MINUTE), dappledMinutes: Math.round(totals.dappled / MINUTE), segments };
}
