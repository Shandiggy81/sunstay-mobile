import test from 'node:test';
import assert from 'node:assert/strict';
import { isBehindTree, offsetPoint, splitSunByTrees, vicmapTrees } from './treeShade.js';
import { outdoorSunDay } from './sunMoments.js';

const point = { lat: -37.81, lng: 144.96 };
const tree = (east, north, heightM, radiusM) => ({ ...offsetPoint(point, east, north), heightM, radiusM });
const clearDay = date => outdoorSunDay({ ...point, horizon: Array(36).fill(0), date });

test('vicmapTrees keeps trees with a height, a canopy and a place', () => {
    const at = { x: 144.96, y: -37.81 };
    const trees = vicmapTrees({ features: [
        { attributes: { height_m: 12, canopy_radius_m: 5 }, geometry: at },
        { attributes: { height_m: 1.4, canopy_radius_m: 2 }, geometry: at },
        { attributes: { height_m: null, canopy_radius_m: 5 }, geometry: at },
        { attributes: { height_m: 12, canopy_radius_m: 0 }, geometry: at },
        { attributes: { height_m: 12, canopy_radius_m: 5 } },
    ] });
    assert.deepEqual(trees, [{ lat: -37.81, lng: 144.96, heightM: 12, radiusM: 5 }]);
    assert.deepEqual(vicmapTrees(null), []);
});

test('a tree only shades when the sun is behind its leaves', () => {
    const trees = [tree(0, 15, 10, 4)];
    const north = altitude => isBehindTree(point, { bearing: 0, altitude }, trees);
    assert.equal(north(25), true);
    assert.equal(north(60), false, 'sun over the top');
    assert.equal(north(3), false, 'sun under the leaves');
    assert.equal(north(-5), false, 'sun below the horizon');
    assert.equal(isBehindTree(point, { bearing: 360, altitude: 25 }, trees), true);
    assert.equal(isBehindTree(point, { bearing: 180, altitude: 25 }, trees), false, 'tree is behind you');
    assert.equal(isBehindTree(point, { bearing: 30, altitude: 25 }, trees), false, 'sun beside the tree');
});

test('sitting under a canopy blocks a high sun', () => {
    assert.equal(isBehindTree(point, { bearing: 0, altitude: 75 }, [tree(1, 0, 12, 5)]), true);
});

test('a tree to the north dapples winter midday and leaves summer midday clear', () => {
    const trees = [tree(0, 12, 10, 4)];
    const winter = splitSunByTrees({ day: clearDay('2026-06-21'), point, trees });
    const summer = splitSunByTrees({ day: clearDay('2026-12-21'), point, trees });
    assert.ok(winter.dappledMinutes > 60);
    assert.equal(summer.dappledMinutes, 0);
    const dappled = winter.segments.filter(segment => segment.kind === 'dappled');
    assert.equal(dappled.length, 1);
    // Solar noon in Melbourne on 21 June is about 12:22 AEST.
    assert.ok(dappled[0].start < new Date('2026-06-21T12:22:00+10:00') && dappled[0].end > new Date('2026-06-21T12:22:00+10:00'));
});

test('sun and dappled shade add up to the building-clear sun', () => {
    const day = clearDay('2026-03-20');
    const split = splitSunByTrees({ day, point, trees: [tree(8, 8, 14, 5), tree(-10, 3, 9, 3)] });
    assert.ok(Math.abs(split.sunMinutes + split.dappledMinutes - day.totalMinutes) <= 1);
    assert.deepEqual(splitSunByTrees({ day, point, trees: [] }).dappledMinutes, 0);
    assert.deepEqual(splitSunByTrees({ day: null, point, trees: [] }), { sunMinutes: 0, dappledMinutes: 0, segments: [] });
});
