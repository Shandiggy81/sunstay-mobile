import test from 'node:test';
import assert from 'node:assert/strict';
import { sidesWindLine, sideWind } from './buildingSideWind.js';

test('a side faces the wind, sits side-on to it, or is sheltered from it', () => {
    // A northerly on the demo hotel's four sides.
    assert.deepEqual([340, 69, 160, 249].map(facing => sideWind(facing, 350).key), ['facing', 'side-on', 'sheltered', 'side-on']);
    // After a south-westerly change.
    assert.deepEqual([340, 69, 160, 249].map(facing => sideWind(facing, 230).key), ['side-on', 'sheltered', 'side-on', 'facing']);
    assert.equal(sideWind(10, 350).text, 'Faces the wind', 'the gap wraps through north');
    assert.deepEqual([50, 51, 129, 130].map(gap => sideWind(0, gap).key), ['facing', 'side-on', 'side-on', 'sheltered']);
    assert.equal(sideWind(-20, 700).key, 'facing', 'bearings outside 0 to 360 still work');
    for (const bad of [[null, 350], [340, null], [NaN, 10], ['north', 10]]) assert.equal(sideWind(...bad), null);
});

test('one wind line names the sheltered and facing sides', () => {
    const sides = [
        { title: 'North side', bearing: 0 }, { title: 'East side', bearing: 90 },
        { title: 'South side', bearing: 180 }, { title: 'West side', bearing: 270 },
    ];
    assert.equal(sidesWindLine(sides, { from: 180, kmh: 7.2 }),
        'Wind from the south, 7 km/h in the open. Going by the way each side faces, the north side is sheltered and the south side faces it.');
    assert.equal(sidesWindLine(sides, { from: 45 }),
        'Wind from the north-east. Going by the way each side faces, the south side and the west side are sheltered and the north side and the east side face it.');
    const pair = [{ title: 'Deluxe King', bearing: 0 }, { title: 'South side', bearing: 180 }];
    assert.equal(sidesWindLine(pair, { from: 90, kmh: 12 }), 'Wind from the east, 12 km/h in the open. Every side sits side-on to it.');
    assert.equal(sidesWindLine(pair, { from: 175 }), 'Wind from the south. Going by the way each side faces, Deluxe King is sheltered and the south side faces it.');
    assert.equal(sidesWindLine(pair, { from: null, kmh: 12 }), null);
    assert.equal(sidesWindLine([], { from: 90 }), null);
});
