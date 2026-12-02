import test from 'node:test';
import assert from 'node:assert/strict';
import { compassArcPath, compassPointAt, sidesWindLine, sunCompassView, sideWind } from './sunCompass.js';
import { calculateBalconySunDay } from './balconySunEngine.js';

const venue = { lat: -37.8136, lng: 144.9631 };
const rooms = [
    { id: 'n', orientation: 0 }, { id: 'e', orientation: 90 }, { id: 's', orientation: 180 }, { id: 'w', orientation: 270 },
];
const MORNING = new Date('2026-10-19T00:00:00Z'); // 11am in Melbourne
const side = (view, id) => view.sides.find(entry => entry.id === id);

test('at 11am the sun is in the north-east: north and east are lit, west and south wait', () => {
    const view = sunCompassView({ rooms, venue, now: MORNING });
    assert.equal(view.live, true);
    assert.equal(view.night, false);
    assert.ok(view.sun.bearing > 10 && view.sun.bearing < 80, `sun bearing ${view.sun.bearing}`);
    assert.ok(view.sun.altitude > 30);
    assert.deepEqual(['n', 'e', 's', 'w'].map(id => side(view, id).state), ['now', 'now', 'later', 'later']);
    assert.match(side(view, 'n').status, /^In sun until \d{1,2}:\d{2}pm( AEDT)?$/);
    assert.match(side(view, 'w').status, /^Sun from \d{1,2}:\d{2}pm( AEDT)?$/);
    // A viewer outside Melbourne sees the venue's zone beside the time.
    assert.equal(side(view, 'n').title, 'North side');
    // Lit sides lead the list, longest sun first.
    assert.deepEqual(view.ranked.slice(0, 2).map(entry => entry.state), ['now', 'now']);
    assert.ok(view.ranked[0].totalMinutes >= view.ranked[1].totalMinutes);
});

test('each side agrees with the sun day the side cards compute', () => {
    const view = sunCompassView({ rooms, venue, now: MORNING });
    for (const room of rooms) {
        const day = calculateBalconySunDay({ ...venue, facing: room.orientation, obstructions: [], overhang: null, date: '2026-10-19' });
        assert.equal(side(view, room.id).totalMinutes, day.totalMinutes);
    }
});

test('a wall of buildings is reported as no direct sun, and that side goes last', () => {
    const blocked = [...rooms.slice(0, 3), { id: 'w', orientation: 270, obstructions: [{ start: 0, end: 360, minAltitude: 89 }] }];
    const view = sunCompassView({ rooms: blocked, venue, now: MORNING });
    assert.deepEqual([side(view, 'w').state, side(view, 'w').status, side(view, 'w').totalMinutes], ['none', 'No direct sun', 0]);
    assert.equal(view.ranked[view.ranked.length - 1].id, 'w');
});

test('after dark the compass has no sun and says where it has been', () => {
    const view = sunCompassView({ rooms, venue, now: new Date('2026-10-19T11:00:00Z') }); // 10pm
    assert.equal(view.sun, null);
    assert.equal(view.night, true);
    assert.ok(view.sides.every(entry => entry.state === 'done' && entry.status === 'Sun has left this side'));
});

test('another date has totals but no "now"', () => {
    const view = sunCompassView({ rooms, venue, date: '2026-12-21', now: MORNING });
    assert.equal(view.live, false);
    assert.equal(view.sun, null);
    assert.equal(view.night, false);
    assert.ok(view.sides.every(entry => entry.state === 'some' && entry.status === 'Gets direct sun'));
});

test('custom titles are used, and sides without a bearing are left out', () => {
    const view = sunCompassView({
        rooms: [...rooms, { id: 'x', orientation: '' }, { id: 'y' }], venue, now: MORNING,
        titleFor: room => (room.id === 'n' ? 'Harbour side' : null),
    });
    assert.equal(view.sides.length, 4);
    assert.equal(side(view, 'n').title, 'Harbour side');
    assert.equal(side(view, 'e').title, 'East side');
});

test('nothing is drawn without two modelled sides or usable coordinates', () => {
    assert.equal(sunCompassView({ rooms: rooms.slice(0, 1), venue, now: MORNING }), null);
    assert.equal(sunCompassView({ rooms, venue: { lat: null, lng: 144.9 }, now: MORNING }), null);
    assert.equal(sunCompassView({ rooms, venue: { lat: 'x', lng: 144.9 }, now: MORNING }), null);
    assert.equal(sunCompassView({ rooms: null, venue, now: MORNING }), null);
    assert.equal(sunCompassView(), null);
});

test('arcs sit on the dial with north up and never overlap', () => {
    assert.deepEqual(compassPointAt(0, 50), { x: 0, y: -50 });
    assert.deepEqual(compassPointAt(90, 50), { x: 50, y: 0 });
    assert.deepEqual(compassPointAt(180, 50), { x: 0, y: 50 });
    assert.equal(compassArcPath(90, 30, 50), 'M 43.3 -25 A 50 50 0 0 1 43.3 25');
    assert.equal(sunCompassView({ rooms, venue, now: MORNING }).spread, 36);
    const close = sunCompassView({ rooms: [{ id: 'a', orientation: 0 }, { id: 'b', orientation: 40 }], venue, now: MORNING });
    assert.equal(close.spread, 14);
    assert.equal(sunCompassView({ rooms: [{ id: 'a', orientation: 20 }, { id: 'b', orientation: 110 }], venue, now: MORNING }).buildingRotation, 20);
});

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

test('rain or cloud now: no side is "in sun", and its times are told as clear-sky sun', () => {
    for (const sky of [{ blocksSun: true, kind: 'rain', rain: 'likely' }, { blocksSun: true, kind: 'cloud', rain: null }]) {
        const view = sunCompassView({ rooms, venue, now: MORNING, sky });
        assert.equal(view.blocked, true);
        // The order and states are the geometry's, so the ranking doesn't move with the weather.
        assert.deepEqual(['n', 'e', 's', 'w'].map(id => side(view, id).state), ['now', 'now', 'later', 'later']);
        assert.match(side(view, 'n').status, /^Clear-sky sun until \d{1,2}:\d{2}pm( AEDT)?$/);
        assert.match(side(view, 'w').status, /^Clear-sky sun from \d{1,2}:\d{2}pm( AEDT)?$/);
        // Drawn as "gets sun on a clear day", never gold for "sun now".
        assert.deepEqual(['n', 'e', 's', 'w'].map(id => side(view, id).display), ['some', 'some', 'later', 'later']);
    }
    const clear = sunCompassView({ rooms, venue, now: MORNING, sky: { blocksSun: false, kind: 'sun', rain: null } });
    assert.equal(clear.blocked, false);
    assert.equal(side(clear, 'n').display, 'now');
    assert.match(side(clear, 'n').status, /^In sun until /);
});

test('another date has no "now", so the sky leaves it alone', () => {
    const view = sunCompassView({ rooms, venue, now: MORNING, date: '2026-12-01', sky: { blocksSun: true, kind: 'rain' } });
    assert.equal(view.live, false);
    assert.equal(view.blocked, false);
    assert.ok(view.sides.every(entry => entry.status === 'Gets direct sun' || entry.status === 'No direct sun'));
});

test('each side carries its windows and a day lane, all on one axis with now marked', () => {
    const view = sunCompassView({ rooms, venue, now: MORNING });
    assert.deepEqual(view.lane.axis, { start: 6, end: 21 });
    assert.deepEqual(view.lane.ticks.map(tick => tick.label), ['6am', '9am', '12pm', '3pm', '6pm', '9pm']);
    assert.deepEqual(view.lane.now, { left: 33.33 });
    assert.equal(view.nowLabel, 'Now');
    for (const room of rooms) {
        const entry = side(view, room.id);
        const day = calculateBalconySunDay({ ...venue, facing: room.orientation, obstructions: [], overhang: null, date: '2026-10-19' });
        assert.deepEqual(entry.windows.map(w => [w.start.getTime(), w.end.getTime()]), day.windows.map(w => [w.start.getTime(), w.end.getTime()]));
        assert.deepEqual(entry.lane.axis, view.lane.axis);
        assert.deepEqual(entry.lane.now, view.lane.now);
        assert.equal(entry.lane.segments.length, day.windows.length);
        assert.ok(entry.lane.segments.every(segment => segment.tone === 'sun'));
    }
});

test('under rain the lanes turn pale and the pill says so; another date has neither now nor a pill', () => {
    const rainy = sunCompassView({ rooms, venue, now: MORNING, sky: { blocksSun: true, rain: 'raining', kind: 'rain' } });
    assert.equal(rainy.nowLabel, 'Now · raining');
    assert.ok(rainy.sides.flatMap(entry => entry.lane.segments).every(segment => segment.tone === 'clear-sky'));
    const likely = sunCompassView({ rooms, venue, now: MORNING, sky: { blocksSun: true, rain: 'likely', kind: 'rain' } });
    assert.equal(likely.nowLabel, 'Now · rain likely');
    const later = sunCompassView({ rooms, venue, now: MORNING, date: '2026-12-01', sky: { blocksSun: true, rain: 'raining', kind: 'rain' } });
    assert.equal(later.nowLabel, null);
    assert.equal(later.lane.now, null);
    assert.ok(later.sides.flatMap(entry => entry.lane.segments).every(segment => segment.tone === 'sun'));
});

test('one wind line names the sheltered and facing sides', () => {
    const view = sunCompassView({ rooms, venue, now: MORNING });
    assert.equal(sidesWindLine(view.sides, { from: 180, kmh: 7.2 }),
        'Wind from the south, 7 km/h in the open. Going by the way each side faces, the north side is sheltered and the south side faces it.');
    assert.equal(sidesWindLine(view.sides, { from: 45 }),
        'Wind from the north-east. Going by the way each side faces, the south side and the west side are sheltered and the north side and the east side face it.');
    const pair = [{ title: 'Deluxe King', bearing: 0 }, { title: 'South side', bearing: 180 }];
    assert.equal(sidesWindLine(pair, { from: 90, kmh: 12 }), 'Wind from the east, 12 km/h in the open. Every side sits side-on to it.');
    assert.equal(sidesWindLine(pair, { from: 175 }), 'Wind from the south. Going by the way each side faces, Deluxe King is sheltered and the south side faces it.');
    assert.equal(sidesWindLine(pair, { from: null, kmh: 12 }), null);
    assert.equal(sidesWindLine([], { from: 90 }), null);
});
